import { sql } from "./db";
import { type SupplyProblem } from "./suministro";
import {
  type GlobalTransitionEventType,
  type VigilaProblemPayload,
  type VigilaProblemStatus,
  type VigilaScanMode,
  type VigilaScanTrigger,
  buildProblemState,
  compareSubscriptionAgainstCurrent,
  computeGlobalCnTransition,
  isRealScanMode,
  normalizeCnList,
} from "./vigila-scan";

function asRows<T>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[];
  if (value && typeof value === "object" && "rows" in value && Array.isArray((value as { rows?: unknown }).rows)) {
    return (value as { rows: T[] }).rows;
  }
  return [];
}

export type ScanRunRow = {
  id: string;
  slot_key: string;
  status: "running" | "completed" | "failed" | "skipped";
  is_real_scan: boolean;
  lease_owner: string | null;
  lease_expires_at: string | null;
};

export type CnStateRow = {
  cn: string;
  problem_active: boolean;
  problem_signature: string | null;
  problem_payload: VigilaProblemPayload | null;
  absent_streak: number;
  last_seen_active_run_id: string | null;
  last_seen_active_at: string | null;
  last_completed_run_id: string | null;
  last_completed_at: string | null;
};

export type ActiveSubscriptionRow = {
  id: string;
  cn: string;
  nregistro: string;
  med_name: string;
  presentation_name: string;
  lab_name: string | null;
  last_known_status: VigilaProblemStatus | null;
  last_known_signature: string | null;
  baseline_status: VigilaProblemStatus | null;
  baseline_signature: string | null;
  last_notified_state: string | null;
  last_notified_signature: string | null;
};

export type ClaimedAlertNotificationRow = {
  id: string;
  subscription_id: string;
  run_id: string;
  cn: string;
  dedupe_key: string;
  event_type: "problem_appeared" | "problem_changed" | "problem_resolved" | "baseline_catchup";
  old_signature: string | null;
  new_signature: string | null;
  payload: unknown;
  status: "sending";
  attempt_count: number;
  max_attempts: number;
  idempotency_key: string;
  subscription_status: string;
  email_normalized: string;
  med_name: string;
  presentation_name: string;
  lab_name: string | null;
  nregistro: string;
};

export async function getLatestCompletedRealRun(): Promise<{ id: string; cima_total_filas: number | null } | null> {
  const rows = asRows<{ id: string; cima_total_filas: number | null }>(await sql`
    SELECT id, cima_total_filas
    FROM vigila_scan_runs
    WHERE status = 'completed' AND is_real_scan = true
    ORDER BY finished_at DESC NULLS LAST, started_at DESC
    LIMIT 1
  `);
  return rows[0] ?? null;
}

export async function createScanRun(input: {
  slotKey: string;
  slotLocalDate: string;
  slotLocalTime: "08:30" | "18:30";
  triggerType: VigilaScanTrigger;
  mode: VigilaScanMode;
  leaseOwner: string;
  leaseMinutes?: number;
  isRealScan: boolean;
}): Promise<{ kind: "created"; run: ScanRunRow } | { kind: "duplicate_completed" | "already_running" }> {
  const leaseMinutes = input.leaseMinutes ?? 10;
  const rows = asRows<ScanRunRow>(await sql`
    WITH existing_completed AS (
      SELECT id FROM vigila_scan_runs
      WHERE slot_key = ${input.slotKey} AND status = 'completed' AND is_real_scan = true
      LIMIT 1
    ), existing_running AS (
      SELECT id FROM vigila_scan_runs
      WHERE slot_key = ${input.slotKey} AND status = 'running' AND (lease_expires_at IS NULL OR lease_expires_at > now())
      LIMIT 1
    ), ins AS (
      INSERT INTO vigila_scan_runs (
        slot_key, slot_local_date, slot_local_time, trigger_type, mode, status, is_real_scan, lease_owner, lease_expires_at, started_at, updated_at
      )
      SELECT ${input.slotKey}, ${input.slotLocalDate}::date, ${input.slotLocalTime}, ${input.triggerType}, ${input.mode}, 'running', ${input.isRealScan}, ${input.leaseOwner}, now() + (${leaseMinutes} * interval '1 minute'), now(), now()
      WHERE NOT EXISTS (SELECT 1 FROM existing_completed)
        AND NOT EXISTS (SELECT 1 FROM existing_running)
      RETURNING id, slot_key, status, is_real_scan, lease_owner, lease_expires_at::text AS lease_expires_at
    )
    SELECT * FROM ins
  `);
  if (rows[0]) return { kind: "created", run: rows[0] };
  const completed = asRows<{ id: string }>(await sql`
    SELECT id FROM vigila_scan_runs WHERE slot_key = ${input.slotKey} AND status = 'completed' AND is_real_scan = true LIMIT 1
  `);
  if (completed[0]) return { kind: "duplicate_completed" };
  return { kind: "already_running" };
}

