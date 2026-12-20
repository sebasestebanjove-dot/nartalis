import { sql } from "./db";
import {
  getRetentionCutoffs,
  type VigilaRetentionCategory,
  type VigilaRetentionCategoryResult,
  type VigilaRetentionMode,
} from "./vigila-retention";

type QueryResult<T> = T[] | { rows: T[] };

export type RetentionDb = {
  query: <T = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<QueryResult<T>>;
};

export type RetentionRunInput = {
  mode: VigilaRetentionMode;
  categories: VigilaRetentionCategory[];
  batchSize: number;
  maxBatches: number;
  protectedCns: string[];
  now?: Date;
  db?: RetentionDb;
};

export type RetentionRunResult = {
  ok: true;
  results: VigilaRetentionCategoryResult[];
  totals: { eligible: number; affected: number; protectedSkipped: number };
};

export type RetentionRunError = {
  ok: false;
  error: "already_running" | "internal_error";
  results: VigilaRetentionCategoryResult[];
  totals: { eligible: number; affected: number; protectedSkipped: number };
};

type PlanCtx = { cutoff: Date; now: Date; protectedCns: string[]; batchSize: number };

type CategoryPlan = {
  countEligibleSql: string;
  countProtectedSql: string | null;
  executeSql: string;
  params: (ctx: PlanCtx) => unknown[];
  protectedParams: ((ctx: PlanCtx) => unknown[]) | null;
  executeParams: (ctx: PlanCtx) => unknown[];
};

function rowsOf<T>(value: QueryResult<T>): T[] {
  if (Array.isArray(value)) return value as T[];
  if (value && typeof value === "object" && Array.isArray((value as { rows?: unknown }).rows)) {
    return (value as { rows: T[] }).rows;
  }
  return [];
}

function asDb(db?: RetentionDb): RetentionDb {
  if (db) return db;
  return {
    async query<T = Record<string, unknown>>(text: string, params: unknown[] = []) {
      return (await sql.query(text, params)) as unknown as QueryResult<T>;
    },
  };
}

function n(v: unknown): number {
  const num = typeof v === "number" ? v : Number(v);
  return Number.isFinite(num) ? num : 0;
}

const NO_PROTECTED = null;

