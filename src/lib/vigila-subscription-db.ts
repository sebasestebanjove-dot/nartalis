import { sql } from "./db";
import {
  VIGILA_CONSENT_SOURCE,
  VIGILA_CONSENT_VERSION,
  generateActionToken,
  getConfirmExpiresAt,
  getManageTokenExpiresAt,
  hashActionToken,
  isConfirmTokenExpired,
  isManageTokenExpired,
  maskEmailForDisplay,
} from "./vigila-subscription";
import type { VigilaProblemPayload, VigilaProblemStatus } from "./vigila-scan";
import { normalizeMetricOrigin } from "./vigila-metrics";

export type DbSubscriptionStatus = "pending_confirmation" | "active" | "unsubscribed";
export type DbTokenPurpose = "confirm" | "unsubscribe";

export type VigilaSubscriptionRow = {
  id: string;
  subscriber_id: string;
  email_normalized: string;
  cn: string;
  nregistro: string;
  med_name: string;
  presentation_name: string;
  lab_name: string | null;
  is_commercialized: boolean;
  status: DbSubscriptionStatus;
  consent_at: string;
  consent_text_version: string;
  confirmed_at: string | null;
  unsubscribed_at: string | null;
  baseline_status: "problem_active" | "no_problem_known" | null;
  baseline_checked_at: string | null;
  baseline_synced_at: string | null;
  baseline_stale: boolean | null;
  baseline_source: string | null;
  last_notified_state: string | null;
  last_notified_at: string | null;
  origin_code?: string | null;
  created_at: string;
  updated_at: string;
};

export type VigilaManageListRow = {
  id: string;
  cn: string;
  nregistro: string;
  med_name: string;
  presentation_name: string;
  lab_name: string | null;
  status: DbSubscriptionStatus;
  consent_at: string;
  confirmed_at: string | null;
  unsubscribed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type VigilaManageTokenRow = {
  token_id: string;
  subscriber_id: string;
  email_normalized: string;
  email_confirmed_at: string | null;
  expires_at: string | null;
  used_at: string | null;
  invalidated_at: string | null;
};

function asRows<T>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[];
  if (value && typeof value === "object" && "rows" in value && Array.isArray((value as { rows?: unknown }).rows)) {
    return (value as { rows: T[] }).rows;
  }
  return [];
}

export type UpsertPendingResult =
  | { kind: "active"; subscriptionId: string }
  | { kind: "pending_created"; subscriptionId: string; confirmToken: string; unsubscribeToken: string }
  | { kind: "pending_resent"; subscriptionId: string; confirmToken: string; unsubscribeToken: string }
  | { kind: "pending_cooldown"; subscriptionId: string }
  | { kind: "reactivated_pending"; subscriptionId: string; confirmToken: string; unsubscribeToken: string };

type ExistingSubRow = {
  id: string;
  status: DbSubscriptionStatus;
  last_confirm_created_at: string | null;
};

export async function upsertPendingSubscription(input: {
  emailNormalized: string;
  cn: string;
  nregistro: string;
  medName: string;
  presentationName: string;
  labName: string | null;
  originCode?: string | null;
  now?: Date;
  cooldownActive: (createdAt: string | null) => boolean;
}): Promise<UpsertPendingResult> {
  const now = input.now ?? new Date();
  const originCode = normalizeMetricOrigin(input.originCode ?? "directo");

  const subscriberRows = asRows<{ id: string }>(await sql`
    INSERT INTO vigila_subscribers (email_normalized, last_seen_at)
    VALUES (${input.emailNormalized}, now())
    ON CONFLICT (email_normalized)
    DO UPDATE SET last_seen_at = now()
    RETURNING id
  `);
  const subscriberId = subscriberRows[0]?.id;
  if (!subscriberId) throw new Error("subscriber_upsert_failed");

  const existingRows = asRows<ExistingSubRow>(await sql`
    SELECT s.id, s.status,
      (
        SELECT t.created_at::text
        FROM vigila_action_tokens t
        WHERE t.subscription_id = s.id
          AND t.purpose = 'confirm'
          AND t.invalidated_at IS NULL
        ORDER BY t.created_at DESC
        LIMIT 1
      ) AS last_confirm_created_at
    FROM vigila_subscriptions s
    WHERE s.subscriber_id = ${subscriberId} AND s.cn = ${input.cn}
    LIMIT 1
  `);
  const existing = existingRows[0];

  if (!existing) {
    const confirmToken = generateActionToken();
    const unsubscribeToken = generateActionToken();
    const confirmHash = hashActionToken(confirmToken);
    const unsubscribeHash = hashActionToken(unsubscribeToken);
    const confirmExpiresAt = getConfirmExpiresAt(now);

    const inserted = asRows<{ id: string }>(await sql`
      WITH ins_sub AS (
        INSERT INTO vigila_subscriptions (
          subscriber_id, cn, nregistro, med_name, presentation_name, lab_name,
          is_commercialized, status, consent_at, consent_text_version, consent_source,
          confirmed_at, unsubscribed_at, baseline_status, baseline_checked_at, baseline_synced_at, baseline_stale, baseline_source,
          last_notified_state, last_notified_at, origin_code, created_at, updated_at
        ) VALUES (
          ${subscriberId}, ${input.cn}, ${input.nregistro}, ${input.medName}, ${input.presentationName}, ${input.labName},
          true, 'pending_confirmation', ${now}, ${VIGILA_CONSENT_VERSION}, ${VIGILA_CONSENT_SOURCE},
          NULL, NULL, NULL, NULL, NULL, NULL, NULL,
          NULL, NULL, ${originCode}, ${now}, ${now}
        )
        ON CONFLICT (subscriber_id, cn) DO NOTHING
        RETURNING id
      ), ins_confirm AS (
        INSERT INTO vigila_action_tokens (subscription_id, purpose, token_hash, expires_at)
        SELECT id, 'confirm', ${confirmHash}, ${confirmExpiresAt}
        FROM ins_sub
        RETURNING subscription_id
      ), ins_unsub AS (
        INSERT INTO vigila_action_tokens (subscription_id, purpose, token_hash, expires_at)
        SELECT id, 'unsubscribe', ${unsubscribeHash}, NULL
        FROM ins_sub
        RETURNING subscription_id
      )
      SELECT id FROM ins_sub
    `);

    if (inserted[0]?.id) {
      return { kind: "pending_created", subscriptionId: inserted[0].id, confirmToken, unsubscribeToken };
    }
    const raced = asRows<ExistingSubRow>(await sql`
      SELECT s.id, s.status,
        (
          SELECT t.created_at::text FROM vigila_action_tokens t
          WHERE t.subscription_id = s.id AND t.purpose = 'confirm' AND t.invalidated_at IS NULL
          ORDER BY t.created_at DESC LIMIT 1
        ) AS last_confirm_created_at
      FROM vigila_subscriptions s
      WHERE s.subscriber_id = ${subscriberId} AND s.cn = ${input.cn}
      LIMIT 1
    `);
    if (!raced[0]) throw new Error("subscription_race_not_found");
    return handleExisting(raced[0], input, now, originCode);
  }

  return handleExisting(existing, input, now, originCode);
}

