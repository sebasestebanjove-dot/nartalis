import { describe, expect, it, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("../../../../../../lib/vigila-subscription-db", () => ({
  unsubscribeAllManageByToken: vi.fn(),
}));
vi.mock("../../../../../../lib/vigila-metrics", () => ({
  incrementVigilaMetric: vi.fn(),
}));
import { unsubscribeAllManageByToken } from "../../../../../../lib/vigila-subscription-db";
import { incrementVigilaMetric } from "../../../../../../lib/vigila-metrics";
import { POST } from "../route";
import { _resetRateLimitForTests } from "../../../../../../lib/vigila-subscription";

const mocked = vi.mocked(unsubscribeAllManageByToken);
const mockedMetric = vi.mocked(incrementVigilaMetric);
const token = Buffer.alloc(32, 7).toString("base64url");

function req(body: unknown, ip = "1.1.1.1") {
  return new NextRequest("http://localhost/api/vigila/manage/unsubscribe-all", {
    method: "POST",
    headers: { "content-type": "application/json", "x-real-ip": ip },
    body: JSON.stringify(body),
  });
}

describe("POST /api/vigila/manage/unsubscribe-all", () => {
  beforeEach(() => { vi.clearAllMocks(); _resetRateLimitForTests(); });

  it("token invalido devuelve 200 generico", async () => {
    const r = await POST(req({ token: "bad" }));
    expect(r.status).toBe(200);
    expect(mocked).not.toHaveBeenCalled();
  });

  it("transicion real incrementa metricas", async () => {
    mocked.mockResolvedValue({ ok: true, found: true, transitionedCount: 2, originCounts: [{ originCode: "farmacia-001", count: 2 }] });
    const r = await POST(req({ token }));
    expect(r.status).toBe(200);
    expect(mockedMetric).toHaveBeenCalledWith({ eventName: "unsubscribe_all_success", originCode: "farmacia-001" });
    expect(mockedMetric).toHaveBeenCalledWith({ eventName: "unsubscribe_subscription_total", originCode: "farmacia-001", amount: 2 });
  });
});
