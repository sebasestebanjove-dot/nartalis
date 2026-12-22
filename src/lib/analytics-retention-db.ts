import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabase } from "@/lib/supabase";
import {
  ANALYTICS_RETENTION_DATE_COLUMN,
  ANALYTICS_RETENTION_TABLE,
  getAnalyticsRetentionCutoff,
  getAnalyticsRetentionExecuteOrder,
  type AnalyticsRetentionCategory,
  type AnalyticsRetentionCategoryResult,
  type AnalyticsRetentionRequest,
  type AnalyticsRetentionRunResult,
} from "./analytics-retention";

const LOCK_ID_1 = 928411;
const LOCK_ID_2 = 260422;

export class AnalyticsRetentionLockBusyError extends Error {
  constructor() {
    super("already_running");
    this.name = "AnalyticsRetentionLockBusyError";
  }
}

type DbOptions = {
  db?: SupabaseClient;
  now?: Date;
  sleep?: (ms: number) => Promise<void>;
};

type SqlResult = { data: unknown; error: { message: string } | null };

async function runSql(db: SupabaseClient, query: string): Promise<unknown> {
  const { data, error } = (await (db as unknown as {
    rpc: (name: string, args: Record<string, unknown>) => Promise<SqlResult>;
  }).rpc("exec_sql", { query })) as SqlResult;
  if (error) throw new Error(error.message);
  return data;
}

function rowsOf(data: unknown): Record<string, unknown>[] {
  if (Array.isArray(data)) return data as Record<string, unknown>[];
  if (data && typeof data === "object" && Array.isArray((data as { rows?: unknown[] }).rows)) {
    return (data as { rows: Record<string, unknown>[] }).rows;
  }
  return [];
}

function firstNumber(data: unknown, keys: string[]): number {
  const row = rowsOf(data)[0];
  if (!row) return 0;
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) {
      return Number(value);
    }
  }
  return 0;
}

function quoteLiteral(value: string): string {
  return "'" + value.replace(/'/g, "''") + "'";
}

function validateCategoryConfig(category: AnalyticsRetentionCategory): { table: string; dateColumn: string } {
  const table = ANALYTICS_RETENTION_TABLE[category];
  const dateColumn = ANALYTICS_RETENTION_DATE_COLUMN[category];
  if (!/^[a-z_]+$/.test(table) || !/^[a-z_]+$/.test(dateColumn)) {
    throw new Error("invalid_retention_category_config");
  }
  return { table, dateColumn };
}

async function countEligible(
  db: SupabaseClient,
  category: AnalyticsRetentionCategory,
  cutoffIso: string,
): Promise<number> {
  const { table, dateColumn } = validateCategoryConfig(category);
  const data = await runSql(
    db,
    `SELECT COUNT(*)::int AS eligible FROM ${table} WHERE ${dateColumn} < ${quoteLiteral(cutoffIso)};`,
  );
  return firstNumber(data, ["eligible", "count"]);
}

async function deleteBatch(
  db: SupabaseClient,
  category: AnalyticsRetentionCategory,
  cutoffIso: string,
  batchSize: number,
): Promise<{ affected: number; locked: boolean }> {
  const { table, dateColumn } = validateCategoryConfig(category);
  const sql = `
WITH lock AS (
  SELECT pg_try_advisory_xact_lock(${LOCK_ID_1}, ${LOCK_ID_2}) AS acquired
), doomed AS (
  SELECT ctid
  FROM ${table}
  WHERE ${dateColumn} < ${quoteLiteral(cutoffIso)}
  ORDER BY ${dateColumn} ASC
  LIMIT ${batchSize}
), deleted AS (
  DELETE FROM ${table}
  WHERE ctid IN (SELECT ctid FROM doomed)
    AND EXISTS (SELECT 1 FROM lock WHERE acquired)
  RETURNING 1
)
SELECT
  COALESCE((SELECT acquired FROM lock), false) AS acquired,
  COALESCE((SELECT COUNT(*)::int FROM deleted), 0) AS affected;`;
  const data = await runSql(db, sql);
  const row = rowsOf(data)[0] ?? {};
  const acquired = row.acquired === true || row.acquired === "t" || row.acquired === 1 || row.acquired === "1";
  const affected = firstNumber(data, ["affected", "count"]);
  return { locked: acquired, affected };
}

async function dryRunCategory(
  db: SupabaseClient,
  category: AnalyticsRetentionCategory,
  now: Date,
): Promise<AnalyticsRetentionCategoryResult> {
  const cutoffIso = getAnalyticsRetentionCutoff(category, now).toISOString();
  const eligible = await countEligible(db, category, cutoffIso);
  return { eligible, affected: 0, batches: 0 };
}

async function executeCategory(
  db: SupabaseClient,
  category: AnalyticsRetentionCategory,
  now: Date,
  batchSize: number,
  maxBatches: number,
  sleep: (ms: number) => Promise<void>,
): Promise<AnalyticsRetentionCategoryResult> {
  const cutoffIso = getAnalyticsRetentionCutoff(category, now).toISOString();
  const eligible = await countEligible(db, category, cutoffIso);
  let affected = 0;
  let batches = 0;

  for (let i = 0; i < maxBatches; i += 1) {
    const res = await deleteBatch(db, category, cutoffIso, batchSize);
    if (!res.locked) throw new AnalyticsRetentionLockBusyError();
    if (res.affected <= 0) break;
    affected += res.affected;
    batches += 1;
    if (res.affected < batchSize) break;
    if (i < maxBatches - 1) await sleep(0);
  }

  return { eligible, affected, batches };
}

function emptyTotals() {
  return { eligible: 0, affected: 0, batches: 0 };
}

function addTotals(
  totals: { eligible: number; affected: number; batches: number },
  result: AnalyticsRetentionCategoryResult,
) {
  totals.eligible += result.eligible;
  totals.affected += result.affected;
  totals.batches += result.batches;
}

export async function runAnalyticsRetention(
  request: AnalyticsRetentionRequest,
  options: DbOptions = {},
): Promise<AnalyticsRetentionRunResult> {
  const db = options.db ?? getSupabase();
  const now = options.now ?? new Date();
  const sleep = options.sleep ?? (async () => {});
  const started = Date.now();
  const categories = getAnalyticsRetentionExecuteOrder(request.categories);
  const results: Partial<Record<AnalyticsRetentionCategory, AnalyticsRetentionCategoryResult>> = {};
  const totals = emptyTotals();

  try {
    for (const category of categories) {
      const result =
        request.mode === "execute"
          ? await executeCategory(db, category, now, request.batchSize, request.maxBatches, sleep)
          : await dryRunCategory(db, category, now);
      results[category] = result;
      addTotals(totals, result);
    }
  } catch (error) {
    if (error instanceof AnalyticsRetentionLockBusyError) {
      return {
        ok: false,
        mode: request.mode,
        dryRun: request.mode === "dry_run",
        batchSize: request.batchSize,
        maxBatches: request.maxBatches,
        durationMs: Date.now() - started,
        results,
        totals,
        error: "already_running",
      };
    }
    return {
      ok: false,
      mode: request.mode,
      dryRun: request.mode === "dry_run",
      batchSize: request.batchSize,
      maxBatches: request.maxBatches,
      durationMs: Date.now() - started,
      results,
      totals,
      error: "partial_failure",
    };
  }

  return {
    ok: true,
    mode: request.mode,
    dryRun: request.mode === "dry_run",
    batchSize: request.batchSize,
    maxBatches: request.maxBatches,
    durationMs: Date.now() - started,
    results,
    totals,
  };
}