async function handleExisting(existing: ExistingSubRow, input: {
  cn: string;
  nregistro: string;
  medName: string;
  presentationName: string;
  labName: string | null;
  cooldownActive: (createdAt: string | null) => boolean;
}, now: Date, originCode: string): Promise<UpsertPendingResult> {
  await sql`
    UPDATE vigila_subscriptions
    SET nregistro = ${input.nregistro},
        med_name = ${input.medName},
        presentation_name = ${input.presentationName},
        lab_name = ${input.labName},
        updated_at = ${now}
    WHERE id = ${existing.id}
  `;

  if (existing.status === "active") {
    return { kind: "active", subscriptionId: existing.id };
  }

  if (existing.status === "unsubscribed") {
    const confirmToken = generateActionToken();
    const unsubscribeToken = generateActionToken();
    const confirmHash = hashActionToken(confirmToken);
    const unsubscribeHash = hashActionToken(unsubscribeToken);
    const confirmExpiresAt = getConfirmExpiresAt(now);

    const updated = asRows<{ id: string }>(await sql`
      WITH target AS (
        SELECT id FROM vigila_subscriptions
        WHERE id = ${existing.id} AND status = 'unsubscribed'
      ), upd_sub AS (
        UPDATE vigila_subscriptions
        SET status = 'pending_confirmation',
            consent_at = ${now},
            consent_text_version = ${VIGILA_CONSENT_VERSION},
            consent_source = ${VIGILA_CONSENT_SOURCE},
            confirmed_at = NULL,
            unsubscribed_at = NULL,
            baseline_status = NULL,
            baseline_checked_at = NULL,
            baseline_synced_at = NULL,
            baseline_stale = NULL,
            baseline_source = NULL,
            last_notified_state = NULL,
            last_notified_at = NULL,
            origin_code = ${originCode},
            updated_at = ${now}
        WHERE id IN (SELECT id FROM target)
        RETURNING id
      ), inv_confirm AS (
        UPDATE vigila_action_tokens
        SET invalidated_at = COALESCE(invalidated_at, now()),
            expires_at = COALESCE(expires_at, now())
        WHERE subscription_id IN (SELECT id FROM upd_sub)
          AND purpose = 'confirm' AND used_at IS NULL AND invalidated_at IS NULL
        RETURNING id
      ), inv_unsub AS (
        UPDATE vigila_action_tokens
        SET invalidated_at = COALESCE(invalidated_at, now())
        WHERE subscription_id IN (SELECT id FROM upd_sub)
          AND purpose = 'unsubscribe' AND used_at IS NULL AND invalidated_at IS NULL
        RETURNING id
      ), ins_confirm AS (
        INSERT INTO vigila_action_tokens (subscription_id, purpose, token_hash, expires_at)
        SELECT id, 'confirm', ${confirmHash}, ${confirmExpiresAt}
        FROM upd_sub
        RETURNING id
      ), ins_unsub AS (
        INSERT INTO vigila_action_tokens (subscription_id, purpose, token_hash, expires_at)
        SELECT id, 'unsubscribe', ${unsubscribeHash}, NULL
        FROM upd_sub
        RETURNING id
      )
      SELECT id FROM upd_sub
    `);

    if (updated[0]?.id) {
      return { kind: "reactivated_pending", subscriptionId: updated[0].id, confirmToken, unsubscribeToken };
    }
    return resolveCurrentState(existing.id);
  }

  if (input.cooldownActive(existing.last_confirm_created_at)) {
    return { kind: "pending_cooldown", subscriptionId: existing.id };
  }

  const confirmToken = generateActionToken();
  const unsubscribeToken = generateActionToken();
  const confirmHash = hashActionToken(confirmToken);
  const unsubscribeHash = hashActionToken(unsubscribeToken);
  const confirmExpiresAt = getConfirmExpiresAt(now);

  const resent = asRows<{ id: string }>(await sql`
    WITH target AS (
      SELECT id FROM vigila_subscriptions
      WHERE id = ${existing.id} AND status = 'pending_confirmation'
    ), upd AS (
      UPDATE vigila_subscriptions
      SET consent_at = ${now},
          consent_text_version = ${VIGILA_CONSENT_VERSION},
          consent_source = ${VIGILA_CONSENT_SOURCE},
          updated_at = ${now}
      WHERE id IN (SELECT id FROM target)
      RETURNING id
    ), inv_confirm AS (
      UPDATE vigila_action_tokens
      SET invalidated_at = COALESCE(invalidated_at, now()),
          expires_at = COALESCE(expires_at, now())
      WHERE subscription_id IN (SELECT id FROM upd)
        AND purpose = 'confirm' AND used_at IS NULL AND invalidated_at IS NULL
      RETURNING id
    ), inv_unsub AS (
      UPDATE vigila_action_tokens
      SET invalidated_at = COALESCE(invalidated_at, now())
      WHERE subscription_id IN (SELECT id FROM upd)
        AND purpose = 'unsubscribe' AND used_at IS NULL AND invalidated_at IS NULL
      RETURNING id
    ), ins_confirm AS (
      INSERT INTO vigila_action_tokens (subscription_id, purpose, token_hash, expires_at)
      SELECT id, 'confirm', ${confirmHash}, ${confirmExpiresAt}
      FROM upd
      RETURNING id
    ), ins_unsub AS (
      INSERT INTO vigila_action_tokens (subscription_id, purpose, token_hash, expires_at)
      SELECT id, 'unsubscribe', ${unsubscribeHash}, NULL
      FROM upd
      RETURNING id
    )
    SELECT id FROM upd
  `);

  if (resent[0]?.id) {
    return { kind: "pending_resent", subscriptionId: resent[0].id, confirmToken, unsubscribeToken };
  }
  return resolveCurrentState(existing.id);
}