const PLANS: Record<VigilaRetentionCategory, CategoryPlan> = {
  notifications: {
    countEligibleSql: `
      SELECT COUNT(*)::int AS count
      FROM vigila_alert_notifications n
      JOIN vigila_subscriptions s ON s.id = n.subscription_id
      WHERE n.created_at < $1
        AND n.status <> 'sending'
        AND NOT (COALESCE(array_length($2::text[], 1), 0) > 0 AND s.cn = ANY($2::text[]))`,
    countProtectedSql: `
      SELECT COUNT(*)::int AS count
      FROM vigila_alert_notifications n
      JOIN vigila_subscriptions s ON s.id = n.subscription_id
      WHERE n.created_at < $1
        AND n.status <> 'sending'
        AND COALESCE(array_length($2::text[], 1), 0) > 0 AND s.cn = ANY($2::text[])`,
    executeSql: `
      WITH lock AS (
        SELECT pg_try_advisory_xact_lock(hashtext('vigila_retention_purge')) AS locked
      ), candidates AS (
        SELECT n.id
        FROM vigila_alert_notifications n
        JOIN vigila_subscriptions s ON s.id = n.subscription_id
        WHERE (SELECT locked FROM lock)
          AND n.created_at < $1
          AND n.status <> 'sending'
          AND NOT (COALESCE(array_length($2::text[], 1), 0) > 0 AND s.cn = ANY($2::text[]))
        ORDER BY n.created_at ASC
        LIMIT $3
      ), deleted AS (
        DELETE FROM vigila_alert_notifications n
        USING candidates c
        WHERE n.id = c.id
          AND n.created_at < $1
          AND n.status <> 'sending'
        RETURNING n.id
      )
      SELECT (SELECT locked FROM lock) AS locked, COUNT(*)::int AS count FROM deleted`,
    params: (ctx) => [ctx.cutoff.toISOString(), ctx.protectedCns],
    protectedParams: (ctx) => [ctx.cutoff.toISOString(), ctx.protectedCns],
    executeParams: (ctx) => [ctx.cutoff.toISOString(), ctx.protectedCns, ctx.batchSize],
  },
  supply_events: {
    countEligibleSql: `
      SELECT COUNT(*)::int AS count
      FROM vigila_supply_events e
      WHERE e.detected_at < $1
        AND NOT EXISTS (SELECT 1 FROM vigila_alert_notifications n WHERE n.event_id = e.id)`,
    countProtectedSql: NO_PROTECTED,
    executeSql: `
      WITH lock AS (
        SELECT pg_try_advisory_xact_lock(hashtext('vigila_retention_purge')) AS locked
      ), candidates AS (
        SELECT e.id
        FROM vigila_supply_events e
        WHERE (SELECT locked FROM lock)
          AND e.detected_at < $1
          AND NOT EXISTS (SELECT 1 FROM vigila_alert_notifications n WHERE n.event_id = e.id)
        ORDER BY e.detected_at ASC
        LIMIT $2
      ), deleted AS (
        DELETE FROM vigila_supply_events e
        USING candidates c
        WHERE e.id = c.id
          AND e.detected_at < $1
          AND NOT EXISTS (SELECT 1 FROM vigila_alert_notifications n WHERE n.event_id = e.id)
        RETURNING e.id
      )
      SELECT (SELECT locked FROM lock) AS locked, COUNT(*)::int AS count FROM deleted`,
    params: (ctx) => [ctx.cutoff.toISOString()],
    protectedParams: null,
    executeParams: (ctx) => [ctx.cutoff.toISOString(), ctx.batchSize],
  },
  scan_runs: {
    countEligibleSql: `
      SELECT COUNT(*)::int AS count
      FROM vigila_scan_runs r
      WHERE r.status IN ('completed','failed','skipped')
        AND COALESCE(r.finished_at, r.started_at, r.created_at) < $1
        AND NOT EXISTS (SELECT 1 FROM vigila_alert_notifications n WHERE n.run_id = r.id)
        AND NOT EXISTS (SELECT 1 FROM vigila_supply_events e WHERE e.run_id = r.id)`,
    countProtectedSql: NO_PROTECTED,
    executeSql: `
      WITH lock AS (
        SELECT pg_try_advisory_xact_lock(hashtext('vigila_retention_purge')) AS locked
      ), candidates AS (
        SELECT r.id
        FROM vigila_scan_runs r
        WHERE (SELECT locked FROM lock)
          AND r.status IN ('completed','failed','skipped')
          AND COALESCE(r.finished_at, r.started_at, r.created_at) < $1
          AND NOT EXISTS (SELECT 1 FROM vigila_alert_notifications n WHERE n.run_id = r.id)
          AND NOT EXISTS (SELECT 1 FROM vigila_supply_events e WHERE e.run_id = r.id)
        ORDER BY COALESCE(r.finished_at, r.started_at, r.created_at) ASC
        LIMIT $2
      ), deleted AS (
        DELETE FROM vigila_scan_runs r
        USING candidates c
        WHERE r.id = c.id
          AND r.status IN ('completed','failed','skipped')
          AND COALESCE(r.finished_at, r.started_at, r.created_at) < $1
          AND NOT EXISTS (SELECT 1 FROM vigila_alert_notifications n WHERE n.run_id = r.id)
          AND NOT EXISTS (SELECT 1 FROM vigila_supply_events e WHERE e.run_id = r.id)
        RETURNING r.id
      )
      SELECT (SELECT locked FROM lock) AS locked, COUNT(*)::int AS count FROM deleted`,
    params: (ctx) => [ctx.cutoff.toISOString()],
    protectedParams: null,
    executeParams: (ctx) => [ctx.cutoff.toISOString(), ctx.batchSize],
  },
  confirm_tokens: {
    countEligibleSql: `
      SELECT COUNT(*)::int AS count
      FROM vigila_action_tokens t
      JOIN vigila_subscriptions s ON s.id = t.subscription_id
      WHERE t.purpose = 'confirm'
        AND (t.used_at IS NOT NULL OR t.invalidated_at IS NOT NULL OR t.expires_at <= $2)
        AND COALESCE(t.used_at, t.invalidated_at, t.expires_at) < $1
        AND NOT (COALESCE(array_length($3::text[], 1), 0) > 0 AND s.cn = ANY($3::text[]))`,
    countProtectedSql: `
      SELECT COUNT(*)::int AS count
      FROM vigila_action_tokens t
      JOIN vigila_subscriptions s ON s.id = t.subscription_id
      WHERE t.purpose = 'confirm'
        AND (t.used_at IS NOT NULL OR t.invalidated_at IS NOT NULL OR t.expires_at <= $2)
        AND COALESCE(t.used_at, t.invalidated_at, t.expires_at) < $1
        AND COALESCE(array_length($3::text[], 1), 0) > 0 AND s.cn = ANY($3::text[])`,
    executeSql: `
      WITH lock AS (
        SELECT pg_try_advisory_xact_lock(hashtext('vigila_retention_purge')) AS locked
      ), candidates AS (
        SELECT t.id
        FROM vigila_action_tokens t
        JOIN vigila_subscriptions s ON s.id = t.subscription_id
        WHERE (SELECT locked FROM lock)
          AND t.purpose = 'confirm'
          AND (t.used_at IS NOT NULL OR t.invalidated_at IS NOT NULL OR t.expires_at <= $2)
          AND COALESCE(t.used_at, t.invalidated_at, t.expires_at) < $1
          AND NOT (COALESCE(array_length($3::text[], 1), 0) > 0 AND s.cn = ANY($3::text[]))
        ORDER BY COALESCE(t.used_at, t.invalidated_at, t.expires_at) ASC
        LIMIT $4
      ), deleted AS (
        DELETE FROM vigila_action_tokens t
        USING candidates c
        WHERE t.id = c.id
          AND t.purpose = 'confirm'
          AND (t.used_at IS NOT NULL OR t.invalidated_at IS NOT NULL OR t.expires_at <= $2)
          AND COALESCE(t.used_at, t.invalidated_at, t.expires_at) < $1
        RETURNING t.id
      )
      SELECT (SELECT locked FROM lock) AS locked, COUNT(*)::int AS count FROM deleted`,
    params: (ctx) => [ctx.cutoff.toISOString(), ctx.now.toISOString(), ctx.protectedCns],
    protectedParams: (ctx) => [ctx.cutoff.toISOString(), ctx.now.toISOString(), ctx.protectedCns],
    executeParams: (ctx) => [ctx.cutoff.toISOString(), ctx.now.toISOString(), ctx.protectedCns, ctx.batchSize],
  },
  unsubscribe_tokens: {
    countEligibleSql: `
      SELECT COUNT(*)::int AS count
      FROM vigila_action_tokens t
      JOIN vigila_subscriptions s ON s.id = t.subscription_id
      WHERE t.purpose = 'unsubscribe'
        AND t.invalidated_at IS NOT NULL
        AND t.invalidated_at < $1
        AND NOT (COALESCE(array_length($2::text[], 1), 0) > 0 AND s.cn = ANY($2::text[]))`,
    countProtectedSql: `
      SELECT COUNT(*)::int AS count
      FROM vigila_action_tokens t
      JOIN vigila_subscriptions s ON s.id = t.subscription_id
      WHERE t.purpose = 'unsubscribe'
        AND t.invalidated_at IS NOT NULL
        AND t.invalidated_at < $1
        AND COALESCE(array_length($2::text[], 1), 0) > 0 AND s.cn = ANY($2::text[])`,
    executeSql: `
      WITH lock AS (
        SELECT pg_try_advisory_xact_lock(hashtext('vigila_retention_purge')) AS locked
      ), candidates AS (
        SELECT t.id
        FROM vigila_action_tokens t
        JOIN vigila_subscriptions s ON s.id = t.subscription_id
        WHERE (SELECT locked FROM lock)
          AND t.purpose = 'unsubscribe'
          AND t.invalidated_at IS NOT NULL
          AND t.invalidated_at < $1
          AND NOT (COALESCE(array_length($2::text[], 1), 0) > 0 AND s.cn = ANY($2::text[]))
        ORDER BY t.invalidated_at ASC
        LIMIT $3
      ), deleted AS (
        DELETE FROM vigila_action_tokens t
        USING candidates c
        WHERE t.id = c.id
          AND t.purpose = 'unsubscribe'
          AND t.invalidated_at IS NOT NULL
          AND t.invalidated_at < $1
        RETURNING t.id
      )
      SELECT (SELECT locked FROM lock) AS locked, COUNT(*)::int AS count FROM deleted`,
    params: (ctx) => [ctx.cutoff.toISOString(), ctx.protectedCns],
    protectedParams: (ctx) => [ctx.cutoff.toISOString(), ctx.protectedCns],
    executeParams: (ctx) => [ctx.cutoff.toISOString(), ctx.protectedCns, ctx.batchSize],
  },
  pending_subscriptions: {
    countEligibleSql: `
      SELECT COUNT(*)::int AS count
      FROM vigila_subscriptions s
      WHERE s.status = 'pending_confirmation'
        AND s.confirmed_at IS NULL
        AND s.unsubscribed_at IS NULL
        AND s.consent_at < $1
        AND NOT EXISTS (
          SELECT 1 FROM vigila_action_tokens t
          WHERE t.subscription_id = s.id
            AND t.purpose = 'confirm'
            AND t.used_at IS NULL
            AND t.invalidated_at IS NULL
            AND t.expires_at > $2
        )
        AND NOT (COALESCE(array_length($3::text[], 1), 0) > 0 AND s.cn = ANY($3::text[]))`,
    countProtectedSql: `
      SELECT COUNT(*)::int AS count
      FROM vigila_subscriptions s
      WHERE s.status = 'pending_confirmation'
        AND s.confirmed_at IS NULL
        AND s.unsubscribed_at IS NULL
        AND s.consent_at < $1
        AND NOT EXISTS (
          SELECT 1 FROM vigila_action_tokens t
          WHERE t.subscription_id = s.id
            AND t.purpose = 'confirm'
            AND t.used_at IS NULL
            AND t.invalidated_at IS NULL
            AND t.expires_at > $2
        )
        AND COALESCE(array_length($3::text[], 1), 0) > 0 AND s.cn = ANY($3::text[])`,
    executeSql: `
      WITH lock AS (
        SELECT pg_try_advisory_xact_lock(hashtext('vigila_retention_purge')) AS locked
      ), candidates AS (
        SELECT s.id
        FROM vigila_subscriptions s
        WHERE (SELECT locked FROM lock)
          AND s.status = 'pending_confirmation'
          AND s.confirmed_at IS NULL
          AND s.unsubscribed_at IS NULL
          AND s.consent_at < $1
          AND NOT EXISTS (
            SELECT 1 FROM vigila_action_tokens t
            WHERE t.subscription_id = s.id
              AND t.purpose = 'confirm'
              AND t.used_at IS NULL
              AND t.invalidated_at IS NULL
              AND t.expires_at > $2
          )
          AND NOT (COALESCE(array_length($3::text[], 1), 0) > 0 AND s.cn = ANY($3::text[]))
        ORDER BY s.consent_at ASC
        LIMIT $4
      ), deleted AS (
        DELETE FROM vigila_subscriptions s
        USING candidates c
        WHERE s.id = c.id
          AND s.status = 'pending_confirmation'
          AND s.confirmed_at IS NULL
          AND s.unsubscribed_at IS NULL
          AND s.consent_at < $1
          AND NOT EXISTS (
            SELECT 1 FROM vigila_action_tokens t
            WHERE t.subscription_id = s.id
              AND t.purpose = 'confirm'
              AND t.used_at IS NULL
              AND t.invalidated_at IS NULL
              AND t.expires_at > $2
          )
        RETURNING s.id
      )
      SELECT (SELECT locked FROM lock) AS locked, COUNT(*)::int AS count FROM deleted`,
    params: (ctx) => [ctx.cutoff.toISOString(), ctx.now.toISOString(), ctx.protectedCns],
    protectedParams: (ctx) => [ctx.cutoff.toISOString(), ctx.now.toISOString(), ctx.protectedCns],
    executeParams: (ctx) => [ctx.cutoff.toISOString(), ctx.now.toISOString(), ctx.protectedCns, ctx.batchSize],
  },
  unsubscribed_subscriptions: {
    countEligibleSql: `
      SELECT COUNT(*)::int AS count
      FROM vigila_subscriptions s
      WHERE s.status = 'unsubscribed'
        AND s.unsubscribed_at IS NOT NULL
        AND s.unsubscribed_at < $1
        AND NOT (COALESCE(array_length($2::text[], 1), 0) > 0 AND s.cn = ANY($2::text[]))`,
    countProtectedSql: `
      SELECT COUNT(*)::int AS count
      FROM vigila_subscriptions s
      WHERE s.status = 'unsubscribed'
        AND s.unsubscribed_at IS NOT NULL
        AND s.unsubscribed_at < $1
        AND COALESCE(array_length($2::text[], 1), 0) > 0 AND s.cn = ANY($2::text[])`,
    executeSql: `
      WITH lock AS (
        SELECT pg_try_advisory_xact_lock(hashtext('vigila_retention_purge')) AS locked
      ), candidates AS (
        SELECT s.id
        FROM vigila_subscriptions s
        WHERE (SELECT locked FROM lock)
          AND s.status = 'unsubscribed'
          AND s.unsubscribed_at IS NOT NULL
          AND s.unsubscribed_at < $1
          AND NOT (COALESCE(array_length($2::text[], 1), 0) > 0 AND s.cn = ANY($2::text[]))
        ORDER BY s.unsubscribed_at ASC
        LIMIT $3
      ), deleted AS (
        DELETE FROM vigila_subscriptions s
        USING candidates c
        WHERE s.id = c.id
          AND s.status = 'unsubscribed'
          AND s.unsubscribed_at IS NOT NULL
          AND s.unsubscribed_at < $1
        RETURNING s.id
      )
      SELECT (SELECT locked FROM lock) AS locked, COUNT(*)::int AS count FROM deleted`,
    params: (ctx) => [ctx.cutoff.toISOString(), ctx.protectedCns],
    protectedParams: (ctx) => [ctx.cutoff.toISOString(), ctx.protectedCns],
    executeParams: (ctx) => [ctx.cutoff.toISOString(), ctx.protectedCns, ctx.batchSize],
  },
  orphan_subscribers: {
    countEligibleSql: `
      SELECT COUNT(*)::int AS count
      FROM vigila_subscribers sub
      WHERE sub.last_seen_at < $1
        AND NOT EXISTS (SELECT 1 FROM vigila_subscriptions s WHERE s.subscriber_id = sub.id)`,
    countProtectedSql: NO_PROTECTED,
    executeSql: `
      WITH lock AS (
        SELECT pg_try_advisory_xact_lock(hashtext('vigila_retention_purge')) AS locked
      ), candidates AS (
        SELECT sub.id
        FROM vigila_subscribers sub
        WHERE (SELECT locked FROM lock)
          AND sub.last_seen_at < $1
          AND NOT EXISTS (SELECT 1 FROM vigila_subscriptions s WHERE s.subscriber_id = sub.id)
        ORDER BY sub.last_seen_at ASC
        LIMIT $2
      ), deleted AS (
        DELETE FROM vigila_subscribers sub
        USING candidates c
        WHERE sub.id = c.id
          AND sub.last_seen_at < $1
          AND NOT EXISTS (SELECT 1 FROM vigila_subscriptions s WHERE s.subscriber_id = sub.id)
        RETURNING sub.id
      )
      SELECT (SELECT locked FROM lock) AS locked, COUNT(*)::int AS count FROM deleted`,
    params: (ctx) => [ctx.cutoff.toISOString()],
    protectedParams: null,
    executeParams: (ctx) => [ctx.cutoff.toISOString(), ctx.batchSize],
  },
};

