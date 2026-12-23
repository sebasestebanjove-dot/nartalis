export const ANALYTICS_RETENTION_CATEGORIES = [
  "search_log",
  "product_events",
  "identity_map",
  "search_stats",
  "name_cache",
] as const;

export type AnalyticsRetentionCategory = (typeof ANALYTICS_RETENTION_CATEGORIES)[number];
export type AnalyticsRetentionMode = "dry_run" | "execute";

export type AnalyticsRetentionRequest = {
  mode: AnalyticsRetentionMode;
  categories: AnalyticsRetentionCategory[];
  batchSize: number;
  maxBatches: number;
};

export type AnalyticsRetentionCategoryResult = {
  eligible: number;
  affected: number;
  batches: number;
};

export type AnalyticsRetentionRunResult = {
  ok: boolean;
  mode: AnalyticsRetentionMode;
  dryRun: boolean;
  batchSize: number;
  maxBatches: number;
  durationMs: number;
  results: Partial<Record<AnalyticsRetentionCategory, AnalyticsRetentionCategoryResult>>;
  totals: { eligible: number; affected: number; batches: number };
  error?: "already_running" | "partial_failure";
};

export const ANALYTICS_RETENTION_DEFAULT_BATCH_SIZE = 100;
export const ANALYTICS_RETENTION_MAX_BATCH_SIZE = 500;
export const ANALYTICS_RETENTION_DEFAULT_MAX_BATCHES = 1;
export const ANALYTICS_RETENTION_MAX_BATCHES = 5;
export const ANALYTICS_RETENTION_MAX_BODY_BYTES = 16 * 1024;

const DAY_MS = 24 * 60 * 60 * 1000;

export const ANALYTICS_RETENTION_POLICY_DAYS: Record<AnalyticsRetentionCategory, number> = {
  search_log: 90,
  product_events: 90,
  identity_map: 90,
  search_stats: 365,
  name_cache: 180,
};

export const ANALYTICS_RETENTION_TABLE: Record<AnalyticsRetentionCategory, string> = {
  search_log: "farma_search_log",
  product_events: "nartalis_events",
  identity_map: "nartalis_identity_map",
  search_stats: "farma_search_stats",
  name_cache: "farma_name_cache",
};

export const ANALYTICS_RETENTION_DATE_COLUMN: Record<AnalyticsRetentionCategory, string> = {
  search_log: "created_at",
  product_events: "created_at",
  identity_map: "last_seen_at",
  search_stats: "last_searched_at",
  name_cache: "updated_at",
};

export const ANALYTICS_RETENTION_EXECUTE_ORDER: AnalyticsRetentionCategory[] = [
  "identity_map",
  "product_events",
  "search_log",
  "search_stats",
  "name_cache",
];

export function getAnalyticsRetentionCutoff(
  category: AnalyticsRetentionCategory,
  now = new Date(),
): Date {
  const days = ANALYTICS_RETENTION_POLICY_DAYS[category];
  return new Date(now.getTime() - days * DAY_MS);
}

export function isAnalyticsRetentionEligible(
  category: AnalyticsRetentionCategory,
  value: string | Date | null | undefined,
  now = new Date(),
): boolean {
  if (value == null) return false;
  const ts = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(ts.getTime())) return false;
  return ts.getTime() < getAnalyticsRetentionCutoff(category, now).getTime();
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseAnalyticsRetentionRequest(input: unknown):
  | { ok: true; value: AnalyticsRetentionRequest }
  | { ok: false; error: string } {
  if (input == null) {
    return {
      ok: true,
      value: {
        mode: "dry_run",
        categories: [...ANALYTICS_RETENTION_CATEGORIES],
        batchSize: ANALYTICS_RETENTION_DEFAULT_BATCH_SIZE,
        maxBatches: ANALYTICS_RETENTION_DEFAULT_MAX_BATCHES,
      },
    };
  }
  if (!isPlainObject(input)) return { ok: false, error: "Body must be a JSON object" };

  const allowed = new Set(["mode", "categories", "batchSize", "maxBatches"]);
  for (const key of Object.keys(input)) {
    if (!allowed.has(key)) return { ok: false, error: `Unknown field: ${key}` };
  }

  const mode = input.mode ?? "dry_run";
  if (mode !== "dry_run" && mode !== "execute") {
    return { ok: false, error: "mode must be dry_run or execute" };
  }

  let categories: AnalyticsRetentionCategory[] = [...ANALYTICS_RETENTION_CATEGORIES];
  if (input.categories !== undefined) {
    if (!Array.isArray(input.categories) || input.categories.length === 0) {
      return { ok: false, error: "categories must be a non-empty array" };
    }
    const seen = new Set<string>();
    const selected: AnalyticsRetentionCategory[] = [];
    for (const item of input.categories) {
      if (typeof item !== "string" || !(ANALYTICS_RETENTION_CATEGORIES as readonly string[]).includes(item)) {
        return { ok: false, error: "categories contains an invalid value" };
      }
      if (seen.has(item)) return { ok: false, error: "categories contains duplicates" };
      seen.add(item);
      selected.push(item as AnalyticsRetentionCategory);
    }
    categories = selected;
  }

  const batchSizeRaw = input.batchSize ?? ANALYTICS_RETENTION_DEFAULT_BATCH_SIZE;
  const batchSize = typeof batchSizeRaw === "number" ? batchSizeRaw : NaN;
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > ANALYTICS_RETENTION_MAX_BATCH_SIZE) {
    return { ok: false, error: `batchSize must be an integer between 1 and ${ANALYTICS_RETENTION_MAX_BATCH_SIZE}` };
  }

  const maxBatchesRaw = input.maxBatches ?? ANALYTICS_RETENTION_DEFAULT_MAX_BATCHES;
  const maxBatches = typeof maxBatchesRaw === "number" ? maxBatchesRaw : NaN;
  if (!Number.isInteger(maxBatches) || maxBatches < 1 || maxBatches > ANALYTICS_RETENTION_MAX_BATCHES) {
    return { ok: false, error: `maxBatches must be an integer between 1 and ${ANALYTICS_RETENTION_MAX_BATCHES}` };
  }

  return { ok: true, value: { mode, categories, batchSize, maxBatches } };
}

export function getAnalyticsRetentionExecuteOrder(
  categories: AnalyticsRetentionCategory[],
): AnalyticsRetentionCategory[] {
  const selected = new Set(categories);
  return ANALYTICS_RETENTION_EXECUTE_ORDER.filter((category) => selected.has(category));
}