async function resolveCurrentState(subscriptionId: string): Promise<UpsertPendingResult> {
  const rows = asRows<{ id: string; status: DbSubscriptionStatus }>(await sql`
    SELECT id, status FROM vigila_subscriptions WHERE id = ${subscriptionId} LIMIT 1
  `);
  const row = rows[0];
  if (!row) throw new Error("subscription_not_found");
  if (row.status === "active") return { kind: "active", subscriptionId: row.id };
  return { kind: "pending_cooldown", subscriptionId: row.id };
}

export type ConfirmResult =
  | { ok: true; status: "active"; idempotent: boolean }
  | { ok: false; reason: "invalid_or_expired" | "not_pending_or_active" };

export async function confirmSubscriptionByToken(token: string, baseline: {
  status: VigilaProblemStatus;
  checkedAt: Date;
  syncedAt: string | null;
  stale: boolean;
  signature?: string | null;
  problemPayload?: VigilaProblemPayload | null;
}): Promise<ConfirmResult> {
  const tokenHash = hashActionToken(token);

  const rows = asRows<{
    token_id: string;
    subscription_id: string;
    expires_at: string | null;
    used_at: string | null;
    invalidated_at: string | null;
    sub_status: DbSubscriptionStatus;
  }>(await sql`
    SELECT t.id as token_id, t.subscription_id, t.expires_at::text as expires_at,
           t.used_at::text as used_at, t.invalidated_at::text as invalidated_at,
           s.status as sub_status
    FROM vigila_action_tokens t
    JOIN vigila_subscriptions s ON s.id = t.subscription_id
    WHERE t.token_hash = ${tokenHash} AND t.purpose = 'confirm'
    LIMIT 1
  `);
  const row = rows[0];
  if (!row) return { ok: false, reason: "invalid_or_expired" };

  const expired = isConfirmTokenExpired(row.expires_at, new Date());
  const invalid = !!row.used_at || !!row.invalidated_at || expired;
  if (invalid) {
    if (row.sub_status === "active" && row.used_at && !row.invalidated_at) {
      return { ok: true, status: "active", idempotent: true };
    }
    return { ok: false, reason: "invalid_or_expired" };
  }

  if (row.sub_status === "active") {
    await sql`
      UPDATE vigila_action_tokens
      SET used_at = now()
      WHERE id = ${row.token_id} AND used_at IS NULL AND invalidated_at IS NULL
    `;
    return { ok: true, status: "active", idempotent: true };
  }

  if (row.sub_status !== "pending_confirmation") {
    return { ok: false, reason: "not_pending_or_active" };
  }

  const signature = baseline.signature ?? null;
  const payloadJson = baseline.problemPayload ? JSON.stringify(baseline.problemPayload) : null;
  const confirmed = asRows<{ id: string }>(await sql`
    WITH target_token AS (
      SELECT t.id AS token_id, t.subscription_id
      FROM vigila_action_tokens t
      JOIN vigila_subscriptions s ON s.id = t.subscription_id
      WHERE t.id = ${row.token_id}
        AND t.purpose = 'confirm'
        AND t.used_at IS NULL
        AND t.invalidated_at IS NULL
        AND t.expires_at > now()
        AND s.status = 'pending_confirmation'
    ), upd_sub AS (
      UPDATE vigila_subscriptions
      SET status = 'active',
          confirmed_at = COALESCE(confirmed_at, now()),
          baseline_status = ${baseline.status},
          baseline_checked_at = ${baseline.checkedAt},
          baseline_synced_at = ${baseline.syncedAt},
          baseline_stale = ${baseline.stale},
          baseline_source = 'cima_psuministro',
          baseline_signature = ${signature},
          baseline_problem_payload = ${payloadJson}::jsonb,
          last_known_status = ${baseline.status},
          last_known_signature = ${signature},
          last_known_problem_payload = ${payloadJson}::jsonb,
          last_known_checked_at = ${baseline.checkedAt},
          updated_at = now()
      WHERE id IN (SELECT subscription_id FROM target_token)
      RETURNING id, subscriber_id
    ), upd_subscriber AS (
      UPDATE vigila_subscribers
      SET email_confirmed_at = COALESCE(email_confirmed_at, now()),
          last_seen_at = now()
      WHERE id IN (SELECT subscriber_id FROM upd_sub)
      RETURNING id
    ), upd_token AS (
      UPDATE vigila_action_tokens
      SET used_at = now()
      WHERE id IN (SELECT token_id FROM target_token)
        AND used_at IS NULL
      RETURNING id
    ), inv_other_confirms AS (
      UPDATE vigila_action_tokens
      SET invalidated_at = COALESCE(invalidated_at, now()),
          expires_at = COALESCE(expires_at, now())
      WHERE subscription_id IN (SELECT id FROM upd_sub)
        AND purpose = 'confirm'
        AND id NOT IN (SELECT token_id FROM target_token)
        AND used_at IS NULL
        AND invalidated_at IS NULL
      RETURNING id
    )
    SELECT id FROM upd_sub
  `);

  if (confirmed[0]?.id) {
    return { ok: true, status: "active", idempotent: false };
  }

  const after = asRows<{ sub_status: DbSubscriptionStatus; used_at: string | null; invalidated_at: string | null }>(await sql`
    SELECT s.status as sub_status, t.used_at::text as used_at, t.invalidated_at::text as invalidated_at
    FROM vigila_action_tokens t
    JOIN vigila_subscriptions s ON s.id = t.subscription_id
    WHERE t.token_hash = ${tokenHash} AND t.purpose = 'confirm'
    LIMIT 1
  `);
  const a = after[0];
  if (a?.sub_status === "active" && a.used_at && !a.invalidated_at) {
    return { ok: true, status: "active", idempotent: true };
  }
  if (a?.sub_status === "active") {
    return { ok: true, status: "active", idempotent: true };
  }
  return { ok: false, reason: "invalid_or_expired" };
}

