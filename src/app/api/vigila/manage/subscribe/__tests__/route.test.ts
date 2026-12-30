import { describe, expect, it, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("../../../../../../lib/vigila-subscription-db", () => ({
  activateSubscriptionFromManageToken: vi.fn(),
  getManageTokenContext: vi.fn(),
}));
vi.mock("../../../../../../lib/suministro", () => ({
  getProblemsForCns: vi.fn(),
}));
import { activateSubscriptionFromManageToken, getManageTokenContext } from "../../../../../../lib/vigila-subscription-db";
import { getProblemsForCns } from "../../../../../../lib/suministro";
import { POST } from "../route";
import { _resetRateLimitForTests } from "../../../../../../lib/vigila-subscription";

const mockedActivate = vi.mocked(activateSubscriptionFromManageToken);
const mockedCtx = vi.mocked(getManageTokenContext);
const mockedSupply = vi.mocked(getProblemsForCns);
const token = Buffer.alloc(32, 7).toString("base64url");

function req(body: unknown, ip = "1.1.1.1") {
  return new NextRequest("http://localhost/api/vigila/manage/subscribe", {
    method: "POST",
    headers: { "content-type": "application/json", "x-real-ip": ip },
    body: JSON.stringify(body),
  });
}

const valid = { token, cn: "712729", nregistro: "51347", consent: true };

describe("POST /api/vigila/manage/subscribe", () => {
  beforeEach(() => { vi.clearAllMocks(); _resetRateLimitForTests(); });

  it("rechaza token invalido", async () => {
    const r = await POST(req({ ...valid, token: "bad" }));
    expect(r.status).toBe(400);
  });

  it("rechaza sin consentimiento", async () => {
    const r = await POST(req({ ...valid, consent: false }));
    expect(r.status).toBe(400);
  });

  it("requiere email confirmado", async () => {
    mockedCtx.mockResolvedValue({ tokenId: "t1", subscriberId: "sub1", emailNormalized: "a@b.com", emailConfirmedAt: null });
    const r = await POST(req(valid));
    expect(r.status).toBe(403);
  });

  it("rechaza baseline no fresco", async () => {
    mockedCtx.mockResolvedValue({ tokenId: "t1", subscriberId: "sub1", emailNormalized: "a@b.com", emailConfirmedAt: "2026-01-01T00:00:00Z" });
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ nombre: "Med", labtitular: "Lab", presentaciones: [{ cn: "712729", nombre: "P", comerc: true }] }) })));
    mockedSupply.mockResolvedValue({ status: { ok: true, stale: true, syncedAt: "2026-01-01T00:00:00Z", snapshot: { syncedAtMs: Date.now() - 1000 } }, results: { "712729": [] } } as unknown as Awaited<ReturnType<typeof getProblemsForCns>>);
    const r = await POST(req(valid));
    expect(r.status).toBe(503);
    expect(mockedActivate).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("si ya estaba activa devuelve mensaje de seguimiento existente", async () => {
    mockedCtx.mockResolvedValue({ tokenId: "t1", subscriberId: "sub1", emailNormalized: "a@b.com", emailConfirmedAt: "2026-01-01T00:00:00Z" });
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ nombre: "Med", labtitular: "Lab", presentaciones: [{ cn: "712729", nombre: "P", comerc: true }] }) })));
    mockedSupply.mockResolvedValue({ status: { ok: true, stale: false, syncedAt: "2026-01-01T00:00:00Z", snapshot: { syncedAtMs: Date.now() - 1000 } }, results: { "712729": [] } } as unknown as Awaited<ReturnType<typeof getProblemsForCns>>);
    mockedActivate.mockResolvedValue({ ok: true, status: "active", subscriptionId: "s1", idempotent: true });
    const r = await POST(req(valid));
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body.status).toBe("already_active");
    expect(body.message).toContain("ya est? en tu seguimiento");
    vi.unstubAllGlobals();
  });

  it("activa con token manage valido y baseline fresco", async () => {
    mockedCtx.mockResolvedValue({ tokenId: "t1", subscriberId: "sub1", emailNormalized: "a@b.com", emailConfirmedAt: "2026-01-01T00:00:00Z" });
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ nombre: "Med", labtitular: "Lab", presentaciones: [{ cn: "712729", nombre: "P", comerc: true }] }) })));
    mockedSupply.mockResolvedValue({ status: { ok: true, stale: false, syncedAt: "2026-01-01T00:00:00Z", snapshot: { syncedAtMs: Date.now() - 1000 } }, results: { "712729": [] } } as unknown as Awaited<ReturnType<typeof getProblemsForCns>>);
    mockedActivate.mockResolvedValue({ ok: true, status: "active", subscriptionId: "s1", idempotent: false });
    const r = await POST(req(valid));
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body.ok).toBe(true);
    expect(mockedActivate).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});