export async function markScanRunFailed(runId: string, error: { code: string; detail?: string | null; summary?: unknown }): Promise<void> {
  await sql`
    UPDATE vigila_scan_runs
    SET status = 'failed', error_code = ${error.code}, error_detail = ${error.detail ?? null}, result_summary = ${error.summary ? JSON.stringify(error.summary) : null}::jsonb, finished_at = now(), updated_at = now(), lease_owner = NULL, lease_expires_at = NULL
    WHERE id = ${runId} AND status = 'running'
  `;
}

export async function markScanRunCompleted(input: {
  runId: string;
  isRealScan: boolean;
  cimaTotalFilas: number | null;
  cimaActiveRows: number | null;
  cimaPages: number | null;
  datasetHash: string | null;
  summary: unknown;
}): Promise<void> {
  await sql`
    UPDATE vigila_scan_runs
    SET status = 'completed', is_real_scan = ${input.isRealScan}, cima_total_filas = ${input.cimaTotalFilas}, cima_active_rows = ${input.cimaActiveRows}, cima_pages = ${input.cimaPages}, dataset_hash = ${input.datasetHash}, result_summary = ${JSON.stringify(input.summary)}::jsonb, finished_at = now(), updated_at = now(), lease_owner = NULL, lease_expires_at = NULL
    WHERE id = ${input.runId} AND status = 'running'
  `;
}

export async function expireStaleRunningRuns(): Promise<number> {
  const rows = asRows<{ id: string }>(await sql`
    UPDATE vigila_scan_runs
    SET status = 'failed', error_code = 'lease_expired', finished_at = now(), updated_at = now(), lease_owner = NULL, lease_expires_at = NULL
    WHERE status = 'running' AND lease_expires_at IS NOT NULL AND lease_expires_at < now()
    RETURNING id
  `);
  return rows.length;
}

export async function recoverExpiredSendingAlertNotifications(nowMs = Date.now()): Promise<number> {
  const nowIso = new Date(nowMs).toISOString();
  const rows = asRows<{ id: string }>(await sql`
    UPDATE vigila_alert_notifications
    SET status = CASE WHEN attempt_count >= max_attempts THEN 'failed' ELSE 'failed' END,
        reason = CASE WHEN attempt_count >= max_attempts THEN 'max_attempts_exceeded' ELSE 'lease_expired' END,
        next_attempt_at = CASE
          WHEN attempt_count >= max_attempts THEN NULL
          WHEN attempt_count <= 1 THEN (${nowIso}::timestamptz + interval '5 minutes')
          WHEN attempt_count = 2 THEN (${nowIso}::timestamptz + interval '30 minutes')
          ELSE (${nowIso}::timestamptz + interval '2 hours')
        END,
        lease_expires_at = NULL,
        updated_at = now()
    WHERE status = 'sending' AND lease_expires_at IS NOT NULL AND lease_expires_at < now()
    RETURNING id
  `);
  return rows.length;
}

export async function countEligiblePendingAlertNotifications(allowlistEmails: string[], nowMs = Date.now()): Promise<number> {
  if (allowlistEmails.length === 0) return 0;
  const nowIso = new Date(nowMs).toISOString();
  const rows = asRows<{ n: number }>(await sql`
    SELECT COUNT(*)::int AS n
    FROM vigila_alert_notifications n
    JOIN vigila_subscriptions s ON s.id = n.subscription_id
    JOIN vigila_subscribers sub ON sub.id = s.subscriber_id
    WHERE n.status IN ('pending','failed')
      AND n.attempt_count < n.max_attempts
      AND (n.next_attempt_at IS NULL OR n.next_attempt_at <= ${nowIso}::timestamptz)
      AND s.status = 'active'
      AND lower(sub.email_normalized) = ANY(${allowlistEmails}::text[])
  `);
  return rows[0]?.n ?? 0;
}