export async function getSubscriptionForConfirm(token: string): Promise<VigilaSubscriptionRow | null> {
  const tokenHash = hashActionToken(token);
  const rows = asRows<VigilaSubscriptionRow>(await sql`
    SELECT s.*, sub.email_normalized
    FROM vigila_action_tokens t
    JOIN vigila_subscriptions s ON s.id = t.subscription_id
    JOIN vigila_subscribers sub ON sub.id = s.subscriber_id
    WHERE t.token_hash = ${tokenHash} AND t.purpose = 'confirm'
    LIMIT 1
  `);
  return rows[0] ?? null;
}

export type UnsubscribeResult = {
  ok: true;
  found: boolean;
  transitioned: boolean;
  originCode?: string;
  subscription?: {
    subscriptionId: string;
    emailNormalized: string;
    medName: string;
    presentationName: string;
    cn: string;
    labName: string | null;
    unsubscribedAt: string;
  };
};

export type UnsubscribeAllOriginCount = { originCode: string; count: number };
export type UnsubscribeAllResult = {
  ok: true;
  found: boolean;
  transitionedCount: number;
  originCounts?: UnsubscribeAllOriginCount[];
  subscriberId?: string;
  emailNormalized?: string;
  maxUnsubscribedAt?: string;
};

export type CreatedUnsubscribeToken = { tokenId: string; token: string };

export async function createUnsubscribeTokenForSubscription(subscriptionId: string): Promise<CreatedUnsubscribeToken> {
  const token = generateActionToken();
  const tokenHash = hashActionToken(token);
  const rows = asRows<{ id: string }>(await sql`
    INSERT INTO vigila_action_tokens (subscription_id, purpose, token_hash, expires_at)
    VALUES (${subscriptionId}, 'unsubscribe', ${tokenHash}, NULL)
    RETURNING id
  `);
  const tokenId = rows[0]?.id;
  if (!tokenId) throw new Error("unsubscribe_token_insert_failed");
  return { tokenId, token };
}

export async function unsubscribeAllByToken(token: string): Promise<UnsubscribeAllResult> {
  const tokenHash = hashActionToken(token);

  const rows = asRows<{
    subscriber_id: string;
    email_normalized: string;
    transitioned_count: number | string;
    max_unsubscribed_at: string | null;
    origin_counts: unknown;
  }>(await sql`
    WITH token_row AS (
      SELECT t.subscription_id, s.subscriber_id
      FROM vigila_action_tokens t
      JOIN vigila_subscriptions s ON s.id = t.subscription_id
      WHERE t.token_hash = ${tokenHash}
        AND t.purpose = 'unsubscribe'
        AND t.invalidated_at IS NULL
      LIMIT 1
    ), target_subs AS (
      SELECT s.id, s.subscriber_id
      FROM vigila_subscriptions s
      JOIN token_row tr ON tr.subscriber_id = s.subscriber_id
      WHERE s.status IN ('pending_confirmation', 'active')
    ), upd_sub AS (
      UPDATE vigila_subscriptions s
      SET status = 'unsubscribed',
          unsubscribed_at = COALESCE(s.unsubscribed_at, now()),
          updated_at = now()
      WHERE s.id IN (SELECT id FROM target_subs)
      RETURNING s.id, s.subscriber_id, s.unsubscribed_at::text AS unsubscribed_at, s.origin_code
    ), inv_confirm AS (
      UPDATE vigila_action_tokens t
      SET invalidated_at = COALESCE(t.invalidated_at, now()),
          expires_at = COALESCE(t.expires_at, now())
      WHERE t.subscription_id IN (SELECT id FROM upd_sub)
        AND t.purpose = 'confirm'
        AND t.used_at IS NULL
        AND t.invalidated_at IS NULL
      RETURNING t.id
    ), suppr_alerts AS (
      UPDATE vigila_alert_notifications n
      SET status = 'suppressed',
          reason = 'unsubscribed_all',
          updated_at = now()
      WHERE n.subscription_id IN (SELECT id FROM upd_sub)
        AND n.status IN ('pending', 'failed')
      RETURNING n.id
    ), origin_counts AS (
      SELECT COALESCE(NULLIF(origin_code, ''), 'directo') AS origin_code, COUNT(*)::int AS count
      FROM upd_sub
      GROUP BY 1
    ), stats AS (
      SELECT COUNT(*)::int AS transitioned_count,
             MAX(unsubscribed_at) AS max_unsubscribed_at,
             COALESCE((SELECT json_agg(json_build_object('originCode', origin_code, 'count', count) ORDER BY origin_code) FROM origin_counts), '[]'::json) AS origin_counts
      FROM upd_sub
    )
    SELECT tr.subscriber_id,
           sub.email_normalized,
           COALESCE(st.transitioned_count, 0) AS transitioned_count,
           st.max_unsubscribed_at::text AS max_unsubscribed_at,
           COALESCE(st.origin_counts, '[]'::json) AS origin_counts
    FROM token_row tr
    JOIN vigila_subscribers sub ON sub.id = tr.subscriber_id
    LEFT JOIN stats st ON true
    LIMIT 1
  `);

  const row = rows[0];
  if (!row) return { ok: true, found: false, transitionedCount: 0 };

  const transitionedCount = Number(row.transitioned_count || 0);
  const rawCounts = Array.isArray(row.origin_counts) ? row.origin_counts : [];
  const originCounts = rawCounts
    .map((x) => { const r = x as { originCode?: unknown; count?: unknown }; return { originCode: typeof r.originCode === "string" && r.originCode ? r.originCode : "directo", count: Number(r.count || 0) }; })
    .filter((x) => x.count > 0);
  if (transitionedCount <= 0) {
    return { ok: true, found: true, transitionedCount: 0, subscriberId: row.subscriber_id };
  }

  return {
    ok: true,
    found: true,
    transitionedCount,
    originCounts,
    subscriberId: row.subscriber_id,
    emailNormalized: row.email_normalized,
    maxUnsubscribedAt: row.max_unsubscribed_at ?? undefined,
  };
}

