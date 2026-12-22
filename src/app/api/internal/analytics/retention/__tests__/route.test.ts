import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("../../../../../../../lib/analytics-retention-db", () => ({
  runAnalyticsRetention: vi.fn(),
}));

function req(body?: unknown, headers?: Record<string, string>, url = "http://localhost/api/internal/analytics/retention") {
  return new NextRequest(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...(headers ?? {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe("POST /api/internal/analytics/retention", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    process.env.ANALYTICS_RETENTION_SECRET = "retention-secret";
    process.env.ANALYTICS_RETENTION_EXECUTE_ENABLED = "0";
    process.env.VERCEL_ENV = "production";
  });

  afterEach(() => {
    delete process.env.ANALYTICS_RETENTION_SECRET;
    delete process.env.ANALYTICS_RETENTION_EXECUTE_ENABLED;
    delete process.env.VERCEL_ENV;
  });

  it("returns 503 when secret is missing", async () => {
    delete process.env.ANALYTICS_RETENTION_SECRET;
    const { POST } = await import("../route");
    const res = await POST(req({}));
    expect(res.status).toBe(503);
    await expect(res.json()).resolves.toMatchObject({ ok: false, error: "config_missing" });
  });

  it("rejects missing/bad auth and secret in query/body", async () => {
    const { POST } = await import("../route");

    const missing = await POST(req({}));
    expect(missing.status).toBe(401);

    const bad = await POST(req({}, { authorization: "Bearer wrong" }));
    expect(bad.status).toBe(401);

    const query = await POST(req({}, { authorization: "Bearer retention-secret" }, "http://localhost/api/internal/analytics/retention?secret=x"));
    expect(query.status).toBe(401);

    const bodySecret = await POST(req({ secret: "x" }, { authorization: "Bearer retention-secret" }));
    expect(bodySecret.status).toBe(401);
  });

  it("blocks preview and execute-without-flag", async () => {
    const { POST } = await import("../route");

    process.env.VERCEL_ENV = "preview";
    const preview = await POST(req({ mode: "dry_run" }, { authorization: "Bearer retention-secret" }));
    expect(preview.status).toBe(403);
    await expect(preview.json()).resolves.toMatchObject({ error: "disabled_in_environment" });

    process.env.VERCEL_ENV = "production";
    const execute = await POST(req({ mode: "execute" }, { authorization: "Bearer retention-secret" }));
    expect(execute.status).toBe(403);
    await expect(execute.json()).resolves.toMatchObject({ error: "execute_disabled" });
  });

  it("rejects invalid json/body/fields/categories", async () => {
    const { POST } = await import("../route");
    const auth = { authorization: "Bearer retention-secret" };

    const invalidJson = await POST(new NextRequest("http://localhost/api/internal/analytics/retention", {
      method: "POST",
      headers: { "content-type": "application/json", ...auth },
      body: "{",
    }));
    expect(invalidJson.status).toBe(400);

    const unknown = await POST(req({ mode: "dry_run", reason: "x" }, auth));
    expect(unknown.status).toBe(400);

    const badCategory = await POST(req({ categories: ["vigila"] }, auth));
    expect(badCategory.status).toBe(400);

    const big = await POST(new NextRequest("http://localhost/api/internal/analytics/retention", {
      method: "POST",
      headers: { "content-type": "application/json", ...auth },
      body: "x".repeat(16 * 1024 + 1),
    }));
    expect(big.status).toBe(413);
  });

  it("runs dry_run and returns non-PII summary", async () => {
    const { POST } = await import("../route");
    const { runAnalyticsRetention } = await import("../../../../../../../lib/analytics-retention-db");
    vi.mocked(runAnalyticsRetention).mockResolvedValue({
      ok: true,
      mode: "dry_run",
      dryRun: true,
      batchSize: 100,
      maxBatches: 1,
      durationMs: 5,
      results: { search_log: { eligible: 3, affected: 0, batches: 0 } },
      totals: { eligible: 3, affected: 0, batches: 0 },
    });

    const res = await POST(req({ mode: "dry_run", categories: ["search_log"] }, { authorization: "Bearer retention-secret" }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.dryRun).toBe(true);
    expect(body.totals).toEqual({ eligible: 3, affected: 0, batches: 0 });
    expect(runAnalyticsRetention).toHaveBeenCalledWith({
      mode: "dry_run",
      categories: ["search_log"],
      batchSize: 100,
      maxBatches: 1,
    });
  });

  it("maps already_running and partial_failure", async () => {
    process.env.ANALYTICS_RETENTION_EXECUTE_ENABLED = "1";
    const { POST } = await import("../route");
    const { runAnalyticsRetention } = await import("../../../../../../../lib/analytics-retention-db");

    vi.mocked(runAnalyticsRetention).mockResolvedValueOnce({
      ok: false,
      mode: "execute",
      dryRun: false,
      batchSize: 100,
      maxBatches: 1,
      durationMs: 1,
      results: {},
      totals: { eligible: 0, affected: 0, batches: 0 },
      error: "already_running",
    });
    let res = await POST(req({ mode: "execute" }, { authorization: "Bearer retention-secret" }));
    expect(res.status).toBe(409);

    vi.mocked(runAnalyticsRetention).mockResolvedValueOnce({
      ok: false,
      mode: "execute",
      dryRun: false,
      batchSize: 100,
      maxBatches: 1,
      durationMs: 1,
      results: { identity_map: { eligible: 1, affected: 1, batches: 1 } },
      totals: { eligible: 1, affected: 1, batches: 1 },
      error: "partial_failure",
    });
    res = await POST(req({ mode: "execute" }, { authorization: "Bearer retention-secret" }));
    expect(res.status).toBe(500);
  });
});