export async function claimPendingAlertNotifications(input: { limit: number; allowlistEmails: string[]; leaseMinutes: number; nowMs?: number }): Promise<ClaimedAlertNotificationRow[]> {
  if (input.allowlistEmails.length === 0 || input.limit <= 0) return [];
  const nowIso = new Date(input.nowMs ?? Date.now()).toISOString();
  const rows = asRows<ClaimedAlertNotificationRow>(await sql`
    WITH candidates AS (
      SELECT n.id
      FROM vigila_alert_notifications n
      JOIN vigila_subscriptions s ON s.id = n.subscription_id
      JOIN vigila_subscribers sub ON sub.id = s.subscriber_id
      WHERE n.status IN ('pending','failed')
        AND n.attempt_count < n.max_attempts
        AND (n.next_attempt_at IS NULL OR n.next_attempt_at <= ${nowIso}::timestamptz)
        AND s.status = 'active'
        AND lower(sub.email_normalized) = ANY(${input.allowlistEmails}::text[])
      ORDER BY n.created_at ASC, n.id ASC
      FOR UPDATE SKIP LOCKED
      LIMIT ${input.limit}
    ), upd AS (
      UPDATE vigila_alert_notifications n
      SET status = 'sending',
          claimed_at = now(),
          lease_expires_at = now() + (${input.leaseMinutes} * interval '1 minute'),
          last_attempt_at = now(),
          attempt_count = n.attempt_count + 1,
          updated_at = now()
      WHERE n.id IN (SELECT id FROM candidates)
      RETURNING n.id, n.subscription_id, n.run_id, n.cn, n.dedupe_key, n.event_type, n.old_signature, n.new_signature, n.payload,
                n.status, n.attempt_count, n.max_attempts, n.idempotency_key
    )
    SELECT u.id, u.subscription_id::text as subscription_id, u.run_id::text as run_id, u.cn, u.dedupe_key, u.event_type, u.old_signature, u.new_signature, u.payload,
           u.status, u.attempt_count, u.max_attempts, u.idempotency_key,
           s.status as subscription_status,
           lower(sub.email_normalized) as email_normalized,
           s.med_name, s.presentation_name, s.lab_name, s.nregistro
    FROM upd u
    JOIN vigila_subscriptions s ON s.id = u.subscription_id
    JOIN vigila_subscribers sub ON sub.id = s.subscriber_id
    ORDER BY u.id
  `);
  return rows;
}

export async function getAlertNotificationStateForSend(notificationId: string): Promise<{ subscription_status: string; email_normalized: string; attempt_count: number; max_attempts: number; run_id: string; subscription_id: string; event_type: string; new_signature: string | null } | null> {
  const rows = asRows<{ subscription_status: string; email_normalized: string; attempt_count: number; max_attempts: number; run_id: string; subscription_id: string; event_type: string; new_signature: string | null }>(await sql`
    SELECT s.status as subscription_status, lower(sub.email_normalized) as email_normalized, n.attempt_count, n.max_attempts, n.run_id::text as run_id, n.subscription_id::text as subscription_id, n.event_type, n.new_signature
    FROM vigila_alert_notifications n
    JOIN vigila_subscriptions s ON s.id = n.subscription_id
    JOIN vigila_subscribers sub ON sub.id = s.subscriber_id
    WHERE n.id = ${notificationId}
    LIMIT 1
  `);
  return rows[0] ?? null;
}

export async function setAlertNotificationUnsubscribeToken(notificationId: string, tokenId: string): Promise<void> {
  await sql`UPDATE vigila_alert_notifications SET unsubscribe_token_id = ${tokenId}::uuid, updated_at = now() WHERE id = ${notificationId}::uuid`;
}

export async function markAlertNotificationSent(input: { notificationId: string; subscriptionId: string; runId: string; eventType: string; newSignature: string | null }): Promise<void> {
  await sql`
    UPDATE vigila_alert_notifications
    SET status = 'sent', reason = NULL, sent_at = now(), lease_expires_at = NULL, next_attempt_at = NULL, updated_at = now()
    WHERE id = ${input.notificationId}::uuid AND status = 'sending'
  `;
  await sql`
    UPDATE vigila_subscriptions
    SET last_notified_state = ${input.eventType},
        last_notified_signature = ${input.newSignature},
        last_notified_at = now(),
        last_notified_run_id = ${input.runId}::uuid,
        updated_at = now()
    WHERE id = ${input.subscriptionId}::uuid
  `;
}

