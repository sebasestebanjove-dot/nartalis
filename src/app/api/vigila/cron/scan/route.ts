import { NextRequest, NextResponse } from "next/server";
import { loadFreshSupplyDataset } from "../../../../../lib/suministro";
import {
  applyRealScanForTrackedCns,
  buildDatasetHash,
  claimPendingAlertNotifications,
  computeDryRunDiff,
  countEligiblePendingAlertNotifications,
  createScanRun,
  expireStaleRunningRuns,
  getActiveSubscriptionsByCns,
  getAlertNotificationStateForSend,
  getAllActiveTrackedCns,
  getCnStates,
  getLatestCompletedRealRun,
  markAlertNotificationFailed,
  markAlertNotificationSent,
  markScanRunCompleted,
  markScanRunFailed,
  recoverExpiredSendingAlertNotifications,
  setAlertNotificationUnsubscribeToken,
  suppressAlertNotification,
} from "../../../../../lib/vigila-scan-db";
import {
  buildProblemState,
  computeNextAlertAttempt,
  extractAlertEmailDetails,
  getAlertEmailStatusLabels,
  getCurrentMadridSlotKey,
  isRealScanMode,
  normalizeDrainLimit,
  VIGILA_DRAIN_LEASE_MINUTES,
  type VigilaScanMode,
} from "../../../../../lib/vigila-scan";
import {
  buildVigilaActionUrl,
  buildVigilaManageUrl,
  canRunVigilaAlertDrainInEnvironment,
  getVigilaAlertBaseUrl,
  hasVigilaAlertSendConfig,
  isVigilaAlertSendEnabled,
  isVigilaAlertTestMode,
  isVigilaRealProduction,
  parseVigilaAlertTestAllowlist,
  timingSafeEqualString,
} from "../../../../../lib/vigila-subscription";
import { createUnsubscribeTokenForSubscription, createManageTokenForSubscription } from "../../../../../lib/vigila-subscription-db";
import { buildVigilaAlertEmail } from "../../../../../lib/vigila-email";
import { sendVigilaEmail } from "../../../../../lib/vigila-mailer";

const NO_STORE = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
function json(body: unknown, status = 200) { return NextResponse.json(body, { status, headers: NO_STORE }); }

function getBearerToken(request: NextRequest): string | null {
  const h = request.headers.get("authorization") || "";
  const m = h.match(/^Bearer\s+(.+)$/i);
  return m?.[1] ?? null;
}
function hasQuerySecret(request: NextRequest): boolean { return request.nextUrl.searchParams.has("secret"); }
function safeEqualSecret(provided: string | null, expected: string | undefined): boolean {
  const exp = (expected || "").trim();
  if (!provided || !exp) return false;
  return timingSafeEqualString(provided, exp);
}
function parseMode(value: unknown): VigilaScanMode | null {
  return value === "simulate" || value === "scan_no_send" || value === "scan_and_drain" || value === "drain_only" || value === "fixture" ? value : null;
}

type DrainSummary = {
  attempted: boolean;
  skipped?: boolean;
  reason?: string;
  claimed: number;
  sent: number;
  failed: number;
  suppressed: number;
  recoveredStaleSending: number;
  skippedAllowlist: number;
  skippedNotEligible: number;
  remainingEligible: number;
};