export type ManageTokenContext = {
  tokenId: string;
  subscriberId: string;
  emailNormalized: string;
  emailConfirmedAt: string | null;
};

export async function getManageTokenContext(token: string, now = new Date()): Promise<ManageTokenContext | null> {
  const tokenHash = hashActionToken(token);
  const rows = asRows<{
    token_id: string;
    subscriber_id: string;
    email_normalized: string;
    email_confirmed_at: string | null;
    expires_at: string | null;
    invalidated_at: string | null;
  }>(await sql`
    SELECT t.id as token_id,
           t.subscriber_id,
           t.expires_at::text as expires_at,
           t.invalidated_at::text as invalidated_at,
           sub.email_normalized,
           sub.email_confirmed_at::text as email_confirmed_at
    FROM vigila_manage_tokens t
    JOIN vigila_subscribers sub ON sub.id = t.subscriber_id
    WHERE t.token_hash = ${tokenHash}
    LIMIT 1
  `);
  const row = rows[0];
  if (!row || row.invalidated_at) return null;
  if (isManageTokenExpired(row.expires_at, now)) return null;

  await sql`
    UPDATE vigila_manage_tokens
    SET last_used_at = now()
    WHERE id = ${row.token_id} AND invalidated_at IS NULL
  `;

  return {
    tokenId: row.token_id,
    subscriberId: row.subscriber_id,
    emailNormalized: row.email_normalized,
    emailConfirmedAt: row.email_confirmed_at,
  };
}

export async function getConfirmedSubscriberForManageLink(emailNormalized: string): Promise<{ subscriberId: string } | null> {
  const rows = asRows<{ subscriber_id: string }>(await sql`
    SELECT s.id as subscriber_id
    FROM vigila_subscribers s
    WHERE s.email_normalized = ${emailNormalized}
      AND s.email_confirmed_at IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM vigila_subscriptions sub
        WHERE sub.subscriber_id = s.id AND sub.status IN ('pending_confirmation','active')
      )
    LIMIT 1
  `);
  const id = rows[0]?.subscriber_id;
  return id ? { subscriberId: id } : null;
}

export async function createManageTokenForSubscriber(subscriberId: string, now = new Date()): Promise<{ token: string; tokenId: string; expiresAt: Date }> {
  const token = generateActionToken();
  const tokenHash = hashActionToken(token);
  const expiresAt = getManageTokenExpiresAt(now);
  const rows = asRows<{ id: string }>(await sql`
    INSERT INTO vigila_manage_tokens (subscriber_id, token_hash, expires_at, created_at)
    VALUES (${subscriberId}, ${tokenHash}, ${expiresAt}, ${now})
    RETURNING id
  `);
  const tokenId = rows[0]?.id;
  if (!tokenId) throw new Error("manage_token_insert_failed");
  return { token, tokenId, expiresAt };
}

export async function getActiveSubscriptionDetailsById(subscriptionId: string): Promise<{
  subscriptionId: string;
  emailNormalized: string;
  medName: string;
  presentationName: string;
  cn: string;
  labName: string | null;
} | null> {
  const rows = asRows<{
    id: string;
    email_normalized: string;
    med_name: string;
    presentation_name: string;
    cn: string;
    lab_name: string | null;
  }>(await sql`
    SELECT s.id, sub.email_normalized, s.med_name, s.presentation_name, s.cn, s.lab_name
    FROM vigila_subscriptions s
    JOIN vigila_subscribers sub ON sub.id = s.subscriber_id
    WHERE s.id = ${subscriptionId}
      AND s.status = 'active'
    LIMIT 1
  `);
  const r = rows[0];
  if (!r) return null;
  return {
    subscriptionId: r.id,
    emailNormalized: r.email_normalized,
    medName: r.med_name,
    presentationName: r.presentation_name,
    cn: r.cn,
    labName: r.lab_name,
  };
}

export async function createManageTokenForSubscription(subscriptionId: string, now = new Date()): Promise<{ token: string; tokenId: string; expiresAt: Date }> {
  const token = generateActionToken();
  const tokenHash = hashActionToken(token);
  const expiresAt = getManageTokenExpiresAt(now);
  const rows = asRows<{ id: string }>(await sql`
    INSERT INTO vigila_manage_tokens (subscriber_id, token_hash, expires_at, created_at)
    SELECT s.subscriber_id, ${tokenHash}, ${expiresAt}, ${now}
    FROM vigila_subscriptions s
    WHERE s.id = ${subscriptionId}
    RETURNING id
  `);
  const tokenId = rows[0]?.id;
  if (!tokenId) throw new Error("manage_token_insert_failed");
  return { token, tokenId, expiresAt };
}