export async function markAlertNotificationFailed(input: { notificationId: string; reason: string; terminal: boolean; nextAttemptAtIso: string | null }): Promise<void> {
  await sql`
    UPDATE vigila_alert_notifications
    SET status = 'failed',
        reason = ${input.reason},
        lease_expires_at = NULL,
        next_attempt_at = ${input.nextAttemptAtIso}::timestamptz,
        updated_at = now()
    WHERE id = ${input.notificationId}::uuid AND status = 'sending'
  `;
}

export async function suppressAlertNotification(input: { notificationId: string; reason: string }): Promise<void> {
  await sql`
    UPDATE vigila_alert_notifications
    SET status = 'suppressed', reason = ${input.reason}, lease_expires_at = NULL, next_attempt_at = NULL, updated_at = now()
    WHERE id = ${input.notificationId}::uuid AND status = 'sending'
  `;
}

export async function getActiveSubscriptionsByCns(cns: string[]): Promise<ActiveSubscriptionRow[]> {
  const normalized = normalizeCnList(cns);
  if (normalized.length === 0) return [];
  const rows = asRows<ActiveSubscriptionRow>(await sql`
    SELECT id, cn, nregistro, med_name, presentation_name, lab_name,
           last_known_status, last_known_signature, baseline_status, baseline_signature,
           last_notified_state, last_notified_signature
    FROM vigila_subscriptions
    WHERE status = 'active' AND cn = ANY(${normalized}::text[])
  `);
  return rows;
}

export async function getAllActiveTrackedCns(): Promise<string[]> {
  const rows = asRows<{ cn: string }>(await sql`
    SELECT DISTINCT cn FROM vigila_subscriptions WHERE status = 'active'
  `);
  return normalizeCnList(rows.map((r) => r.cn));
}

export async function getCnStates(cns: string[]): Promise<Map<string, CnStateRow>> {
  const normalized = normalizeCnList(cns);
  const map = new Map<string, CnStateRow>();
  if (normalized.length === 0) return map;
  const rows = asRows<CnStateRow>(await sql`
    SELECT cn, problem_active, problem_signature, problem_payload, absent_streak,
           last_seen_active_run_id::text AS last_seen_active_run_id,
           last_seen_active_at::text AS last_seen_active_at,
           last_completed_run_id::text AS last_completed_run_id,
           last_completed_at::text AS last_completed_at
    FROM vigila_cn_state
    WHERE cn = ANY(${normalized}::text[])
  `);
  for (const r of rows) map.set(r.cn, r);
  return map;
}