async function drainPendingAlerts(input: { limit: number; allowlist: string[]; baseUrl: string; from: string }): Promise<DrainSummary> {
  const recoveredStaleSending = await recoverExpiredSendingAlertNotifications().catch(() => 0);
  const claimed = await claimPendingAlertNotifications({ limit: input.limit, allowlistEmails: input.allowlist, leaseMinutes: VIGILA_DRAIN_LEASE_MINUTES });
  let sent = 0;
  let failed = 0;
  let suppressed = 0;
  let skippedAllowlist = 0;
  let skippedNotEligible = 0;

  for (const n of claimed) {
    const state = await getAlertNotificationStateForSend(n.id);
    if (!state) { suppressed += 1; continue; }
    const emailNorm = (state.email_normalized || "").toLowerCase();
    if (state.subscription_status !== "active" || !input.allowlist.includes(emailNorm)) {
      await suppressAlertNotification({ notificationId: n.id, reason: state.subscription_status !== "active" ? "subscription_not_active" : "allowlist_blocked" });
      suppressed += 1;
      if (state.subscription_status === "active") skippedAllowlist += 1;
      else skippedNotEligible += 1;
      continue;
    }

    let token;
    try {
      token = await createUnsubscribeTokenForSubscription(state.subscription_id);
      await setAlertNotificationUnsubscribeToken(n.id, token.tokenId);
    } catch {
      const decision = computeNextAlertAttempt({ attemptCount: state.attempt_count, maxAttempts: state.max_attempts, errorClass: "temporary", nowMs: Date.now() });
      await markAlertNotificationFailed({ notificationId: n.id, reason: "unsubscribe_token_create_failed", terminal: decision.terminal, nextAttemptAtIso: decision.nextAttemptAtIso });
      failed += 1;
      continue;
    }

    const unsubscribeUrl = buildVigilaActionUrl(input.baseUrl, "/vigila/baja", token.token);
    const vigilaUrl = new URL("/vigila", input.baseUrl).toString();
    let manageUrl: string | undefined;
    try {
      const manage = await createManageTokenForSubscription(state.subscription_id);
      manageUrl = buildVigilaManageUrl(input.baseUrl, manage.token);
    } catch {
      console.error("vigila_manage_token_create_failed", { context: "alert_email" });
    }
    const labels = getAlertEmailStatusLabels(n.event_type);
    const details = extractAlertEmailDetails(n.payload);
    const content = buildVigilaAlertEmail({
      eventType: n.event_type,
      medName: n.med_name,
      presentationName: n.presentation_name,
      cn: n.cn,
      labName: n.lab_name,
      previousStatusLabel: labels.previous,
      currentStatusLabel: labels.current,
      expectedStart: details.expectedStart,
      expectedEnd: details.expectedEnd,
      observation: details.observation,
      lastCheckedAt: new Date().toISOString(),
      vigilaUrl,
      unsubscribeUrl,
      manageUrl,
    });

    const sendResult = await sendVigilaEmail({ to: emailNorm, from: input.from, content, idempotencyKey: n.idempotency_key });

    if (sendResult.ok) {
      await markAlertNotificationSent({ notificationId: n.id, subscriptionId: state.subscription_id, runId: state.run_id, eventType: state.event_type, newSignature: state.new_signature });
      sent += 1;
      console.log("[vigila] alert_send_ok", { notificationId: n.id, cn: n.cn, eventType: n.event_type, attempt: state.attempt_count });
    } else {
      const decision = computeNextAlertAttempt({ attemptCount: state.attempt_count, maxAttempts: state.max_attempts, errorClass: sendResult.errorClass, nowMs: Date.now() });
      await markAlertNotificationFailed({ notificationId: n.id, reason: decision.reason, terminal: decision.terminal, nextAttemptAtIso: decision.nextAttemptAtIso });
      failed += 1;
      console.error("[vigila] alert_send_failed", { notificationId: n.id, cn: n.cn, eventType: n.event_type, attempt: state.attempt_count, reasonClass: sendResult.errorClass, code: sendResult.reason });
    }
  }

  const remainingEligible = await countEligiblePendingAlertNotifications(input.allowlist).catch(() => 0);
  return { attempted: true, claimed: claimed.length, sent, failed, suppressed, recoveredStaleSending, skippedAllowlist, skippedNotEligible, remainingEligible };
}