export async function invalidateAllManageTokensForSubscriber(subscriberId: string): Promise<number> {
  const rows = asRows<{ id: string }>(await sql`
    UPDATE vigila_manage_tokens
    SET invalidated_at = COALESCE(invalidated_at, now())
    WHERE subscriber_id = ${subscriberId} AND invalidated_at IS NULL
    RETURNING id
  `);
  return rows.length;
}

export type ManageListResult =
  | { ok: true; emailMasked: string; emailConfirmedAt: string | null; subscriptions: VigilaManageListRow[] }
  | { ok: false; reason: "invalid_or_expired" };

export async function listManageSubscriptionsByToken(token: string, now = new Date()): Promise<ManageListResult> {
  const ctx = await getManageTokenContext(token, now);
  if (!ctx) return { ok: false, reason: "invalid_or_expired" };
  const rows = asRows<VigilaManageListRow>(await sql`
    SELECT id, cn, nregistro, med_name, presentation_name, lab_name, status,
           consent_at::text as consent_at, confirmed_at::text as confirmed_at,
           unsubscribed_at::text as unsubscribed_at, created_at::text as created_at, updated_at::text as updated_at
    FROM vigila_subscriptions
    WHERE subscriber_id = ${ctx.subscriberId}
      AND status IN ('pending_confirmation', 'active')
    ORDER BY created_at DESC, id DESC
  `);
  return {
    ok: true,
    emailMasked: maskEmailForDisplay(ctx.emailNormalized),
    emailConfirmedAt: ctx.emailConfirmedAt,
    subscriptions: rows,
  };
}

export type ManageUnsubscribeResult = {
  ok: true;
  found: boolean;
  transitioned: boolean;
  originCode?: string;
  subscription?: {
    subscriptionId: string;
    emailNormalized: string;
    medName: string;
    presentationName: string;
    cn: string;
    labName: string | null;
    unsubscribedAt: string;
  };
};
export type ManageUnsubscribeAllResult = {
  ok: true;
  found: boolean;
  transitionedCount: number;
  originCounts?: UnsubscribeAllOriginCount[];
  subscriberId?: string;
  emailNormalized?: string;
  maxUnsubscribedAt?: string;
};

export async function unsubscribeManageSubscriptionByToken(token: string, subscriptionId: string, now = new Date()): Promise<ManageUnsubscribeResult> {
  const ctx = await getManageTokenContext(token, now);
  if (!ctx) return { ok: true, found: false, transitioned: false };
  const transitioned = asRows<{
    id: string;
    origin_code: string | null;
    email_normalized: string;
    med_name: string;
    presentation_name: string;
    cn: string;
    lab_name: string | null;
    unsubscribed_at: string;
  }>(await sql`
    WITH target AS (
      SELECT id FROM vigila_subscriptions
      WHERE id = ${subscriptionId} AND subscriber_id = ${ctx.subscriberId}
    ), upd_sub AS (
      UPDATE vigila_subscriptions
      SET status = 'unsubscribed',
          unsubscribed_at = COALESCE(unsubscribed_at, now()),
          updated_at = now()
      WHERE id IN (SELECT id FROM target)
        AND status IN ('pending_confirmation', 'active')
      RETURNING id, origin_code, unsubscribed_at::text AS unsubscribed_at
    ), inv_confirm AS (
      UPDATE vigila_action_tokens
      SET invalidated_at = COALESCE(invalidated_at, now()),
          expires_at = COALESCE(expires_at, now())
      WHERE subscription_id IN (SELECT id FROM upd_sub)
        AND purpose = 'confirm'
        AND used_at IS NULL
        AND invalidated_at IS NULL
      RETURNING id
    ), suppr_alerts AS (
      UPDATE vigila_alert_notifications n
      SET status = 'suppressed',
          reason = 'unsubscribed',
          updated_at = now()
      WHERE n.subscription_id IN (SELECT id FROM upd_sub)
        AND n.status IN ('pending', 'failed')
      RETURNING n.id
    )
    SELECT u.id, u.origin_code, sub.email_normalized, s.med_name, s.presentation_name, s.cn, s.lab_name, u.unsubscribed_at
    FROM upd_sub u
    JOIN vigila_subscriptions s ON s.id = u.id
    JOIN vigila_subscribers sub ON sub.id = s.subscriber_id
    LIMIT 1
  `);
  const t = transitioned[0];
  if (!t) return { ok: true, found: false, transitioned: false };
  return {
    ok: true,
    found: true,
    transitioned: true,
    originCode: t.origin_code || "directo",
    subscription: {
      subscriptionId: t.id,
      emailNormalized: t.email_normalized,
      medName: t.med_name,
      presentationName: t.presentation_name,
      cn: t.cn,
      labName: t.lab_name,
      unsubscribedAt: t.unsubscribed_at,
    },
  };
}

