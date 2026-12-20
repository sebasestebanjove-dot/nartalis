import { describe, expect, it, vi } from "vitest";
import { runVigilaRetention } from "../vigila-retention-db";

type Row = Record<string, unknown>;
type Call = { text: string; params: unknown[] };

function makeDb(handlers: Array<(call: Call) => Row[]>, shape: "rows" | "array" = "rows") {
  const calls: Call[] = [];
  const query = vi.fn(async <T = Row>(text: string, params: unknown[] = []) => {
    const call = { text, params };
    calls.push(call);
    const handler = handlers.shift();
    if (!handler) throw new Error("unexpected query: " + text);
    const rows = handler(call) as T[];
    return (shape === "array" ? rows : { rows }) as unknown as { rows: T[] };
  });
  return { db: { query }, calls };
}

describe("runVigilaRetention dry_run", () => {
  it("counts eligible/protected and reports hasMore without deleting", async () => {
    const { db, calls } = makeDb([
      ({ text, params }) => {
        expect(text).toContain("FROM vigila_alert_notifications");
        expect(text).toContain("COUNT(*)");
        expect(text).not.toContain("DELETE");
        expect(params[1]).toEqual(["712729"]);
        return [{ count: 12 }];
      },
      ({ text }) => {
        expect(text).toContain("COALESCE(array_length($2::text[], 1), 0) > 0 AND s.cn = ANY($2::text[])");
        expect(text).not.toContain("DELETE");
        return [{ count: 2 }];
      },
    ]);

    const r = await runVigilaRetention({
      mode: "dry_run",
      categories: ["notifications"],
      batchSize: 10,
      maxBatches: 1,
      protectedCns: ["712729"],
      now: new Date("2026-06-15T12:00:00.000Z"),
      db,
    });

    if (!r.ok) throw new Error(JSON.stringify(r));
    expect(r.results[0]).toMatchObject({ category: "notifications", eligibleCount: 12, affectedCount: 0, protectedSkipped: 2, batchesRun: 0, hasMore: true });
    expect(calls).toHaveLength(2);
    expect(calls.some((c) => /\bDELETE\b/i.test(c.text) || /\bUPDATE\b/i.test(c.text))).toBe(false);
  });
});

