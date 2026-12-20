import { normalizeCnValue } from "./vigila-cn";

export const VIGILA_RETENTION_CATEGORIES = [
  "notifications",
  "supply_events",
  "scan_runs",
  "confirm_tokens",
  "unsubscribe_tokens",
  "pending_subscriptions",
  "unsubscribed_subscriptions",
  "orphan_subscribers",
] as const;

export type VigilaRetentionCategory = (typeof VIGILA_RETENTION_CATEGORIES)[number];
export type VigilaRetentionMode = "dry_run" | "execute";

export const VIGILA_RETENTION_DAYS = {
  pending_subscriptions: 30,
  unsubscribed_subscriptions: 90,
  confirm_tokens: 90,
  unsubscribe_tokens: 90,
  orphan_subscribers: 30,
} as const;

export const VIGILA_RETENTION_MONTHS = {
  notifications: 12,
  supply_events: 12,
  scan_runs: 12,
} as const;

export const VIGILA_RETENTION_DEFAULT_BATCH_SIZE = 100;
export const VIGILA_RETENTION_MAX_BATCH_SIZE = 500;
export const VIGILA_RETENTION_MAX_BATCHES_EXECUTE = 5;
export const VIGILA_RETENTION_MAX_BATCHES_DRY_RUN = 1;
export const VIGILA_RETENTION_MAX_BODY_BYTES = 16 * 1024;

export type VigilaRetentionRequest = {
  mode: VigilaRetentionMode;
  categories: VigilaRetentionCategory[];
  batchSize: number;
  maxBatches: number;
  protectedCns: string[];
};

export type VigilaRetentionValidationError = {
  ok: false;
  status: 400 | 413;
  error: "invalid_request" | "payload_too_large";
  message: string;
};

export type VigilaRetentionCategoryResult = {
  category: VigilaRetentionCategory;
  eligibleCount: number;
  affectedCount: number;
  protectedSkipped: number;
  batchesRun: number;
  hasMore: boolean;
};

