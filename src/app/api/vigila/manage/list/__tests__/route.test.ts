import { describe, expect, it, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("../../../../../../lib/vigila-subscription-db", () => ({
  listManageSubscriptionsByToken: vi.fn(),
}));
import { listManageSubscriptionsByToken } from "../../../../../../lib/vigila-subscription-db";
import { POST } from "../route";
import { _resetRateLimitForTests } from "../../../../../../lib/vigila-subscription";

const mocked = vi.mocked(listManageSubscriptionsByToken);
const token = Buffer.alloc(32, 7).toString("base64url");

function req(body: unknown, ip = "1.1.1.1") {
  return new NextRequest("http://localhost/api/vigila/manage/list", {
    method: "POST",
    headers: { "content-type": "application/json", "x-real-ip": ip },
    body: JSON.stringify(body),
  });
}

describe("POST /api/vigila/manage/list", () => {
  beforeEach(() => { vi.clearAllMocks(); _resetRateLimitForTests(); });

  it("rechaza token invalido", async () => {
    const r = await POST(req({ token: "bad" }));
    expect(r.status).toBe(400);
  });

  it("token no valido/caducado devuelve error generico", async () => {
    mocked.mockResolvedValue({ ok: false, reason: "invalid_or_expired" });
    const r = await POST(req({ token }));
    expect(r.status).toBe(400);
    const body = await r.json();
    expect(body.error).toBe("invalid_or_expired");
  });

  it("devuelve lista enmascarada sin email completo", async () => {
    mocked.mockResolvedValue({
      ok: true,
      emailMasked: "a***@b***.com",
      emailConfirmedAt: "2026-01-01T00:00:00Z",
      subscriptions: [{ id: "s1", cn: "712729", nregistro: "51347", med_name: "Med", presentation_name: "Pres", lab_name: "Lab", status: "active", consent_at: "2026-01-01T00:00:00Z", confirmed_at: "2026-01-01T00:00:00Z", unsubscribed_at: null, created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" }],
    } as Awaited<ReturnType<typeof listManageSubscriptionsByToken>>);
    const r = await POST(req({ token }));
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body.ok).toBe(true);
    expect(body.emailMasked).toBe("a***@b***.com");
    expect(JSON.stringify(body)).not.toContain("user@");
    expect(body.subscriptions[0]).toMatchObject({ cn: "712729", medName: "Med", status: "active" });
  });
});