async function countOne(db: RetentionDb, text: string, params: unknown[]): Promise<number> {
  const res = await db.query<{ count: number | string }>(text, params);
  return n(rowsOf(res)[0]?.count);
}

export async function runVigilaRetention(input: RetentionRunInput): Promise<RetentionRunResult | RetentionRunError> {
  const db = asDb(input.db);
  const now = input.now ?? new Date();
  const cutoffs = getRetentionCutoffs(now);
  const results: VigilaRetentionCategoryResult[] = [];
  const totals = { eligible: 0, affected: 0, protectedSkipped: 0 };

  for (const category of input.categories) {
    const plan = PLANS[category];
    const ctx: PlanCtx = { cutoff: cutoffs[category], now, protectedCns: input.protectedCns, batchSize: input.batchSize };

    try {
      if (input.mode === "dry_run") {
        const eligibleCount = await countOne(db, plan.countEligibleSql, plan.params(ctx));
        const protectedSkipped = plan.countProtectedSql && plan.protectedParams ? await countOne(db, plan.countProtectedSql, plan.protectedParams(ctx)) : 0;
        const row: VigilaRetentionCategoryResult = {
          category,
          eligibleCount,
          affectedCount: 0,
          protectedSkipped,
          batchesRun: 0,
          hasMore: eligibleCount > input.batchSize * input.maxBatches,
        };
        results.push(row);
        totals.eligible += row.eligibleCount;
        totals.protectedSkipped += row.protectedSkipped;
        continue;
      }

      const eligibleCount = await countOne(db, plan.countEligibleSql, plan.params(ctx));
      const protectedSkipped = plan.countProtectedSql && plan.protectedParams ? await countOne(db, plan.countProtectedSql, plan.protectedParams(ctx)) : 0;
      let affectedCount = 0;
      let batchesRun = 0;

      for (let i = 0; i < input.maxBatches; i++) {
        const del = await db.query<{ locked: boolean; count: number | string }>(plan.executeSql, plan.executeParams(ctx));
        const row = rowsOf(del)[0];
        const locked = Boolean(row?.locked);
        const deleted = n(row?.count);
        if (!locked) {
          results.push({ category, eligibleCount, affectedCount, protectedSkipped, batchesRun, hasMore: true });
          totals.eligible += eligibleCount;
          totals.affected += affectedCount;
          totals.protectedSkipped += protectedSkipped;
          return { ok: false, error: "already_running", results, totals };
        }
        batchesRun += 1;
        affectedCount += deleted;
        if (deleted < input.batchSize) break;
      }

      const remaining = await countOne(db, plan.countEligibleSql, plan.params(ctx));
      const row: VigilaRetentionCategoryResult = {
        category,
        eligibleCount,
        affectedCount,
        protectedSkipped,
        batchesRun,
        hasMore: remaining > 0,
      };
      results.push(row);
      totals.eligible += row.eligibleCount;
      totals.affected += row.affectedCount;
      totals.protectedSkipped += row.protectedSkipped;
    } catch {
      if (input.mode === "execute") {
        // No safe way to know partial deleted count for this category if the failing statement was the delete itself.
      }
      return { ok: false, error: "internal_error", results, totals };
    }
  }

  return { ok: true, results, totals };
}
