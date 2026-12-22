import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { runAnalyticsRetention } from "../analytics-retention-db";

type ExecResult = { data: unknown; error: { message: string } | null };

function makeDb(handler: (sql: string) => ExecResult): SupabaseClient {
  return {
    rpc: vi.fn(async (name: string, args: { query: string }) => {
      if (name !== "exec_sql") return { data: null, error: { message: "unknown rpc" } };
      return handler(args.query);
    }),
  } as unknown as SupabaseClient;
}

describe("runAnalyticsRetention", () => {
  it("dry_run counts eligible rows without deleting", async () => {
    const queries: string[] = [];
    const db = makeDb((sql) => {
      queries.push(sql);
      if (sql.includes("FROM farma_search_log")) return { data: [{ eligible: 7 }], error: null };
      return { data: [{ eligible: 0 }], error: null };
    });

    const result = await runAnalyticsRetention(
      { mode: "dry_run", categories: ["search_log"], batchSize: 100, maxBatches: 1 },
      { db, now: new Date("2026-03-22T12:00:00.000Z") },
    );

    expect(result.ok).toBe(true);
    expect(result.dryRun).toBe(true);
    expect(result.results.search_log).toEqual({ eligible: 7, affected: 0, batches: 0 });
    expect(queries.some((q) => q.includes("DELETE FROM"))).toBe(false);
  });

  it("execute deletes only eligible rows in batches and keeps order", async () => {
    const queries: string[] = [];
    const db = makeDb((sql) => {
      queries.push(sql);
      if (sql.includes("SELECT COUNT(*)::int AS eligible FROM nartalis_identity_map")) return { data: [{ eligible: 2 }], error: null };
      if (sql.includes("DELETE FROM nartalis_identity_map")) return { data: [{ acquired: true, affected: 2 }], error: null };
      if (sql.includes("SELECT COUNT(*)::int AS eligible FROM farma_search_log")) return { data: [{ eligible: 3 }], error: null };
      if (sql.includes("DELETE FROM farma_search_log") && queries.filter((q) => q.includes("DELETE FROM farma_search_log")).length === 1) {
        return { data: [{ acquired: true, affected: 2 }], error: null };
      }
      if (sql.includes("DELETE FROM farma_search_log")) return { data: [{ acquired: true, affected: 1 }], error: null };
      return { data: [{ eligible: 0 }], error: null };
    });

    const result = await runAnalyticsRetention(
      { mode: "execute", categories: ["search_log", "identity_map"], batchSize: 2, maxBatches: 5 },
      { db, now: new Date("2026-03-22T12:00:00.000Z") },
    );

    expect(result.ok).toBe(true);
    expect(result.results.identity_map).toEqual({ eligible: 2, affected: 2, batches: 1 });
    expect(result.results.search_log).toEqual({ eligible: 3, affected: 3, batches: 2 });
    const deleteQueries = queries.filter((q) => q.includes("DELETE FROM"));
    expect(deleteQueries[0]).toContain("DELETE FROM nartalis_identity_map");
    expect(deleteQueries[1]).toContain("DELETE FROM farma_search_log");
    expect(deleteQueries.every((q) => q.includes("pg_try_advisory_xact_lock"))).toBe(true);
  });

  it("returns already_running and keeps partial completed results when lock is busy", async () => {
    const db = makeDb((sql) => {
      if (sql.includes("SELECT COUNT(*)::int AS eligible FROM nartalis_identity_map")) return { data: [{ eligible: 1 }], error: null };
      if (sql.includes("DELETE FROM nartalis_identity_map")) return { data: [{ acquired: false, affected: 0 }], error: null };
      return { data: [{ eligible: 0 }], error: null };
    });

    const result = await runAnalyticsRetention(
      { mode: "execute", categories: ["identity_map", "product_events"], batchSize: 100, maxBatches: 1 },
      { db, now: new Date("2026-03-22T12:00:00.000Z") },
    );

    expect(result.ok).toBe(false);
    expect(result.error).toBe("already_running");
    expect(result.results.product_events).toBeUndefined();
  });

  it("preserves completed categories on partial failure and stops", async () => {
    const queries: string[] = [];
    const db = makeDb((sql) => {
      queries.push(sql);
      if (sql.includes("SELECT COUNT(*)::int AS eligible FROM nartalis_identity_map")) return { data: [{ eligible: 1 }], error: null };
      if (sql.includes("DELETE FROM nartalis_identity_map")) return { data: [{ acquired: true, affected: 1 }], error: null };
      if (sql.includes("SELECT COUNT(*)::int AS eligible FROM nartalis_events")) return { data: [{ eligible: 2 }], error: null };
      if (sql.includes("DELETE FROM nartalis_events")) return { data: null, error: { message: "db error" } };
      return { data: [{ eligible: 0 }], error: null };
    });

    const result = await runAnalyticsRetention(
      { mode: "execute", categories: ["identity_map", "product_events", "search_log"], batchSize: 100, maxBatches: 1 },
      { db, now: new Date("2026-03-22T12:00:00.000Z") },
    );

    expect(result.ok).toBe(false);
    expect(result.error).toBe("partial_failure");
    expect(result.results.identity_map).toEqual({ eligible: 1, affected: 1, batches: 1 });
    expect(result.results.product_events).toBeUndefined();
    expect(result.results.search_log).toBeUndefined();
    expect(queries.some((q) => q.includes("FROM farma_search_log"))).toBe(false);
  });
});