export async function applyRealScanForTrackedCns(input: {
  runId: string;
  slotKey: string;
  datasetByCn: Map<string, SupplyProblem[]>;
  trackedCns: string[];
}): Promise<{ eventsCreated: number; notificationsCreated: number; cnsProcessed: number; suppressed: number }>{
  const cns = normalizeCnList(input.trackedCns);
  if (cns.length === 0) return { eventsCreated: 0, notificationsCreated: 0, cnsProcessed: 0, suppressed: 0 };

  const prevStates = await getCnStates(cns);
  const subs = await getActiveSubscriptionsByCns(cns);
  const subsByCn = new Map<string, ActiveSubscriptionRow[]>();
  for (const s of subs) {
    const list = subsByCn.get(s.cn) || [];
    list.push(s);
    subsByCn.set(s.cn, list);
  }

  let eventsCreated = 0;
  let notificationsCreated = 0;
  let suppressed = 0;

  for (const cn of cns) {
    const problems = input.datasetByCn.get(cn) || [];
    const current = buildProblemState(problems);
    const prev = prevStates.get(cn) ?? null;
    const transition = computeGlobalCnTransition({
      previous: prev ? { problem_active: prev.problem_active, problem_signature: prev.problem_signature, absent_streak: prev.absent_streak } : null,
      current,
    });

    // Upsert global CN state
    const next = transition.next;
    const lastSeenActiveRunId = current.status === "problem_active" ? input.runId : prev?.last_seen_active_run_id ?? null;
    // Use parameterized values via sql template for safety.
    await sql`
      INSERT INTO vigila_cn_state (
        cn, problem_active, problem_signature, problem_payload, absent_streak,
        last_seen_active_run_id, last_seen_active_at, last_completed_run_id, last_completed_at, updated_at
      ) VALUES (
        ${cn}, ${next.problem_active}, ${next.problem_signature}, ${next.problem_payload ? JSON.stringify(next.problem_payload) : null}::jsonb, ${next.absent_streak},
        ${lastSeenActiveRunId}::uuid, ${current.status === "problem_active" ? new Date() : (prev?.last_seen_active_at ? new Date(prev.last_seen_active_at) : null)},
        ${input.runId}::uuid, now(), now()
      )
      ON CONFLICT (cn) DO UPDATE SET
        problem_active = EXCLUDED.problem_active,
        problem_signature = EXCLUDED.problem_signature,
        problem_payload = EXCLUDED.problem_payload,
        absent_streak = EXCLUDED.absent_streak,
        last_seen_active_run_id = EXCLUDED.last_seen_active_run_id,
        last_seen_active_at = EXCLUDED.last_seen_active_at,
        last_completed_run_id = EXCLUDED.last_completed_run_id,
        last_completed_at = EXCLUDED.last_completed_at,
        updated_at = now()
    `;

    // Global event (dedup by unique index)
    let eventId: string | null = null;
    if (transition.eventType) {
      const inserted = asRows<{ id: string }>(await sql`
        INSERT INTO vigila_supply_events (run_id, slot_key, cn, event_type, old_signature, new_signature, old_payload, new_payload, detected_at)
        VALUES (
          ${input.runId}::uuid, ${input.slotKey}, ${cn}, ${transition.eventType},
          ${prev?.problem_signature ?? null}, ${current.signature},
          ${prev?.problem_payload ? JSON.stringify(prev.problem_payload) : null}::jsonb,
          ${current.payload ? JSON.stringify(current.payload) : null}::jsonb,
          now()
        )
        ON CONFLICT (run_id, cn, event_type, COALESCE(old_signature,''), COALESCE(new_signature,''))
        DO NOTHING
        RETURNING id
      `);
      if (inserted[0]?.id) {
        eventId = inserted[0].id;
        eventsCreated += 1;
      } else {
        const existing = asRows<{ id: string }>(await sql`
          SELECT id FROM vigila_supply_events
          WHERE run_id = ${input.runId}::uuid AND cn = ${cn} AND event_type = ${transition.eventType}
            AND COALESCE(old_signature,'') = COALESCE(${prev?.problem_signature ?? null},'')
            AND COALESCE(new_signature,'') = COALESCE(${current.signature},'')
          LIMIT 1
        `);
        eventId = existing[0]?.id ?? null;
      }
    }

    const cnSubs = subsByCn.get(cn) || [];
    for (const sub of cnSubs) {
      const isFirstKnownObservation = sub.last_known_status == null && sub.last_known_signature == null && sub.baseline_signature == null && sub.baseline_status == null;
      const comparison = compareSubscriptionAgainstCurrent({
        sub: {
          lastKnownStatus: sub.last_known_status,
          lastKnownSignature: sub.last_known_signature,
          baselineStatus: sub.baseline_status,
          baselineSignature: sub.baseline_signature,
        },
        current: { status: current.status, signature: current.signature },
        globalEventType: transition.eventType,
        isFirstKnownObservation,
      });

      // Always update last_known_* for active subs after evaluation.
      await sql`
        UPDATE vigila_subscriptions
        SET last_known_status = ${current.status},
            last_known_signature = ${current.signature},
            last_known_problem_payload = ${JSON.stringify(current.payload)}::jsonb,
            last_known_checked_at = now(),
            last_known_run_id = ${input.runId}::uuid,
            updated_at = now()
        WHERE id = ${sub.id}::uuid
      `;

      if (comparison.kind !== "notify") continue;

      const oldSigOrClear = comparison.oldSignature ?? "clear";
      const newSigOrClear = comparison.newSignature ?? "clear";
      const dedupeKey = eventId
        ? `event:${eventId}`
        : `catchup:${cn}:${comparison.eventType}:${oldSigOrClear}:${newSigOrClear}`;
      const idempotencyKey = `vigila-alert:${sub.id}:${dedupeKey}`;
      const payload = {
        version: 1,
        cn,
        medName: sub.med_name,
        presentationName: sub.presentation_name,
        labName: sub.lab_name,
        nregistro: sub.nregistro,
        eventType: comparison.eventType,
        oldSignature: comparison.oldSignature,
        newSignature: comparison.newSignature,
        current,
      };

      // Supersede older pending/failed unsent notifications for same sub+cn.
      const sup = asRows<{ id: string }>(await sql`
        UPDATE vigila_alert_notifications
        SET status = 'suppressed', reason = 'superseded', updated_at = now()
        WHERE subscription_id = ${sub.id}::uuid
          AND cn = ${cn}
          AND status IN ('pending','failed')
          AND dedupe_key <> ${dedupeKey}
        RETURNING id
      `);
      suppressed += sup.length;

      const insertedNotif = asRows<{ id: string }>(await sql`
        INSERT INTO vigila_alert_notifications (
          subscription_id, event_id, run_id, cn, dedupe_key, event_type,
          old_signature, new_signature, payload, status, reason, attempt_count, max_attempts,
          next_attempt_at, idempotency_key, created_at, updated_at
        ) VALUES (
          ${sub.id}::uuid, ${eventId}::uuid, ${input.runId}::uuid, ${cn}, ${dedupeKey}, ${comparison.eventType},
          ${comparison.oldSignature}, ${comparison.newSignature}, ${JSON.stringify(payload)}::jsonb, 'pending', NULL, 0, 3,
          NULL, ${idempotencyKey}, now(), now()
        )
        ON CONFLICT (subscription_id, dedupe_key) DO NOTHING
        RETURNING id
      `);
      if (insertedNotif[0]?.id) notificationsCreated += 1;
    }
  }

  return { eventsCreated, notificationsCreated, cnsProcessed: cns.length, suppressed };
}