export async function unsubscribeAllManageByToken(token: string, now = new Date()): Promise<ManageUnsubscribeAllResult> {
  const ctx = await getManageTokenContext(token, now);
  if (!ctx) return { ok: true, found: false, transitionedCount: 0 };

  const rows = asRows<{ transitioned_count: number | string; origin_counts: unknown; max_unsubscribed_at: string | null }>(await sql`
    WITH target_subs AS (
      SELECT s.id, s.origin_code
      FROM vigila_subscriptions s
      WHERE s.subscriber_id = ${ctx.subscriberId}
        AND s.status IN ('pending_confirmation', 'active')
    ), upd_sub AS (
      UPDATE vigila_subscriptions s
      SET status = 'unsubscribed',
          unsubscribed_at = COALESCE(s.unsubscribed_at, now()),
          updated_at = now()
      WHERE s.id IN (SELECT id FROM target_subs)
      RETURNING s.id, s.origin_code, s.unsubscribed_at::text AS unsubscribed_at
    ), inv_confirm AS (
      UPDATE vigila_action_tokens t
      SET invalidated_at = COALESCE(t.invalidated_at, now()),
          expires_at = COALESCE(t.expires_at, now())
      WHERE t.subscription_id IN (SELECT id FROM upd_sub)
        AND t.purpose = 'confirm'
        AND t.used_at IS NULL
        AND t.invalidated_at IS NULL
      RETURNING t.id
    ), suppr_alerts AS (
      UPDATE vigila_alert_notifications n
      SET status = 'suppressed',
          reason = 'unsubscribed_all',
          updated_at = now()
      WHERE n.subscription_id IN (SELECT id FROM upd_sub)
        AND n.status IN ('pending', 'failed')
      RETURNING n.id
    ), inv_manage AS (
      UPDATE vigila_manage_tokens
      SET invalidated_at = COALESCE(invalidated_at, now())
      WHERE subscriber_id = ${ctx.subscriberId} AND invalidated_at IS NULL
      RETURNING id
    ), origin_counts AS (
      SELECT COALESCE(NULLIF(origin_code, ''), 'directo') AS origin_code, COUNT(*)::int AS count
      FROM upd_sub
      GROUP BY 1
    ), stats AS (
      SELECT COUNT(*)::int AS transitioned_count,
             MAX(unsubscribed_at) AS max_unsubscribed_at,
             COALESCE((SELECT json_agg(json_build_object('originCode', origin_code, 'count', count) ORDER BY origin_code) FROM origin_counts), '[]'::json) AS origin_counts
      FROM upd_sub
    )
    SELECT COALESCE(st.transitioned_count, 0) AS transitioned_count,
           st.max_unsubscribed_at::text AS max_unsubscribed_at,
           COALESCE(st.origin_counts, '[]'::json) AS origin_counts
    FROM stats st
  `);

  const transitionedCount = Number(rows[0]?.transitioned_count || 0);
  if (transitionedCount <= 0) {
    await invalidateAllManageTokensForSubscriber(ctx.subscriberId);
    return { ok: true, found: true, transitionedCount: 0, subscriberId: ctx.subscriberId };
  }
  const rawCounts = Array.isArray(rows[0]?.origin_counts) ? rows[0]?.origin_counts : [];
  const originCounts = (rawCounts as Array<{ originCode?: unknown; count?: unknown }>).
    map((x) => ({ originCode: typeof x.originCode === "string" && x.originCode ? x.originCode : "directo", count: Number(x.count || 0) })).
    filter((x) => x.count > 0);
  return {
    ok: true,
    found: true,
    transitionedCount,
    originCounts,
    subscriberId: ctx.subscriberId,
    emailNormalized: ctx.emailNormalized,
    maxUnsubscribedAt: rows[0]?.max_unsubscribed_at ?? undefined,
  };
}

export type ManageActivateResult =
  | { ok: true; status: "active"; subscriptionId: string; idempotent: boolean }
  | { ok: false; reason: "invalid_or_expired" | "email_not_confirmed" | "not_found" | "conflict" };

