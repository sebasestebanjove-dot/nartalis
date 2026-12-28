import { describe, expect, it, vi, beforeEach } from "vitest";

const { requireAdminMock, queryMock } = vi.hoisted(() => ({
  requireAdminMock: vi.fn(),
  queryMock: vi.fn(),
}));

vi.mock("../../../../../lib/admin", () => ({
  requireAdminOrVigilaPreview: requireAdminMock,
  adminUnauthorized: (reason: string) => reason === "forbidden" ? { error: "forbidden", status: 403 } : { error: "unauthorized", status: 401 },
}));
vi.mock("../../../../../lib/db", () => ({ sql: { query: queryMock } }));

import { GET } from "../route";

describe("GET /api/admin/vigila-metrics", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("401 sin sesión", async () => {
    requireAdminMock.mockResolvedValue({ ok: false, reason: "unauthorized" });
    const r = await GET();
    expect(r.status).toBe(401);
  });

  it("403 no admin", async () => {
    requireAdminMock.mockResolvedValue({ ok: false, reason: "forbidden" });
    const r = await GET();
    expect(r.status).toBe(403);
  });

  it("200 admin con agregados sin PII", async () => {
    requireAdminMock.mockResolvedValue({ ok: true, user: { id: "u1", role: "ADMIN" } });
    queryMock
      .mockResolvedValueOnce([{ event_name: "page_view", page: "/", origin_code: "directo", cn: "", total: 2 }])
      .mockResolvedValueOnce([{ event_name: "search_executed", page: "", origin_code: "farmacia-001", cn: "", total: 3 }])
      .mockResolvedValueOnce([{ event_name: "cn_selected", page: "", origin_code: "farmacia-001", cn: "712729", total: 1 }])
      .mockResolvedValueOnce([{ event_name: "subscribe_pending_started", page: "", origin_code: "farmacia-001", cn: "", total: 1 }])
      .mockResolvedValueOnce([{ active: 5, pending: 2, unsubscribed: 1 }])
      .mockResolvedValueOnce([{ sent: 4, failed: 1, suppressed: 0, pending: 0, sending: 0 }])
      .mockResolvedValueOnce([{ cn: "712729", med_name: "Med", presentation_name: "Cap", active_subscriptions: 5 }]);

    const r = await GET();
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body.ok).toBe(true);
    expect(body.blocks.today.visits.total).toBe(2);
    expect(body.alerts.bounced.available).toBe(false);
    const text = JSON.stringify(body).toLowerCase();
    expect(text).not.toContain('"email"');
    expect(text).not.toContain('"query"');
    expect(text).not.toContain('"ip"');
    expect(text).not.toContain("visitor");
  });
});
