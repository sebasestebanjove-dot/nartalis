import { describe, expect, it, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("../../../../../lib/vigila-subscription-db", () => ({
  confirmSubscriptionByToken: vi.fn(),
  getSubscriptionForConfirm: vi.fn(),
}));
vi.mock("../../../../../lib/suministro", () => ({
  getProblemsForCns: vi.fn(),
}));

import { confirmSubscriptionByToken, getSubscriptionForConfirm } from "../../../../../lib/vigila-subscription-db";
import { getProblemsForCns } from "../../../../../lib/suministro";
import { POST } from "../route";
import { _resetRateLimitForTests } from "../../../../../lib/vigila-subscription";

const mockedConfirm = vi.mocked(confirmSubscriptionByToken);
const mockedGetSub = vi.mocked(getSubscriptionForConfirm);
const mockedSupply = vi.mocked(getProblemsForCns);

function req(body: unknown) {
  return new NextRequest("http://localhost/api/vigila/confirm", {
    method: "POST",
    headers: { "content-type": "application/json", "x-real-ip": "1.1.1.1" },
    body: JSON.stringify(body),
  });
}

const token = Buffer.alloc(32, 7).toString("base64url");

describe("POST /api/vigila/confirm", () => {
  beforeEach(() => { vi.clearAllMocks(); _resetRateLimitForTests(); });

  it("rechaza token inválido", async () => {
    const r = await POST(req({ token: "bad" }));
    expect(r.status).toBe(400);
  });

  it("rechaza token inexistente", async () => {
    mockedGetSub.mockResolvedValue(null);
    const r = await POST(req({ token }));
    expect(r.status).toBe(400);
  });

  it("rechaza baseline stale/no comprobable", async () => {
    mockedGetSub.mockResolvedValue({ id: "s1", status: "pending_confirmation", cn: "712729" } as unknown as Awaited<ReturnType<typeof getSubscriptionForConfirm>>);
    mockedSupply.mockResolvedValue({ status: { ok: true, stale: true, syncedAt: "2026-01-01T00:00:00Z", snapshot: { syncedAtMs: Date.now() - 1000 } }, results: { "712729": [] } } as unknown as Awaited<ReturnType<typeof getProblemsForCns>>);
    const r = await POST(req({ token }));
    expect(r.status).toBe(503);
    expect(mockedConfirm).not.toHaveBeenCalled();
  });

  it("confirma cuando baseline fresco", async () => {
    mockedGetSub.mockResolvedValue({ id: "s1", status: "pending_confirmation", cn: "712729" } as unknown as Awaited<ReturnType<typeof getSubscriptionForConfirm>>);
    mockedSupply.mockResolvedValue({ status: { ok: true, stale: false, syncedAt: "2026-01-01T00:00:00Z", snapshot: { syncedAtMs: Date.now() - 1000 } }, results: { "712729": [] } } as unknown as Awaited<ReturnType<typeof getProblemsForCns>>);
    mockedConfirm.mockResolvedValue({ ok: true, status: "active", idempotent: false } as unknown as Awaited<ReturnType<typeof confirmSubscriptionByToken>>);
    const r = await POST(req({ token }));
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body.ok).toBe(true);
  });
});