describe("runVigilaRetention execute", () => {
  it("uses a single atomic statement per batch with lock and stops when batch is not full", async () => {
    const { db, calls } = makeDb([
      () => [{ count: 3 }],
      () => [{ count: 0 }],
      ({ text }) => {
        expect(text).toContain("pg_try_advisory_xact_lock");
        expect(text).toContain("DELETE FROM vigila_alert_notifications");
        expect(text).toContain("WHERE (SELECT locked FROM lock)");
        return [{ locked: true, count: 2 }];
      },
      ({ text }) => {
        expect(text).toContain("pg_try_advisory_xact_lock");
        expect(text).toContain("DELETE FROM vigila_alert_notifications");
        return [{ locked: true, count: 1 }];
      },
      () => [{ count: 0 }],
      () => [{ count: 0 }],
    ]);

    const r = await runVigilaRetention({
      mode: "execute",
      categories: ["notifications"],
      batchSize: 2,
      maxBatches: 5,
      protectedCns: [],
      now: new Date("2026-06-15T12:00:00.000Z"),
      db,
    });

    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.results[0]).toMatchObject({ affectedCount: 3, batchesRun: 2, hasMore: false, eligibleCount: 3 });
    expect(calls.filter((c) => c.text.includes("DELETE FROM vigila_alert_notifications"))).toHaveLength(2);
    expect(calls.filter((c) => c.text.includes("pg_try_advisory_xact_lock"))).toHaveLength(2);
  });

  it("returns already_running when lock is not acquired and does not continue", async () => {
    const { db, calls } = makeDb([
      () => [{ count: 5 }],
      () => [{ count: 0 }],
      ({ text }) => { expect(text).toContain("pg_try_advisory_xact_lock"); return [{ locked: false, count: 0 }]; },
    ]);
    const r = await runVigilaRetention({
      mode: "execute",
      categories: ["notifications", "supply_events"],
      batchSize: 10,
      maxBatches: 1,
      protectedCns: [],
      now: new Date("2026-06-15T12:00:00.000Z"),
      db,
    });
    expect(r).toMatchObject({ ok: false, error: "already_running" });
    if (r.ok) return;
    expect(r.results).toHaveLength(1);
    expect(r.results[0]).toMatchObject({ category: "notifications", affectedCount: 0, batchesRun: 0, hasMore: true });
    expect(calls.some((c) => c.text.includes("vigila_supply_events"))).toBe(false);
  });

  it("stops after partial category failure and preserves previous results", async () => {
    const { db } = makeDb([
      () => [{ count: 1 }],
      () => [{ count: 0 }],
      () => [{ locked: true, count: 1 }],
      () => [{ count: 0 }],
      () => [{ count: 0 }],
      () => { throw new Error("db down"); },
    ]);
    const r = await runVigilaRetention({
      mode: "execute",
      categories: ["notifications", "supply_events"],
      batchSize: 10,
      maxBatches: 1,
      protectedCns: [],
      now: new Date("2026-06-15T12:00:00.000Z"),
      db,
    });
    expect(r).toMatchObject({ ok: false, error: "internal_error" });
    if (r.ok) return;
    expect(r.results).toHaveLength(1);
    expect(r.results[0]).toMatchObject({ category: "notifications", affectedCount: 1 });
    expect(r.totals.affected).toBe(1);
  });

  it("passes cutoffs/guards for pending and unsubscribed without total-token/notification blocking", async () => {
    const now = new Date("2026-06-15T12:00:00.000Z");
    const { db, calls } = makeDb([
      ({ text, params }) => {
        expect(text).toContain("s.status = 'pending_confirmation'");
        expect(text).toContain("s.consent_at < $1");
        expect(text).toContain("NOT EXISTS");
        expect(text).toContain("t.purpose = 'confirm'");
        expect(text).not.toContain("NOT EXISTS (SELECT 1 FROM vigila_alert_notifications n WHERE n.subscription_id = s.id)");
        expect(text).not.toContain("vigila_action_tokens tkn");
        expect(params[0]).toBe("2026-05-16T12:00:00.000Z");
        expect(params[1]).toBe("2026-06-15T12:00:00.000Z");
        expect(params[2]).toEqual(["712729"]);
        return [{ count: 0 }];
      },
      ({ text, params }) => {
        expect(text).toContain("s.status = 'pending_confirmation'");
        expect(text).not.toContain("vigila_action_tokens tkn");
        expect(params[2]).toEqual(["712729"]);
        return [{ count: 1 }];
      },
      ({ text, params }) => {
        expect(text).toContain("s.status = 'unsubscribed'");
        expect(text).toContain("s.unsubscribed_at < $1");
        expect(text).not.toContain("vigila_action_tokens tkn");
        expect(text).not.toContain("NOT EXISTS (SELECT 1 FROM vigila_alert_notifications n WHERE n.subscription_id = s.id)");
        expect(params[0]).toBe("2026-03-17T12:00:00.000Z");
        expect(params[1]).toEqual(["712729"]);
        return [{ count: 0 }];
      },
      ({ text, params }) => {
        expect(text).toContain("s.status = 'unsubscribed'");
        expect(text).not.toContain("t.purpose = 'unsubscribe'");
        expect(params[1]).toEqual(["712729"]);
        return [{ count: 0 }];
      },
    ]);

    const r = await runVigilaRetention({
      mode: "dry_run",
      categories: ["pending_subscriptions", "unsubscribed_subscriptions"],
      batchSize: 100,
      maxBatches: 1,
      protectedCns: ["712729"],
      now,
      db,
    });
    expect(r.ok).toBe(true);
    expect(calls).toHaveLength(4);
  });


  it("supports Neon array-shaped query results (regression)", async () => {
    const { db } = makeDb([
      () => [{ count: 1 }],
      () => [{ count: 0 }],
      () => [{ locked: true, count: 1 }],
      () => [{ count: 0 }],
      () => [{ count: 0 }],
    ], "array");

    const r = await runVigilaRetention({
      mode: "execute",
      categories: ["notifications"],
      batchSize: 10,
      maxBatches: 1,
      protectedCns: [],
      now: new Date("2026-06-15T12:00:00.000Z"),
      db,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.results[0]).toMatchObject({ affectedCount: 1, batchesRun: 1, hasMore: false });
  });

  it("counts scan_runs after supply_events deletion frees dependency (regression)", async () => {
    let supplyEventsRemaining = 1;
    let scanRunsRemaining = 0; // blocked by event ref initially
    const calls: Array<{ text: string; params: unknown[] }> = [];
    const db = {
      query: vi.fn(async <T = Row>(text: string, params: unknown[] = []) => {
        calls.push({ text, params });
        const t = text.toLowerCase();
        const isSupplyDelete = t.includes("delete from vigila_supply_events");
        const isScanDelete = t.includes("delete from vigila_scan_runs");
        const isSupplyCount = t.includes("select count(*)::int as count") && t.includes("from vigila_supply_events e") && !t.includes("vigila_scan_runs");
        const isScanCount = t.includes("select count(*)::int as count") && t.includes("from vigila_scan_runs r") && !t.includes("pg_try_advisory_xact_lock");
        if (t.includes("pg_try_advisory_xact_lock")) {
          if (isSupplyDelete) {
            const deleted = supplyEventsRemaining > 0 ? 1 : 0;
            if (deleted > 0) { supplyEventsRemaining = 0; scanRunsRemaining = 1; }
            return { rows: [{ locked: true, count: deleted }] as T[] };
          }
          if (isScanDelete) {
            const deleted = scanRunsRemaining > 0 ? 1 : 0;
            if (deleted > 0) scanRunsRemaining = 0;
            return { rows: [{ locked: true, count: deleted }] as T[] };
          }
          return { rows: [{ locked: true, count: 0 }] as T[] };
        }
        if (isSupplyCount) return { rows: [{ count: supplyEventsRemaining }] as T[] };
        if (isScanCount) return { rows: [{ count: scanRunsRemaining }] as T[] };
        throw new Error("unexpected query: " + t.slice(0, 120));
      }),
    };

    const r = await runVigilaRetention({
      mode: "execute",
      categories: ["supply_events", "scan_runs"],
      batchSize: 10,
      maxBatches: 5,
      protectedCns: [],
      now: new Date("2026-06-15T12:00:00.000Z"),
      db,
    });

    if (!r.ok) throw new Error("unexpected result: " + JSON.stringify({ error: r.error, results: r.results }));
    expect(r.results[0]).toMatchObject({ category: "supply_events", eligibleCount: 1, affectedCount: 1, hasMore: false });
    expect(r.results[1]).toMatchObject({ category: "scan_runs", eligibleCount: 1, affectedCount: 1, hasMore: false });

    const supplyDeleteIdx = calls.findIndex((c) => c.text.toLowerCase().includes("delete from vigila_supply_events"));
    const scanEligibleCountIdx = calls.findIndex((c, i) => i > supplyDeleteIdx && c.text.toLowerCase().includes("from vigila_scan_runs r") && c.text.toLowerCase().includes("select count(*)::int as count") && !c.text.toLowerCase().includes("pg_try_advisory_xact_lock"));
    const scanDeleteIdx = calls.findIndex((c) => c.text.toLowerCase().includes("delete from vigila_scan_runs"));
    expect(supplyDeleteIdx).toBeGreaterThan(-1);
    expect(scanEligibleCountIdx).toBeGreaterThan(supplyDeleteIdx);
    expect(scanDeleteIdx).toBeGreaterThan(scanEligibleCountIdx);
  });

  it("builds SQL guards for confirm/unsubscribe tokens, scan runs and orphan subscribers", async () => {
    const now = new Date("2026-06-15T12:00:00.000Z");
    const { db, calls } = makeDb([
      ({ text, params }) => {
        expect(text).toContain("t.purpose = 'confirm'");
        expect(text).toContain("COALESCE(t.used_at, t.invalidated_at, t.expires_at) < $1");
        expect(text).toContain("t.expires_at <= $2");
        expect(params[0]).toBe("2026-03-17T12:00:00.000Z");
        expect(params[1]).toBe("2026-06-15T12:00:00.000Z");
        return [{ count: 0 }];
      },
      () => [{ count: 0 }],
      ({ text, params }) => {
        expect(text).toContain("t.purpose = 'unsubscribe'");
        expect(text).toContain("t.invalidated_at IS NOT NULL");
        expect(text).toContain("t.invalidated_at < $1");
        expect(text).not.toContain("t.used_at");
        expect(params[0]).toBe("2026-03-17T12:00:00.000Z");
        return [{ count: 0 }];
      },
      () => [{ count: 0 }],
      ({ text, params }) => {
        expect(text).toContain("r.status IN ('completed','failed','skipped')");
        expect(text).toContain("COALESCE(r.finished_at, r.started_at, r.created_at) < $1");
        expect(text).toContain("NOT EXISTS (SELECT 1 FROM vigila_alert_notifications n WHERE n.run_id = r.id)");
        expect(text).toContain("NOT EXISTS (SELECT 1 FROM vigila_supply_events e WHERE e.run_id = r.id)");
        expect(params[0]).toBe("2025-06-15T12:00:00.000Z");
        return [{ count: 0 }];
      },
      ({ text }) => {
        expect(text).toContain("sub.last_seen_at < $1");
        expect(text).toContain("NOT EXISTS (SELECT 1 FROM vigila_subscriptions s WHERE s.subscriber_id = sub.id)");
        return [{ count: 0 }];
      },
    ]);

    const r = await runVigilaRetention({
      mode: "dry_run",
      categories: ["confirm_tokens", "unsubscribe_tokens", "scan_runs", "orphan_subscribers"],
      batchSize: 100,
      maxBatches: 1,
      protectedCns: [],
      now,
      db,
    });
    expect(r.ok).toBe(true);
    expect(calls).toHaveLength(6);
  });
});
