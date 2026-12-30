import { describe, expect, it, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("../../../../../lib/vigila-subscription-db", () => ({
  unsubscribeByToken: vi.fn(),
  createManageTokenForSubscription: vi.fn(),
}));
vi.mock("../../../../../lib/vigila-mailer", () => ({
  sendVigilaEmail: vi.fn(),
}));
vi.mock("../../../../../lib/vigila-metrics", () => ({
  incrementVigilaMetric: vi.fn(),
}));
import { unsubscribeByToken, createManageTokenForSubscription } from "../../../../../lib/vigila-subscription-db";
import { sendVigilaEmail } from "../../../../../lib/vigila-mailer";
import { incrementVigilaMetric } from "../../../../../lib/vigila-metrics";
import { POST } from "../route";
import { _resetRateLimitForTests } from "../../../../../lib/vigila-subscription";

const mockedUnsub = vi.mocked(unsubscribeByToken);
const mockedManage = vi.mocked(createManageTokenForSubscription);
const mockedSend = vi.mocked(sendVigilaEmail);
const mockedMetric = vi.mocked(incrementVigilaMetric);
const token = Buffer.alloc(32, 9).toString("base64url");

function req(body?: unknown, queryToken?: string, contentType = "application/json") {
  const url = new URL("http://localhost/api/vigila/unsubscribe");
  if (queryToken) url.searchParams.set("token", queryToken);
  return new NextRequest(url, {
    method: "POST",
    headers: { "content-type": contentType, "x-real-ip": "2.2.2.2" },
    body: body === undefined ? undefined : (contentType.includes("json") ? JSON.stringify(body) : (body as BodyInit)),
  });
}

describe("POST /api/vigila/unsubscribe", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedManage.mockResolvedValue({ token: "manage-token", tokenId: "mt1", expiresAt: new Date("2026-04-01T00:00:00Z") } as never);
    _resetRateLimitForTests();
    process.env.NODE_ENV = "test";
    delete process.env.VERCEL_ENV;
    delete process.env.VIGILA_EMAIL_SEND_ENABLED;
    delete process.env.RESEND_API_KEY;
    delete process.env.EMAIL_FROM_VIGILA;
    delete process.env.VIGILA_PUBLIC_BASE_URL;
  });

  it("token invalido devuelve 200 generico", async () => {
    const r = await POST(req({ token: "bad" }));
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body.ok).toBe(true);
    expect(mockedUnsub).not.toHaveBeenCalled();
    expect(mockedSend).not.toHaveBeenCalled();
  });

  it("token valido en body da de baja", async () => {
    mockedUnsub.mockResolvedValue({ ok: true, found: true, transitioned: false } as Awaited<ReturnType<typeof unsubscribeByToken>>);
    const r = await POST(req({ token }));
    expect(r.status).toBe(200);
    expect(mockedUnsub).toHaveBeenCalledWith(token);
  });

  it("acepta token en query (one-click)", async () => {
    mockedUnsub.mockResolvedValue({ ok: true, found: true, transitioned: false } as Awaited<ReturnType<typeof unsubscribeByToken>>);
    const r = await POST(req(undefined, token, "application/x-www-form-urlencoded"));
    expect(r.status).toBe(200);
    expect(mockedUnsub).toHaveBeenCalledWith(token);
  });

  it("mismatch query/body no filtra", async () => {
    const other = Buffer.alloc(32, 8).toString("base64url");
    const r = await POST(req({ token: other }, token));
    expect(r.status).toBe(200);
    expect(mockedUnsub).not.toHaveBeenCalled();
  });

  it("transicion real envia correo de baja una vez", async () => {
    process.env.VIGILA_EMAIL_SEND_ENABLED = "1";
    process.env.VIGILA_PUBLIC_BASE_URL = "http://localhost:3011";
    process.env.EMAIL_FROM_VIGILA = "Nartalis <avisos@nartalis.com>";
    process.env.RESEND_API_KEY = "test";
    mockedUnsub.mockResolvedValue({ ok: true, found: true, transitioned: true, originCode: "farmacia-001", subscription: { subscriptionId: "s1", emailNormalized: "a@b.com", medName: "Med", presentationName: "Pres 1", cn: "712729", labName: "Lab", unsubscribedAt: "2026-01-01T00:00:00Z" } } as Awaited<ReturnType<typeof unsubscribeByToken>>);
    mockedSend.mockResolvedValue({ ok: true, id: "x" });
    const r = await POST(req({ token }));
    expect(r.status).toBe(200);
    expect(mockedSend).toHaveBeenCalledOnce();
    const args = mockedSend.mock.calls[0]?.[0] as { to: string; content: { subject: string; text: string; headers: Record<string, string> }; idempotencyKey?: string };
    expect(args.to).toBe("a@b.com");
    expect(args.content.subject).toContain("Baja confirmada");
    expect(args.content.text).toContain("CN: 712729");
    expect(args.idempotencyKey).toBe("vigila-unsubscribe:712729:2026-01-01T00:00:00Z");
    expect(args.content.headers["List-Unsubscribe"]).toBeUndefined();
    expect(mockedMetric).toHaveBeenCalledWith({ eventName: "unsubscribe_success", originCode: "farmacia-001" });
    expect(mockedMetric).toHaveBeenCalledWith({ eventName: "unsubscribe_subscription_total", originCode: "farmacia-001", amount: 1 });
  });

  it("ya unsubscribed no envia correo", async () => {
    process.env.VIGILA_EMAIL_SEND_ENABLED = "1";
    process.env.VIGILA_PUBLIC_BASE_URL = "http://localhost:3011";
    process.env.EMAIL_FROM_VIGILA = "Nartalis <avisos@nartalis.com>";
    process.env.RESEND_API_KEY = "test";
    mockedUnsub.mockResolvedValue({ ok: true, found: true, transitioned: false } as Awaited<ReturnType<typeof unsubscribeByToken>>);
    const r = await POST(req({ token }));
    expect(r.status).toBe(200);
    expect(mockedSend).not.toHaveBeenCalled();
    expect(mockedMetric).not.toHaveBeenCalled();
  });

  it("token invalido no envia correo", async () => {
    process.env.VIGILA_EMAIL_SEND_ENABLED = "1";
    process.env.VIGILA_PUBLIC_BASE_URL = "http://localhost:3011";
    process.env.EMAIL_FROM_VIGILA = "Nartalis <avisos@nartalis.com>";
    process.env.RESEND_API_KEY = "test";
    mockedUnsub.mockResolvedValue({ ok: true, found: false, transitioned: false } as Awaited<ReturnType<typeof unsubscribeByToken>>);
    const r = await POST(req({ token }));
    expect(r.status).toBe(200);
    expect(mockedSend).not.toHaveBeenCalled();
  });

  it("one-click con transicion real envia correo", async () => {
    process.env.VIGILA_EMAIL_SEND_ENABLED = "1";
    process.env.VIGILA_PUBLIC_BASE_URL = "http://localhost:3011";
    process.env.EMAIL_FROM_VIGILA = "Nartalis <avisos@nartalis.com>";
    process.env.RESEND_API_KEY = "test";
    mockedUnsub.mockResolvedValue({ ok: true, found: true, transitioned: true, subscription: { subscriptionId: "s1", emailNormalized: "a@b.com", medName: "Med", presentationName: "Pres 1", cn: "712729", labName: null, unsubscribedAt: "2026-01-01T00:00:00Z" } } as Awaited<ReturnType<typeof unsubscribeByToken>>);
    mockedSend.mockResolvedValue({ ok: true, id: "x" });
    const r = await POST(req(undefined, token, "application/x-www-form-urlencoded"));
    expect(r.status).toBe(200);
    expect(mockedSend).toHaveBeenCalledOnce();
  });

  it("fallo Resend no revierte baja ni cambia respuesta generica", async () => {
    process.env.VIGILA_EMAIL_SEND_ENABLED = "1";
    process.env.VIGILA_PUBLIC_BASE_URL = "http://localhost:3011";
    process.env.EMAIL_FROM_VIGILA = "Nartalis <avisos@nartalis.com>";
    process.env.RESEND_API_KEY = "test";
    mockedUnsub.mockResolvedValue({ ok: true, found: true, transitioned: true, subscription: { subscriptionId: "s1", emailNormalized: "a@b.com", medName: "Med", presentationName: "Pres 1", cn: "712729", labName: null, unsubscribedAt: "2026-01-01T00:00:00Z" } } as Awaited<ReturnType<typeof unsubscribeByToken>>);
    mockedSend.mockResolvedValue({ ok: false, reason: "send_failed" });
    const r = await POST(req({ token }));
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body.ok).toBe(true);
    expect(body.message).toContain("Si el enlace es v");
  });

  it("envio apagado no llama Resend", async () => {
    process.env.NODE_ENV = "development";
    process.env.VIGILA_PUBLIC_BASE_URL = "http://localhost:3011";
    process.env.EMAIL_FROM_VIGILA = "Nartalis <avisos@nartalis.com>";
    process.env.RESEND_API_KEY = "test";
    mockedUnsub.mockResolvedValue({ ok: true, found: true, transitioned: true, subscription: { subscriptionId: "s1", emailNormalized: "a@b.com", medName: "Med", presentationName: "Pres 1", cn: "712729", labName: null, unsubscribedAt: "2026-01-01T00:00:00Z" } } as Awaited<ReturnType<typeof unsubscribeByToken>>);
    const r = await POST(req({ token }));
    expect(r.status).toBe(200);
    expect(mockedSend).not.toHaveBeenCalled();
  });

  it("preview Vercel (NODE_ENV=production, VERCEL_ENV=preview) con envio apagado: aplica baja sin Resend", async () => {
    process.env.NODE_ENV = "production";
    process.env.VERCEL_ENV = "preview";
    process.env.VIGILA_EMAIL_SEND_ENABLED = "0";
    process.env.VIGILA_PUBLIC_BASE_URL = "http://localhost:3011";
    process.env.EMAIL_FROM_VIGILA = "Nartalis <avisos@nartalis.com>";
    process.env.RESEND_API_KEY = "test";
    mockedUnsub.mockResolvedValue({ ok: true, found: true, transitioned: true, subscription: { subscriptionId: "s1", emailNormalized: "a@b.com", medName: "Med", presentationName: "Pres 1", cn: "712729", labName: null, unsubscribedAt: "2026-01-01T00:00:00Z" } } as Awaited<ReturnType<typeof unsubscribeByToken>>);
    const r = await POST(req({ token }));
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body.ok).toBe(true);
    expect(body.status).toBe("unsubscribed");
    expect(mockedUnsub).toHaveBeenCalledWith(token);
    expect(mockedSend).not.toHaveBeenCalled();
  });

  it("produccion real con envio apagado: aplica baja sin Resend", async () => {
    process.env.NODE_ENV = "production";
    process.env.VERCEL_ENV = "production";
    process.env.VIGILA_EMAIL_SEND_ENABLED = "0";
    process.env.VIGILA_PUBLIC_BASE_URL = "http://localhost:3011";
    process.env.EMAIL_FROM_VIGILA = "Nartalis <avisos@nartalis.com>";
    process.env.RESEND_API_KEY = "test";
    mockedUnsub.mockResolvedValue({ ok: true, found: true, transitioned: true, subscription: { subscriptionId: "s1", emailNormalized: "a@b.com", medName: "Med", presentationName: "Pres 1", cn: "712729", labName: null, unsubscribedAt: "2026-01-01T00:00:00Z" } } as Awaited<ReturnType<typeof unsubscribeByToken>>);
    const r = await POST(req({ token }));
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body.ok).toBe(true);
    expect(body.status).toBe("unsubscribed");
    expect(mockedUnsub).toHaveBeenCalledWith(token);
    expect(mockedSend).not.toHaveBeenCalled();
  });
});
