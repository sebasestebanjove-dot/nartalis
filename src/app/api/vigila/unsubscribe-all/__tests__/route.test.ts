import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("../../../../../lib/vigila-subscription-db", () => ({
  unsubscribeAllByToken: vi.fn(),
}));

vi.mock("../../../../../lib/vigila-mailer", () => ({
  sendVigilaEmail: vi.fn(),
}));
vi.mock("../../../../../lib/vigila-metrics", () => ({
  incrementVigilaMetric: vi.fn(),
}));

import { unsubscribeAllByToken } from "../../../../../lib/vigila-subscription-db";
import { sendVigilaEmail } from "../../../../../lib/vigila-mailer";
import { incrementVigilaMetric } from "../../../../../lib/vigila-metrics";
import { POST } from "../route";
import { _resetRateLimitForTests, generateActionToken } from "../../../../../lib/vigila-subscription";

const unsubscribeAllByTokenMock = vi.mocked(unsubscribeAllByToken);
const sendVigilaEmailMock = vi.mocked(sendVigilaEmail);
const mockedMetric = vi.mocked(incrementVigilaMetric);

function makeReq(token: unknown, headers?: Record<string, string>, withQueryToken = false) {
  const url = withQueryToken && typeof token === "string"
    ? "http://localhost/api/vigila/unsubscribe-all?token=" + encodeURIComponent(token)
    : "http://localhost/api/vigila/unsubscribe-all";
  return new NextRequest(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...(headers || {}) },
    body: JSON.stringify({ token }),
  });
}