async function runScanCore(input: {
  request: NextRequest;
  mode: VigilaScanMode;
  triggerType: "vercel_cron" | "manual_post" | "manual_get";
  slot: { slotKey: string; slotLocalDate: string; slotLocalTime: "08:30" | "18:30" } | null;
  acceptTotalDrop: boolean;
  reason?: string;
  fixtureProblemsByCn?: Map<string, Array<{ tipoProblemaSuministro?: number; fini: number | null; ffin: number | null; observ: string }>>;
  now?: Date;
}) {
  const { mode, triggerType } = input;

  if (mode === "fixture") {
    if (isVigilaRealProduction()) return json({ ok: false, error: "forbidden", message: "fixture no permitido en produccion real." }, 403);
    if ((process.env.VIGILA_ALERT_TEST_MODE || "").trim() !== "1") {
      return json({ ok: false, error: "forbidden", message: "fixture requiere VIGILA_ALERT_TEST_MODE=1." }, 403);
    }
  }

  const trackedCns = await getAllActiveTrackedCns();
  if (trackedCns.length === 0) {
    return json({ ok: true, skipped: true, reason: "no_active_tracked_cns", mode, triggerType }, 200);
  }

  let datasetByCn: Map<string, Array<{ tipoProblemaSuministro?: number; fini: number | null; ffin: number | null; observ: string; cn?: string; nombre?: string; finiFmt?: string; ffinFmt?: string }>>;
  let totalFilas: number | null = null;
  let activeRows: number | null = null;
  let pagesFetched: number | null = null;
  let datasetHash: string | null = null;
  try {
    if (mode === "fixture") {
      datasetByCn = input.fixtureProblemsByCn ?? new Map();
      activeRows = Array.from(datasetByCn.values()).reduce((a, arr) => a + arr.length, 0);
    } else {
      const ds = await loadFreshSupplyDataset();
      datasetByCn = ds.snapshot.itemsByCn;
      totalFilas = ds.totalFilas;
      activeRows = ds.activeRows;
      pagesFetched = ds.pagesFetched;
    }
    const sigs = Array.from(trackedCns).map((cn) => {
      const st = buildProblemState((datasetByCn.get(cn) || []) as never);
      return { cn, signature: st.signature };
    });
    datasetHash = buildDatasetHash(sigs);
  } catch (e) {
    const scanErr = { ok: false, error: "cima_dataset_invalid", message: e instanceof Error ? e.message : "dataset_error" };
    return json(scanErr, 503);
  }

  if (mode === "simulate" || mode === "fixture") {
    const prevStates = await getCnStates(trackedCns);
    const subs = await getActiveSubscriptionsByCns(trackedCns);
    const diff = computeDryRunDiff({ trackedCns, datasetByCn: datasetByCn as never, prevStates, subs });
    return json({ ok: true, mode, dryRun: true, persisted: false, triggerType, trackedCns: trackedCns.length, totalFilas, activeRows, pagesFetched, datasetHash, diff }, 200);
  }

  if (!input.slot) return json({ ok: false, error: "slot_required" }, 400);
  const slot = input.slot;

  await expireStaleRunningRuns().catch(() => 0);

  if (totalFilas != null) {
    const prev = await Promise.resolve(getLatestCompletedRealRun()).catch(() => null);
    const previousComparableTotal = prev?.cima_total_filas ?? null;
    const suspicious = !input.acceptTotalDrop && (totalFilas < 100 || (previousComparableTotal != null && previousComparableTotal > 0 && totalFilas < previousComparableTotal * 0.5));
    if (suspicious) {
      const leaseOwner = crypto.randomUUID();
      const created = await createScanRun({ slotKey: slot.slotKey, slotLocalDate: slot.slotLocalDate, slotLocalTime: slot.slotLocalTime, triggerType, mode, leaseOwner, isRealScan: false });
      if (created.kind === "created") {
        await markScanRunFailed(created.run.id, { code: "suspicious_total_drop", detail: `totalFilas=${totalFilas} prev=${previousComparableTotal ?? "none"}`, summary: { totalFilas, previousComparableTotal, acceptTotalDrop: input.acceptTotalDrop, reason: input.reason ?? null } });
      }
      return json({ ok: false, error: "suspicious_total_drop", slot, totalFilas, previousComparableTotal, accepted: false }, 409);
    }
  }

  const leaseOwner = crypto.randomUUID();
  const realScan = isRealScanMode(mode);
  const created = await createScanRun({ slotKey: slot.slotKey, slotLocalDate: slot.slotLocalDate, slotLocalTime: slot.slotLocalTime, triggerType, mode, leaseOwner, isRealScan: realScan });
  if (created.kind !== "created") {
    if (created.kind === "duplicate_completed") return json({ ok: true, skipped: true, reason: "slot_already_completed", slot }, 200);
    return json({ ok: true, skipped: true, reason: "slot_running", slot }, 202);
  }

  const runId = created.run.id;
  try {
    const applied = await applyRealScanForTrackedCns({ runId, slotKey: slot.slotKey, datasetByCn: datasetByCn as never, trackedCns });
    await markScanRunCompleted({ runId, isRealScan: realScan, cimaTotalFilas: totalFilas, cimaActiveRows: activeRows, cimaPages: pagesFetched, datasetHash, summary: { mode, triggerType, trackedCns: trackedCns.length, totalFilas, activeRows, pagesFetched, acceptTotalDrop: input.acceptTotalDrop || false, reason: input.reason ?? null, ...applied, send: { attempted: false, reason: "not_implemented_4a" } } });
    const drain = { ok: true, skipped: true, reason: "mode_without_drain" };
    return json({ ok: true, mode, triggerType, slot, persisted: true, runId, trackedCns: trackedCns.length, totalFilas, activeRows, pagesFetched, datasetHash, result: applied, drain }, 200);
  } catch (e) {
    await markScanRunFailed(runId, { code: "scan_failed", detail: e instanceof Error ? e.message : "scan_failed" }).catch(() => undefined);
    return json({ ok: false, error: "scan_failed", runId, slot }, 500);
  }
}