export function summarizeMode(mode: VigilaScanMode) {
  return {
    mode,
    isRealScan: isRealScanMode(mode),
    persistsState: mode === "scan_no_send" || mode === "scan_and_drain",
    sends: false, // 4A
  };
}

export function buildDatasetHash(items: Array<{ cn: string; signature: string | null }>): string {
  const sorted = [...items].sort((a, b) => a.cn.localeCompare(b.cn));
  const raw = JSON.stringify(sorted);
  // lightweight deterministic hash without importing node crypto in this module (used only for summary)
  let h = 2166136261;
  for (let i = 0; i < raw.length; i += 1) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

export function getProblemSignaturesByCn(datasetByCn: Map<string, SupplyProblem[]>): Map<string, { status: VigilaProblemStatus; signature: string | null; payload: VigilaProblemPayload }> {
  const out = new Map<string, { status: VigilaProblemStatus; signature: string | null; payload: VigilaProblemPayload }>();
  for (const [cn, problems] of datasetByCn.entries()) {
    out.set(cn, buildProblemState(problems));
  }
  return out;
}

export function computeDryRunDiff(input: {
  trackedCns: string[];
  datasetByCn: Map<string, SupplyProblem[]>;
  prevStates: Map<string, CnStateRow>;
  subs: ActiveSubscriptionRow[];
}): { events: Array<{ cn: string; eventType: GlobalTransitionEventType }>; notifications: number } {
  const events: Array<{ cn: string; eventType: GlobalTransitionEventType }> = [];
  let notifications = 0;
  const subsByCn = new Map<string, ActiveSubscriptionRow[]>();
  for (const s of input.subs) {
    const list = subsByCn.get(s.cn) || []; list.push(s); subsByCn.set(s.cn, list);
  }
  for (const cn of normalizeCnList(input.trackedCns)) {
    const current = buildProblemState(input.datasetByCn.get(cn) || []);
    const prev = input.prevStates.get(cn) ?? null;
    const transition = computeGlobalCnTransition({
      previous: prev ? { problem_active: prev.problem_active, problem_signature: prev.problem_signature, absent_streak: prev.absent_streak } : null,
      current,
    });
    if (transition.eventType) events.push({ cn, eventType: transition.eventType });
    for (const sub of subsByCn.get(cn) || []) {
      const isFirstKnownObservation = sub.last_known_status == null && sub.last_known_signature == null && sub.baseline_signature == null && sub.baseline_status == null;
      const comparison = compareSubscriptionAgainstCurrent({
        sub: { lastKnownStatus: sub.last_known_status, lastKnownSignature: sub.last_known_signature, baselineStatus: sub.baseline_status, baselineSignature: sub.baseline_signature },
        current: { status: current.status, signature: current.signature },
        globalEventType: transition.eventType,
        isFirstKnownObservation,
      });
      if (comparison.kind === "notify") notifications += 1;
    }
  }
  return { events, notifications };
}