const ALLOWED_KEYS = new Set(["mode", "categories", "batchSize", "maxBatches", "protectedCns"]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function invalid(message: string): VigilaRetentionValidationError {
  return { ok: false, status: 400, error: "invalid_request", message };
}

export function subtractUtcDays(now: Date, days: number): Date {
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
}

export function subtractUtcMonths(now: Date, months: number): Date {
  const d = new Date(now.getTime());
  const day = d.getUTCDate();
  const hour = d.getUTCHours();
  const minute = d.getUTCMinutes();
  const second = d.getUTCSeconds();
  const ms = d.getUTCMilliseconds();
  const targetMonthIndex = d.getUTCMonth() - months;
  const targetYear = d.getUTCFullYear() + Math.floor(targetMonthIndex / 12);
  const targetMonth = ((targetMonthIndex % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, lastDay);
  return new Date(Date.UTC(targetYear, targetMonth, clampedDay, hour, minute, second, ms));
}

export function getRetentionCutoffs(now: Date): Record<VigilaRetentionCategory, Date> {
  return {
    pending_subscriptions: subtractUtcDays(now, VIGILA_RETENTION_DAYS.pending_subscriptions),
    unsubscribed_subscriptions: subtractUtcDays(now, VIGILA_RETENTION_DAYS.unsubscribed_subscriptions),
    confirm_tokens: subtractUtcDays(now, VIGILA_RETENTION_DAYS.confirm_tokens),
    unsubscribe_tokens: subtractUtcDays(now, VIGILA_RETENTION_DAYS.unsubscribe_tokens),
    orphan_subscribers: subtractUtcDays(now, VIGILA_RETENTION_DAYS.orphan_subscribers),
    notifications: subtractUtcMonths(now, VIGILA_RETENTION_MONTHS.notifications),
    supply_events: subtractUtcMonths(now, VIGILA_RETENTION_MONTHS.supply_events),
    scan_runs: subtractUtcMonths(now, VIGILA_RETENTION_MONTHS.scan_runs),
  };
}

export function normalizeProtectedCns(values: unknown): { ok: true; cns: string[] } | VigilaRetentionValidationError {
  if (values == null) return { ok: true, cns: [] };
  if (!Array.isArray(values)) return invalid("protectedCns debe ser un array.");
  const out: string[] = [];
  const seen = new Set<string>();
  for (const v of values) {
    const cn = normalizeCnValue(v);
    if (!cn) return invalid("protectedCns contiene un CN no válido.");
    if (seen.has(cn)) continue;
    seen.add(cn);
    out.push(cn);
  }
  return { ok: true, cns: out };
}

export function isProtectedCn(cn: string | null | undefined, protectedSet: ReadonlySet<string>): boolean {
  if (!cn) return false;
  const normalized = normalizeCnValue(cn);
  return normalized ? protectedSet.has(normalized) : false;
}

export function orderRetentionCategories(input: VigilaRetentionCategory[]): VigilaRetentionCategory[] {
  const set = new Set(input);
  return VIGILA_RETENTION_CATEGORIES.filter((c) => set.has(c));
}

export function parseRetentionRequest(body: unknown): { ok: true; data: VigilaRetentionRequest } | VigilaRetentionValidationError {
  if (!isPlainObject(body)) return invalid("Body JSON inválido.");

  for (const key of Object.keys(body)) {
    if (!ALLOWED_KEYS.has(key)) return invalid(`Campo no permitido: ${key}`);
  }
  if ("olderThanDaysOverride" in body) return invalid("olderThanDaysOverride no está permitido.");
  if ("reason" in body) return invalid("reason no está permitido.");

  const modeRaw = body.mode ?? "dry_run";
  if (modeRaw !== "dry_run" && modeRaw !== "execute") return invalid("mode no válido.");
  const mode = modeRaw as VigilaRetentionMode;

  let categories: VigilaRetentionCategory[];
  if (body.categories == null) {
    categories = [...VIGILA_RETENTION_CATEGORIES];
  } else {
    if (!Array.isArray(body.categories)) return invalid("categories debe ser un array.");
    if (body.categories.length === 0) return invalid("categories no puede estar vacío.");
    const seen = new Set<string>();
    const selected: VigilaRetentionCategory[] = [];
    for (const item of body.categories) {
      if (typeof item !== "string" || !(VIGILA_RETENTION_CATEGORIES as readonly string[]).includes(item)) {
        return invalid("categories contiene un valor no válido.");
      }
      if (seen.has(item)) return invalid("categories contiene duplicados.");
      seen.add(item);
      selected.push(item as VigilaRetentionCategory);
    }
    categories = orderRetentionCategories(selected);
  }

  const batchSizeRaw = body.batchSize ?? VIGILA_RETENTION_DEFAULT_BATCH_SIZE;
  if (!Number.isInteger(batchSizeRaw) || (batchSizeRaw as number) < 1 || (batchSizeRaw as number) > VIGILA_RETENTION_MAX_BATCH_SIZE) {
    return invalid("batchSize no válido.");
  }
  const batchSize = batchSizeRaw as number;

  const maxBatchesDefault = mode === "dry_run" ? VIGILA_RETENTION_MAX_BATCHES_DRY_RUN : VIGILA_RETENTION_MAX_BATCHES_EXECUTE;
  const maxBatchesRaw = body.maxBatches ?? maxBatchesDefault;
  if (!Number.isInteger(maxBatchesRaw) || (maxBatchesRaw as number) < 1 || (maxBatchesRaw as number) > VIGILA_RETENTION_MAX_BATCHES_EXECUTE) {
    return invalid("maxBatches no válido.");
  }
  const maxBatches = maxBatchesRaw as number;

  const protectedCns = normalizeProtectedCns(body.protectedCns);
  if (!protectedCns.ok) return protectedCns;

  return {
    ok: true,
    data: {
      mode,
      categories,
      batchSize,
      maxBatches,
      protectedCns: protectedCns.cns,
    },
  };
}