export async function GET(request: NextRequest) {
  if (hasQuerySecret(request)) return json({ ok: false, error: "unauthorized" }, 401);
  if (!safeEqualSecret(getBearerToken(request), process.env.CRON_SECRET)) {
    return json({ ok: false, error: "unauthorized" }, 401);
  }
  const now = new Date();
  const slot = getCurrentMadridSlotKey(now);
  if (!slot) return json({ ok: true, skipped: true, reason: "outside_slot_window" }, 200);
  return runScanCore({ request, mode: "scan_no_send", triggerType: "vercel_cron", slot, acceptTotalDrop: false, now });
}

export async function POST(request: NextRequest) {
  if (hasQuerySecret(request)) return json({ ok: false, error: "unauthorized" }, 401);
  if (!safeEqualSecret(getBearerToken(request), process.env.VIGILA_CRON_SECRET)) {
    return json({ ok: false, error: "unauthorized" }, 401);
  }

  let body: unknown = null;
  try { body = await request.json(); } catch { body = {}; }
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const mode = parseMode(b.mode) ?? "simulate";

  if (mode === "drain_only" || mode === "scan_and_drain") {
    if (!canRunVigilaAlertDrainInEnvironment(process.env)) {
      return json({ ok: false, error: "alert_send_environment_blocked", message: "drain solo permitido en local/vigila-dev" }, 403);
    }
    const limitParsed = normalizeDrainLimit(b.limit);
    if (!limitParsed.ok) return json({ ok: false, error: "invalid_limit" }, 400);

    if (mode === "drain_only") {
      if (!isVigilaAlertSendEnabled(process.env)) {
        return json({ ok: true, mode: "drain_only", skipped: true, reason: "alert_send_disabled", drain: { attempted: false, claimed: 0, sent: 0, failed: 0, suppressed: 0, recoveredStaleSending: 0, skippedAllowlist: 0, skippedNotEligible: 0, remainingEligible: 0 } }, 200);
      }
      if (!isVigilaAlertTestMode(process.env)) return json({ ok: false, error: "alert_test_mode_required" }, 403);
      const allowlist = parseVigilaAlertTestAllowlist(process.env);
      if (allowlist.length === 0) return json({ ok: false, error: "alert_test_allowlist_required" }, 403);
      if (!hasVigilaAlertSendConfig(process.env)) return json({ ok: false, error: "alert_send_config_missing" }, 503);
      const baseUrl = getVigilaAlertBaseUrl(process.env);
      const from = (process.env.EMAIL_FROM_VIGILA || "").trim();
      if (!baseUrl || !from) return json({ ok: false, error: "alert_send_config_missing" }, 503);
      const drain = await drainPendingAlerts({ limit: limitParsed.limit, allowlist, baseUrl, from });
      return json({ ok: true, mode: "drain_only", triggerType: "manual_post", drain }, 200);
    }

    const acceptTotalDrop = b.acceptTotalDrop === true;
    const reason = typeof b.reason === "string" ? b.reason.slice(0, 200) : undefined;
    if (acceptTotalDrop && !reason) return json({ ok: false, error: "reason_required_for_override" }, 400);
    const now = new Date();
    const slotReq = b.slot;
    let slot: { slotKey: string; slotLocalDate: string; slotLocalTime: "08:30" | "18:30" } | null = null;
    if (slotReq === "08:30" || slotReq === "18:30") {
      const currentSlot = getCurrentMadridSlotKey(now);
      if (!currentSlot || currentSlot.slotLocalTime !== slotReq) {
        return json({ ok: false, error: "outside_slot_window", message: "Fuera de ventana para el slot indicado." }, 400);
      }
      slot = currentSlot;
    } else if (slotReq === "now" || slotReq == null) {
      const currentSlot = getCurrentMadridSlotKey(now);
      if (!currentSlot) return json({ ok: false, error: "outside_slot_window", message: "Fuera de ventana. Indica slot 08:30 o 18:30." }, 400);
      slot = currentSlot;
    } else {
      return json({ ok: false, error: "invalid_slot" }, 400);
    }

    if (!isVigilaAlertSendEnabled(process.env)) {
      const scanRes = await runScanCore({ request, mode: "scan_no_send", triggerType: "manual_post", slot, acceptTotalDrop, reason, now });
      const scanBody = await scanRes.clone().json().catch(() => ({}));
      return json({ ok: scanRes.status < 400, mode: "scan_and_drain", scan: scanBody, drain: { attempted: false, skipped: true, reason: "alert_send_disabled", claimed: 0, sent: 0, failed: 0, suppressed: 0, recoveredStaleSending: 0, skippedAllowlist: 0, skippedNotEligible: 0, remainingEligible: 0 } }, scanRes.status);
    }

    if (!isVigilaAlertTestMode(process.env)) return json({ ok: false, error: "alert_test_mode_required" }, 403);
    const allowlist = parseVigilaAlertTestAllowlist(process.env);
    if (allowlist.length === 0) return json({ ok: false, error: "alert_test_allowlist_required" }, 403);
    if (!hasVigilaAlertSendConfig(process.env)) return json({ ok: false, error: "alert_send_config_missing" }, 503);
    const baseUrl = getVigilaAlertBaseUrl(process.env);
    const from = (process.env.EMAIL_FROM_VIGILA || "").trim();
    if (!baseUrl || !from) return json({ ok: false, error: "alert_send_config_missing" }, 503);

    let scanRes: NextResponse;
    try {
      scanRes = await runScanCore({ request, mode: "scan_no_send", triggerType: "manual_post", slot, acceptTotalDrop, reason, now });
    } catch {
      let drain: DrainSummary | { attempted: false; error: string } = { attempted: false, error: "drain_not_run" };
      try { drain = await drainPendingAlerts({ limit: limitParsed.limit, allowlist, baseUrl, from }); } catch { drain = { attempted: false, error: "drain_failed" }; }
      return json({ ok: false, error: "scan_failed", scan: { ok: false, error: "scan_failed" }, drain }, 500);
    }

    const scanBody = await scanRes.clone().json().catch(() => ({ ok: false, error: "invalid_scan_response" }));
    if (scanRes.status >= 400) {
      let drain: DrainSummary | { attempted: false; error: string };
      try { drain = await drainPendingAlerts({ limit: limitParsed.limit, allowlist, baseUrl, from }); } catch { drain = { attempted: false, error: "drain_failed" }; }
      return json({ ok: false, error: (scanBody as { error?: string }).error || "scan_failed", scan: scanBody, drain }, scanRes.status);
    }

    const drain = await drainPendingAlerts({ limit: limitParsed.limit, allowlist, baseUrl, from });
    return json({ ok: true, mode: "scan_and_drain", triggerType: "manual_post", scan: scanBody, drain }, 200);
  }

  const acceptTotalDrop = b.acceptTotalDrop === true;
  const reason = typeof b.reason === "string" ? b.reason.slice(0, 200) : undefined;
  if (acceptTotalDrop && !reason) return json({ ok: false, error: "reason_required_for_override" }, 400);

  const now = new Date();
  let slot: { slotKey: string; slotLocalDate: string; slotLocalTime: "08:30" | "18:30" } | null = null;
  if (isRealScanMode(mode)) {
    const slotReq = b.slot;
    if (slotReq === "08:30" || slotReq === "18:30") {
      const currentSlot = getCurrentMadridSlotKey(now);
      if (!currentSlot || currentSlot.slotLocalTime !== slotReq) {
        return json({ ok: false, error: "outside_slot_window", message: "Fuera de ventana para el slot indicado." }, 400);
      }
      slot = currentSlot;
    } else if (slotReq === "now" || slotReq == null) {
      const currentSlot = getCurrentMadridSlotKey(now);
      if (!currentSlot) return json({ ok: false, error: "outside_slot_window", message: "Fuera de ventana. Indica slot 08:30 o 18:30." }, 400);
      slot = currentSlot;
    } else {
      return json({ ok: false, error: "invalid_slot" }, 400);
    }
  }

  let fixtureProblemsByCn: Map<string, Array<{ tipoProblemaSuministro?: number; fini: number | null; ffin: number | null; observ: string }>> | undefined;
  if (mode === "fixture") {
    const raw = b.fixtureByCn;
    fixtureProblemsByCn = new Map();
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
      for (const [cn, arr] of Object.entries(raw as Record<string, unknown>)) {
        if (Array.isArray(arr)) fixtureProblemsByCn.set(cn, arr as never);
      }
    }
  }

  return runScanCore({ request, mode, triggerType: "manual_post", slot, acceptTotalDrop, reason, fixtureProblemsByCn, now });
}
