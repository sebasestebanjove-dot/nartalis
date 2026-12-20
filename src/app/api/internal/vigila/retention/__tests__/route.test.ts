import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const runVigilaRetention = vi.fn();

vi.mock("../../../../../../lib/vigila-retention-db", () => ({
  runVigilaRetention: (...args: unknown[]) => runVigilaRetention(...args),
}));

function req(body?: unknown, headers?: Record<string, string>, url = "http://localhost/api/internal/vigila/retention") {
  return new NextRequest(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...(headers || {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe("POST /api/internal/vigila/retention", () => {
  const prev = { ...process.env };

  beforeEach(() => {
    vi.resetModules();
    runVigilaRetention.mockReset();
    process.env = { ...prev };
    delete process.env.VERCEL_ENV;
    process.env.VIGILA_RETENTION_SECRET = "retention-secret";
    delete process.env.VIGILA_RETENTION_EXECUTE_ENABLED;
  });

  afterEach(() => {
    process.env = { ...prev };
  });

  it("rejects query secret", async () => {
    const { POST } = await import("../route");
    const res = await POST(req({}, { authorization: "Bearer retention-secret" }, "http://localhost/api/internal/vigila/retention?secret=x"));
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe("unauthorized");
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("returns 503 config_missing when secret missing and 401 when auth invalid", async () => {
    delete process.env.VIGILA_RETENTION_SECRET;
    let mod = await import("../route");
    let res = await mod.POST(req({}));
    expect(res.status).toBe(503);
    await expect(res.json()).resolves.toMatchObject({ ok: false, error: "config_missing" });

    vi.resetModules();
    process.env.VIGILA_RETENTION_SECRET = "retention-secret";
    mod = await import("../route");
    res = await mod.POST(req({}, { authorization: "Bearer wrong" }));
    expect(res.status).toBe(401);
    await expect(res.json()).resolves.toMatchObject({ ok: false, error: "unauthorized" });
  });

  it("returns 403 disabled_in_environment in preview even with valid auth", async () => {
    process.env.VERCEL_ENV = "preview";
    const { POST } = await import("../route");
    const res = await POST(req({}, { authorization: "Bearer retention-secret" }));
    expect(res.status).toBe(403);
    await expect(res.json()).resolves.toMatchObject({ ok: false, error: "disabled_in_environment" });
    expect(runVigilaRetention).not.toHaveBeenCalled();
  });

  it("rejects execute when flag is not enabled", async () => {
    const { POST } = await import("../route");
    const res = await POST(req({ mode: "execute" }, { authorization: "Bearer retention-secret" }));
    expect(res.status).toBe(403);
    await expect(res.json()).resolves.toMatchObject({ ok: false, error: "execute_disabled" });
    expect(runVigilaRetention).not.toHaveBeenCalled();
  });

  it("rejects invalid/unknown body fields and too-large body", async () => {
    const { POST } = await import("../route");
    const bad = await POST(req({ mode: "dry_run", reason: "x" }, { authorization: "Bearer retention-secret" }));
    expect(bad.status).toBe(400);
    await expect(bad.json()).resolves.toMatchObject({ ok: false, error: "invalid_request" });

    const big = new NextRequest("http://localhost/api/internal/vigila/retention", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer retention-secret" },
      body: "{" + " ".repeat(16 * 1024) + "}",
    });
    const res = await POST(big);
    expect(res.status).toBe(413);
    await expect(res.json()).resolves.toMatchObject({ ok: false, error: "payload_too_large" });
  });

  it("runs dry_run and returns non-sensitive summary with exact fields", async () => {
    runVigilaRetention.mockResolvedValue({
      ok: true,
      results: [{ category: "notifications", eligibleCount: 2, affectedCount: 0, protectedSkipped: 1, batchesRun: 0, hasMore: false }],
      totals: { eligible: 2, affected: 0, protectedSkipped: 1 },
    });
    const { POST } = await import("../route");
    const res = await POST(req({ mode: "dry_run", categories: ["notifications"], protectedCns: ["712729"] }, { authorization: "Bearer retention-secret" }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({
      ok: true,
      mode: "dry_run",
      dryRun: true,
      batchSize: 100,
      maxBatches: 1,
      protectedCnCount: 1,
      totals: { eligible: 2, affected: 0, protectedSkipped: 1 },
    });
    expect(typeof body.durationMs).toBe("number");
    expect(body).not.toHaveProperty("categories");
    expect(body).not.toHaveProperty("protectedCnsCount");
    const text = JSON.stringify(body);
    expect(text).not.toContain("712729");
    expect(text).not.toContain("email");
    expect(runVigilaRetention).toHaveBeenCalledWith(expect.objectContaining({ mode: "dry_run", protectedCns: ["712729"] }));
  });

  it("runs execute when enabled and returns 200 with dryRun false", async () => {
    process.env.VIGILA_RETENTION_EXECUTE_ENABLED = "1";
    runVigilaRetention.mockResolvedValue({
      ok: true,
      results: [],
      totals: { eligible: 0, affected: 0, protectedSkipped: 0 },
    });
    const { POST } = await import("../route");
    const res = await POST(req({ mode: "execute" }, { authorization: "Bearer retention-secret" }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ ok: true, mode: "execute", dryRun: false, maxBatches: 5 });
  });

  it("returns 409/500 with partial results when runner fails", async () => {
    process.env.VIGILA_RETENTION_EXECUTE_ENABLED = "1";
    runVigilaRetention.mockResolvedValue({
      ok: false,
      error: "already_running",
      results: [{ category: "notifications", eligibleCount: 2, affectedCount: 1, protectedSkipped: 0, batchesRun: 1, hasMore: true }],
      totals: { eligible: 2, affected: 1, protectedSkipped: 0 },
    });
    let mod = await import("../route");
    let res = await mod.POST(req({ mode: "execute" }, { authorization: "Bearer retention-secret" }));
    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toMatchObject({ ok: false, error: "already_running", totals: { affected: 1 } });

    vi.resetModules();
    runVigilaRetention.mockReset();
    runVigilaRetention.mockResolvedValue({ ok: false, error: "internal_error", results: [], totals: { eligible: 0, affected: 0, protectedSkipped: 0 } });
    mod = await import("../route");
    res = await mod.POST(req({ mode: "dry_run" }, { authorization: "Bearer retention-secret" }));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toBe("internal_error");
    expect(JSON.stringify(body)).not.toContain("stack");
  });
});