export async function activateSubscriptionFromManageToken(input: {
  token: string;
  cn: string;
  nregistro: string;
  medName: string;
  presentationName: string;
  labName: string | null;
  originCode?: string | null;
  baseline: { status: "problem_active" | "no_problem_known"; checkedAt: Date; syncedAt: string | null; stale: boolean; signature?: string | null; problemPayload?: VigilaProblemPayload | null };
  now?: Date;
}): Promise<ManageActivateResult> {
  const now = input.now ?? new Date();
  const ctx = await getManageTokenContext(input.token, now);
  if (!ctx) return { ok: false, reason: "invalid_or_expired" };
  if (!ctx.emailConfirmedAt) return { ok: false, reason: "email_not_confirmed" };

  const originCode = normalizeMetricOrigin(input.originCode ?? "directo");
  const signature = input.baseline.signature ?? null;
  const payloadJson = input.baseline.problemPayload ? JSON.stringify(input.baseline.problemPayload) : null;

  const existingRows = asRows<{ id: string; status: DbSubscriptionStatus }>(await sql`
    SELECT id, status FROM vigila_subscriptions WHERE subscriber_id = ${ctx.subscriberId} AND cn = ${input.cn} LIMIT 1
  `);
  const existing = existingRows[0];

  if (!existing) {
    const inserted = asRows<{ id: string }>(await sql`
      INSERT INTO vigila_subscriptions (
        subscriber_id, cn, nregistro, med_name, presentation_name, lab_name,
        is_commercialized, status, consent_at, consent_text_version, consent_source,
        confirmed_at, unsubscribed_at, baseline_status, baseline_checked_at, baseline_synced_at, baseline_stale, baseline_source,
        baseline_signature, baseline_problem_payload,
        last_known_status, last_known_signature, last_known_problem_payload, last_known_checked_at,
        last_notified_state, last_notified_at, origin_code, created_at, updated_at
      ) VALUES (
        ${ctx.subscriberId}, ${input.cn}, ${input.nregistro}, ${input.medName}, ${input.presentationName}, ${input.labName},
        true, 'active', ${now}, ${VIGILA_CONSENT_VERSION}, ${VIGILA_CONSENT_SOURCE},
        ${now}, NULL, ${input.baseline.status}, ${input.baseline.checkedAt}, ${input.baseline.syncedAt}, ${input.baseline.stale}, 'cima_psuministro',
        ${signature}, ${payloadJson}::jsonb,
        ${input.baseline.status}, ${signature}, ${payloadJson}::jsonb, ${input.baseline.checkedAt},
        NULL, NULL, ${originCode}, ${now}, ${now}
      )
      ON CONFLICT (subscriber_id, cn) DO NOTHING
      RETURNING id
    `);
    if (inserted[0]?.id) return { ok: true, status: "active", subscriptionId: inserted[0].id, idempotent: false };
    // Race: fallthrough to update
  }

  const row = existing ?? (await asRows<{ id: string; status: DbSubscriptionStatus }>(await sql`SELECT id, status FROM vigila_subscriptions WHERE subscriber_id = ${ctx.subscriberId} AND cn = ${input.cn} LIMIT 1`))[0];
  if (!row) return { ok: false, reason: "conflict" };
  if (row.status === "active") {
    await sql`
      UPDATE vigila_subscriptions
      SET nregistro = ${input.nregistro}, med_name = ${input.medName}, presentation_name = ${input.presentationName}, lab_name = ${input.labName}, updated_at = now()
      WHERE id = ${row.id}
    `;
    return { ok: true, status: "active", subscriptionId: row.id, idempotent: true };
  }

  const activated = asRows<{ id: string }>(await sql`
    WITH upd AS (
      UPDATE vigila_subscriptions
      SET status = 'active',
          nregistro = ${input.nregistro},
          med_name = ${input.medName},
          presentation_name = ${input.presentationName},
          lab_name = ${input.labName},
          is_commercialized = true,
          consent_at = ${now},
          consent_text_version = ${VIGILA_CONSENT_VERSION},
          consent_source = ${VIGILA_CONSENT_SOURCE},
          confirmed_at = COALESCE(confirmed_at, ${now}),
          unsubscribed_at = NULL,
          baseline_status = ${input.baseline.status},
          baseline_checked_at = ${input.baseline.checkedAt},
          baseline_synced_at = ${input.baseline.syncedAt},
          baseline_stale = ${input.baseline.stale},
          baseline_source = 'cima_psuministro',
          baseline_signature = ${signature},
          baseline_problem_payload = ${payloadJson}::jsonb,
          last_known_status = ${input.baseline.status},
          last_known_signature = ${signature},
          last_known_problem_payload = ${payloadJson}::jsonb,
          last_known_checked_at = ${input.baseline.checkedAt},
          origin_code = ${originCode},
          updated_at = ${now}
      WHERE id = ${row.id} AND status IN ('pending_confirmation', 'unsubscribed')
      RETURNING id
    ), inv_confirm AS (
      UPDATE vigila_action_tokens
      SET invalidated_at = COALESCE(invalidated_at, now()),
          expires_at = COALESCE(expires_at, now())
      WHERE subscription_id IN (SELECT id FROM upd)
        AND purpose = 'confirm'
        AND used_at IS NULL
        AND invalidated_at IS NULL
      RETURNING id
    )
    SELECT id FROM upd
  `);
  if (activated[0]?.id) return { ok: true, status: "active", subscriptionId: activated[0].id, idempotent: false };

  const finalRows = asRows<{ id: string; status: DbSubscriptionStatus }>(await sql`SELECT id, status FROM vigila_subscriptions WHERE id = ${row.id} LIMIT 1`);
  if (finalRows[0]?.status === "active") return { ok: true, status: "active", subscriptionId: finalRows[0].id, idempotent: true };
  return { ok: false, reason: "conflict" };
}

export async function unsubscribeByToken(token: string): Promise<UnsubscribeResult> {
  const tokenHash = hashActionToken(token);

  const found = asRows<{ subscription_id: string; invalidated_at: string | null }>(await sql`
    SELECT t.subscription_id, t.invalidated_at::text as invalidated_at
    FROM vigila_action_tokens t
    JOIN vigila_subscriptions s ON s.id = t.subscription_id
    WHERE t.token_hash = ${tokenHash} AND t.purpose = 'unsubscribe'
    LIMIT 1
  `);
  const row = found[0];
  if (!row || row.invalidated_at) return { ok: true, found: false, transitioned: false };

  const transitioned = asRows<{
    subscription_id: string;
    email_normalized: string;
    med_name: string;
    presentation_name: string;
    cn: string;
    lab_name: string | null;
    unsubscribed_at: string;
    origin_code: string | null;
  }>(await sql`
    WITH target AS (
      SELECT s.id
      FROM vigila_subscriptions s
      JOIN vigila_action_tokens t ON t.subscription_id = s.id
      WHERE t.token_hash = ${tokenHash}
        AND t.purpose = 'unsubscribe'
        AND t.invalidated_at IS NULL
    ), upd_sub AS (
      UPDATE vigila_subscriptions
      SET status = 'unsubscribed',
          unsubscribed_at = COALESCE(unsubscribed_at, now()),
          updated_at = now()
      WHERE id IN (SELECT id FROM target)
        AND status IN ('pending_confirmation', 'active')
      RETURNING id, unsubscribed_at::text AS unsubscribed_at, origin_code
    ), inv_confirm AS (
      UPDATE vigila_action_tokens
      SET invalidated_at = COALESCE(invalidated_at, now()),
          expires_at = COALESCE(expires_at, now())
      WHERE subscription_id IN (SELECT id FROM upd_sub)
        AND purpose = 'confirm'
        AND used_at IS NULL
        AND invalidated_at IS NULL
      RETURNING id
    )
    SELECT s.id as subscription_id, sub.email_normalized, s.med_name, s.presentation_name, s.cn, s.lab_name, u.unsubscribed_at, u.origin_code
    FROM upd_sub u
    JOIN vigila_subscriptions s ON s.id = u.id
    JOIN vigila_subscribers sub ON sub.id = s.subscriber_id
    LIMIT 1
  `);

  const t = transitioned[0];
  if (!t) return { ok: true, found: true, transitioned: false };
  return {
    ok: true,
    found: true,
    transitioned: true,
    originCode: t.origin_code || "directo",
    subscription: {
      subscriptionId: t.subscription_id,
      emailNormalized: t.email_normalized,
      medName: t.med_name,
      presentationName: t.presentation_name,
      cn: t.cn,
      labName: t.lab_name,
      unsubscribedAt: t.unsubscribed_at,
    },
  };
}
