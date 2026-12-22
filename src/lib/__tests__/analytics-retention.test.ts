import { describe, expect, it } from "vitest";
import {
  ANALYTICS_RETENTION_CATEGORIES,
  ANALYTICS_RETENTION_EXECUTE_ORDER,
  getAnalyticsRetentionCutoff,
  getAnalyticsRetentionExecuteOrder,
  isAnalyticsRetentionEligible,
  parseAnalyticsRetentionRequest,
} from "../analytics-retention";

describe("analytics retention policy", () => {
  const now = new Date("2026-03-22T12:00:00.000Z");

  it("uses the closed cutoffs", () => {
    expect(getAnalyticsRetentionCutoff("search_log", now).toISOString()).toBe("2025-12-22T12:00:00.000Z");
    expect(getAnalyticsRetentionCutoff("product_events", now).toISOString()).toBe("2025-12-22T12:00:00.000Z");
    expect(getAnalyticsRetentionCutoff("identity_map", now).toISOString()).toBe("2025-12-22T12:00:00.000Z");
    expect(getAnalyticsRetentionCutoff("search_stats", now).toISOString()).toBe("2025-03-22T12:00:00.000Z");
    expect(getAnalyticsRetentionCutoff("name_cache", now).toISOString()).toBe("2025-09-23T12:00:00.000Z");
  });

  it("applies strict comparison: exact cutoff instant is not eligible", () => {
    expect(isAnalyticsRetentionEligible("search_log", "2025-12-22T12:00:00.000Z", now)).toBe(false);
    expect(isAnalyticsRetentionEligible("search_log", "2025-12-22T11:59:59.999Z", now)).toBe(true);
    expect(isAnalyticsRetentionEligible("search_stats", "2025-03-22T12:00:00.000Z", now)).toBe(false);
    expect(isAnalyticsRetentionEligible("search_stats", "2025-03-22T11:59:59.999Z", now)).toBe(true);
    expect(isAnalyticsRetentionEligible("name_cache", "2025-09-23T12:00:00.000Z", now)).toBe(false);
    expect(isAnalyticsRetentionEligible("name_cache", "2025-09-23T11:59:59.999Z", now)).toBe(true);
  });

  it("defaults to dry_run with all categories and safe limits", () => {
    expect(parseAnalyticsRetentionRequest(undefined)).toEqual({
      ok: true,
      value: {
        mode: "dry_run",
        categories: [...ANALYTICS_RETENTION_CATEGORIES],
        batchSize: 100,
        maxBatches: 1,
      },
    });
  });

  it("rejects invalid/unknown payload fields", () => {
    expect(parseAnalyticsRetentionRequest({ mode: "execute", reason: "x" }).ok).toBe(false);
    expect(parseAnalyticsRetentionRequest({ mode: "execute", cutoff: "2026-01-01" }).ok).toBe(false);
    expect(parseAnalyticsRetentionRequest({ categories: ["search_log", "search_log"] }).ok).toBe(false);
    expect(parseAnalyticsRetentionRequest({ categories: ["vigila"] }).ok).toBe(false);
    expect(parseAnalyticsRetentionRequest({ batchSize: 0 }).ok).toBe(false);
    expect(parseAnalyticsRetentionRequest({ batchSize: 501 }).ok).toBe(false);
    expect(parseAnalyticsRetentionRequest({ maxBatches: 0 }).ok).toBe(false);
    expect(parseAnalyticsRetentionRequest({ maxBatches: 6 }).ok).toBe(false);
    expect(parseAnalyticsRetentionRequest({ mode: "delete" }).ok).toBe(false);
  });

  it("keeps execute order safe and stable", () => {
    expect(getAnalyticsRetentionExecuteOrder(["name_cache", "search_log", "identity_map"])).toEqual([
      "identity_map",
      "search_log",
      "name_cache",
    ]);
    expect(ANALYTICS_RETENTION_EXECUTE_ORDER).toEqual([
      "identity_map",
      "product_events",
      "search_log",
      "search_stats",
      "name_cache",
    ]);
  });
});
