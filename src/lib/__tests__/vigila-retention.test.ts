import { describe, expect, it } from "vitest";
import {
  VIGILA_RETENTION_CATEGORIES,
  getRetentionCutoffs,
  normalizeProtectedCns,
  orderRetentionCategories,
  parseRetentionRequest,
  subtractUtcMonths,
} from "../vigila-retention";

describe("parseRetentionRequest", () => {
  it("defaults to dry_run and full ordered categories", () => {
    const r = parseRetentionRequest({});
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.mode).toBe("dry_run");
    expect(r.data.categories).toEqual([...VIGILA_RETENTION_CATEGORIES]);
    expect(r.data.batchSize).toBe(100);
    expect(r.data.maxBatches).toBe(1);
    expect(r.data.protectedCns).toEqual([]);
  });

  it("rejects non-object bodies and arrays", () => {
    expect(parseRetentionRequest(null)).toMatchObject({ ok: false, status: 400, error: "invalid_request" });
    expect(parseRetentionRequest([])).toMatchObject({ ok: false, status: 400, error: "invalid_request" });
    expect(parseRetentionRequest("x")).toMatchObject({ ok: false, status: 400, error: "invalid_request" });
  });

  it("rejects unknown fields and forbidden overrides", () => {
    expect(parseRetentionRequest({ foo: 1 })).toMatchObject({ ok: false, error: "invalid_request" });
    expect(parseRetentionRequest({ olderThanDaysOverride: 1 })).toMatchObject({ ok: false, error: "invalid_request" });
    expect(parseRetentionRequest({ reason: "x" })).toMatchObject({ ok: false, error: "invalid_request" });
  });

  it("rejects invalid categories shapes/values", () => {
    expect(parseRetentionRequest({ categories: "notifications" })).toMatchObject({ ok: false, error: "invalid_request" });
    expect(parseRetentionRequest({ categories: [] })).toMatchObject({ ok: false, error: "invalid_request" });
    expect(parseRetentionRequest({ categories: ["nope"] })).toMatchObject({ ok: false, error: "invalid_request" });
    expect(parseRetentionRequest({ categories: ["notifications", "notifications"] })).toMatchObject({ ok: false, error: "invalid_request" });
  });

  it("rejects invalid mode/batchSize/maxBatches", () => {
    expect(parseRetentionRequest({ mode: "run" })).toMatchObject({ ok: false, error: "invalid_request" });
    expect(parseRetentionRequest({ batchSize: 0 })).toMatchObject({ ok: false, error: "invalid_request" });
    expect(parseRetentionRequest({ batchSize: 501 })).toMatchObject({ ok: false, error: "invalid_request" });
    expect(parseRetentionRequest({ batchSize: 1.5 })).toMatchObject({ ok: false, error: "invalid_request" });
    expect(parseRetentionRequest({ maxBatches: 0 })).toMatchObject({ ok: false, error: "invalid_request" });
    expect(parseRetentionRequest({ maxBatches: 6 })).toMatchObject({ ok: false, error: "invalid_request" });
    expect(parseRetentionRequest({ maxBatches: 1.2 })).toMatchObject({ ok: false, error: "invalid_request" });
  });

  it("uses execute default maxBatches=5 and dry_run default maxBatches=1", () => {
    const dry = parseRetentionRequest({ mode: "dry_run" });
    const ex = parseRetentionRequest({ mode: "execute" });
    expect(dry.ok && dry.data.maxBatches).toBe(1);
    expect(ex.ok && ex.data.maxBatches).toBe(5);
  });

  it("orders categories to safe execution order and normalizes protectedCns", () => {
    const r = parseRetentionRequest({
      mode: "execute",
      categories: ["orphan_subscribers", "notifications", "pending_subscriptions"],
      batchSize: 10,
      maxBatches: 2,
      protectedCns: [" 712729 ", "712729", "000123"],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.categories).toEqual(["notifications", "pending_subscriptions", "orphan_subscribers"]);
    expect(r.data.protectedCns).toEqual(["712729", "000123"]);
    expect(r.data.maxBatches).toBe(2);
  });
});

describe("getRetentionCutoffs / subtractUtcMonths", () => {
  it("computes fixed cutoffs from now", () => {
    const now = new Date("2026-06-15T12:00:00.000Z");
    const c = getRetentionCutoffs(now);
    expect(c.pending_subscriptions.toISOString()).toBe("2026-05-16T12:00:00.000Z");
    expect(c.unsubscribed_subscriptions.toISOString()).toBe("2026-03-17T12:00:00.000Z");
    expect(c.confirm_tokens.toISOString()).toBe("2026-03-17T12:00:00.000Z");
    expect(c.unsubscribe_tokens.toISOString()).toBe("2026-03-17T12:00:00.000Z");
    expect(c.orphan_subscribers.toISOString()).toBe("2026-05-16T12:00:00.000Z");
    expect(c.notifications.toISOString()).toBe("2025-06-15T12:00:00.000Z");
    expect(c.supply_events.toISOString()).toBe("2025-06-15T12:00:00.000Z");
    expect(c.scan_runs.toISOString()).toBe("2025-06-15T12:00:00.000Z");
  });

  it("clamps end-of-month months subtraction", () => {
    expect(subtractUtcMonths(new Date("2027-03-31T05:06:07.008Z"), 12).toISOString()).toBe("2026-03-31T05:06:07.008Z");
    expect(subtractUtcMonths(new Date("2028-02-29T23:59:59.999Z"), 12).toISOString()).toBe("2027-02-28T23:59:59.999Z");
  });
});

describe("normalizeProtectedCns / orderRetentionCategories", () => {
  it("rejects invalid CN and de-dupes normalized values", () => {
    expect(normalizeProtectedCns(["abc"]).ok).toBe(false);
    const r = normalizeProtectedCns(["0001", "0001"]);
    expect(r).toEqual({ ok: true, cns: ["0001"] });
  });

  it("orders by canonical safe order", () => {
    expect(orderRetentionCategories(["orphan_subscribers", "scan_runs", "notifications"])).toEqual([
      "notifications",
      "scan_runs",
      "orphan_subscribers",
    ]);
  });
});