describe("POST /api/vigila/unsubscribe-all", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _resetRateLimitForTests();
    process.env.NODE_ENV = "development";
    process.env.VIGILA_PUBLIC_BASE_URL = "https://nartalis.com";
    process.env.RESEND_API_KEY = "re_test";
    process.env.EMAIL_FROM_VIGILA = "Nartalis <avisos@nartalis.com>";
    delete process.env.VERCEL_ENV;
    delete process.env.VIGILA_EMAIL_SEND_ENABLED;
  });

  it("token válido con transición real => baja DB y envía 1 correo resumen", async () => {
    process.env.VIGILA_EMAIL_SEND_ENABLED = "1";
    unsubscribeAllByTokenMock.mockResolvedValue({
      ok: true, found: true, transitionedCount: 2, subscriberId: "subr-1",
      emailNormalized: "a@b.com", maxUnsubscribedAt: "2026-01-01T00:00:00.000Z",
      originCounts: [{ originCode: "farmacia-001", count: 2 }],
    });
    sendVigilaEmailMock.mockResolvedValue({ ok: true, id: "email-1" });

    const token = generateActionToken();
    const res = await POST(makeReq(token));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.status).toBe("unsubscribed_all");
    expect(unsubscribeAllByTokenMock).toHaveBeenCalledTimes(1);
    expect(sendVigilaEmailMock).toHaveBeenCalledTimes(1);
    expect(sendVigilaEmailMock.mock.calls[0]?.[0]).toMatchObject({
      to: "a@b.com",
      idempotencyKey: "vigila-unsubscribe-all:subr-1:2026-01-01T00:00:00.000Z",
    });
    expect(sendVigilaEmailMock.mock.calls[0]?.[0]?.content?.text).not.toContain("token=");
    expect(mockedMetric).toHaveBeenCalledWith({ eventName: "unsubscribe_all_success", originCode: "farmacia-001" });
    expect(mockedMetric).toHaveBeenCalledWith({ eventName: "unsubscribe_subscription_total", originCode: "farmacia-001", amount: 2 });
  });

  it("baja total con varios origenes reparte conteos reales sin mixto", async () => {
    process.env.VIGILA_EMAIL_SEND_ENABLED = "1";
    unsubscribeAllByTokenMock.mockResolvedValue({
      ok: true, found: true, transitionedCount: 3, subscriberId: "subr-1",
      emailNormalized: "a@b.com", maxUnsubscribedAt: "2026-01-01T00:00:00.000Z",
      originCounts: [{ originCode: "directo", count: 1 }, { originCode: "farmacia-001", count: 2 }],
    });
    sendVigilaEmailMock.mockResolvedValue({ ok: true, id: "email-1" });

    const res = await POST(makeReq(generateActionToken()));
    expect(res.status).toBe(200);
    expect(mockedMetric).toHaveBeenCalledWith({ eventName: "unsubscribe_all_success", originCode: "directo" });
    expect(mockedMetric).toHaveBeenCalledWith({ eventName: "unsubscribe_subscription_total", originCode: "directo", amount: 1 });
    expect(mockedMetric).toHaveBeenCalledWith({ eventName: "unsubscribe_subscription_total", originCode: "farmacia-001", amount: 2 });
    const metricCalls = mockedMetric.mock.calls.map((c) => c[0] as { eventName: string; originCode?: string; amount?: number; cn?: string; page?: string });
    expect(metricCalls.some((c) => c.originCode === "mixto")).toBe(false);
  });

  it("repetición / transitionedCount=0 => no envía correo", async () => {
    process.env.VIGILA_EMAIL_SEND_ENABLED = "1";
    unsubscribeAllByTokenMock.mockResolvedValue({ ok: true, found: true, transitionedCount: 0, subscriberId: "subr-1", originCounts: [] });
    const res = await POST(makeReq(generateActionToken()));
    expect(res.status).toBe(200);
    expect(sendVigilaEmailMock).not.toHaveBeenCalled();
    expect(mockedMetric).not.toHaveBeenCalled();
  });

  it("token inválido => respuesta genǸrica y no DB", async () => {
    const res = await POST(makeReq("bad"));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body).toEqual({
      ok: true,
      status: "unsubscribed_all",
      message: "Si el enlace es válido, se darán de baja todos los avisos de Nartalis-Vigila asociados a ese correo.",
    });
    expect(unsubscribeAllByTokenMock).not.toHaveBeenCalled();
    expect(sendVigilaEmailMock).not.toHaveBeenCalled();
  });

  it("token en query no se acepta", async () => {
    const token = generateActionToken();
    const res = await POST(makeReq(token, undefined, true));
    expect(res.status).toBe(200);
    expect(unsubscribeAllByTokenMock).not.toHaveBeenCalled();
  });

  it("gate apagado => aplica baja DB pero no envía Resend", async () => {
    unsubscribeAllByTokenMock.mockResolvedValue({
      ok: true, found: true, transitionedCount: 1, subscriberId: "subr-1",
      emailNormalized: "a@b.com", maxUnsubscribedAt: "2026-01-01T00:00:00.000Z", originCounts: [{ originCode: "farmacia-001", count: 1 }],
    });
    const res = await POST(makeReq(generateActionToken()));
    expect(res.status).toBe(200);
    expect(unsubscribeAllByTokenMock).toHaveBeenCalledTimes(1);
    expect(sendVigilaEmailMock).not.toHaveBeenCalled();
  });

  it("fallo Resend no revierte la respuesta", async () => {
    process.env.VIGILA_EMAIL_SEND_ENABLED = "1";
    unsubscribeAllByTokenMock.mockResolvedValue({
      ok: true, found: true, transitionedCount: 1, subscriberId: "subr-1",
      emailNormalized: "a@b.com", maxUnsubscribedAt: "2026-01-01T00:00:00.000Z", originCounts: [{ originCode: "directo", count: 1 }],
    });
    sendVigilaEmailMock.mockResolvedValue({ ok: false, reason: "provider_error" });
    const res = await POST(makeReq(generateActionToken()));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.status).toBe("unsubscribed_all");
  });

  it("rate limit responde 429", async () => {
    const headers = { "x-real-ip": "203.0.113.10" };
    for (let i = 0; i < 10; i++) {
      unsubscribeAllByTokenMock.mockResolvedValue({ ok: true, found: false, transitionedCount: 0, originCounts: [] });
      const res = await POST(makeReq(generateActionToken(), headers));
      expect(res.status).toBe(200);
    }
    const blocked = await POST(makeReq(generateActionToken(), headers));
    expect(blocked.status).toBe(429);
  });
});
