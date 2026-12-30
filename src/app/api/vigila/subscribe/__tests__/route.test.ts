import { describe, expect, it, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("../../../../../lib/vigila-subscription-db", () => ({
  upsertPendingSubscription: vi.fn(),
  invalidateConfirmTokenByValue: vi.fn(),
  createManageTokenForSubscription: vi.fn(),
}));
vi.mock("../../../../../lib/vigila-mailer", () => ({
  sendVigilaEmail: vi.fn(),
}));
vi.mock("../../../../../lib/vigila-metrics", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../../../lib/vigila-metrics")>();
  return { ...actual, incrementVigilaMetric: vi.fn() };
});
import { upsertPendingSubscription, invalidateConfirmTokenByValue, createManageTokenForSubscription } from "../../../../../lib/vigila-subscription-db";
import { sendVigilaEmail } from "../../../../../lib/vigila-mailer";
import { incrementVigilaMetric } from "../../../../../lib/vigila-metrics";
import { POST } from "../route";
import { _resetRateLimitForTests } from "../../../../../lib/vigila-subscription";

const mockedUpsert = vi.mocked(upsertPendingSubscription);
const mockedSend = vi.mocked(sendVigilaEmail);
const mockedInvalidate = vi.mocked(invalidateConfirmTokenByValue);
const mockedMetric = vi.mocked(incrementVigilaMetric);
const mockedManage = vi.mocked(createManageTokenForSubscription);

function req(body: unknown, ip = "1.2.3.4") {
  return new NextRequest("http://localhost/api/vigila/subscribe", {
    method: "POST",
    headers: { "content-type": "application/json", "x-real-ip": ip },
    body: JSON.stringify(body),
  });
}

const validBody = { cn: "712729", nregistro: "51347", email: "a@b.com", consent: true };

describe("POST /api/vigila/subscribe", () => {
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

  it("rechaza correo invalido", async () => {
    const r = await POST(req({ ...validBody, email: "nope" }));
    expect(r.status).toBe(400);
  });

  it("rechaza sin consentimiento", async () => {
    const r = await POST(req({ ...validBody, consent: false }));
    expect(r.status).toBe(400);
  });

  it("honeypot devuelve 200 generico sin DB ni envio", async () => {
    const r = await POST(req({ ...validBody, website: "spam" }));
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body.message).toContain("Si la solicitud es v");
    expect(mockedUpsert).not.toHaveBeenCalled();
    expect(mockedSend).not.toHaveBeenCalled();
  });

  it("produccion real sin VERCEL_ENV y envio apagado: 503 antes de DB/CIMA/Resend", async () => {
    process.env.NODE_ENV = "production";
    delete process.env.VERCEL_ENV;
    process.env.VIGILA_EMAIL_SEND_ENABLED = "0";
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const r = await POST(req(validBody));
    expect(r.status).toBe(503);
    const body = await r.json();
    expect(body.error).toBe("email_not_configured");
    expect(mockedUpsert).not.toHaveBeenCalled();
    expect(mockedSend).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("produccion real VERCEL_ENV=production y envio apagado: 503 antes de DB/CIMA/Resend", async () => {
    process.env.NODE_ENV = "production";
    process.env.VERCEL_ENV = "production";
    process.env.VIGILA_EMAIL_SEND_ENABLED = "0";
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const r = await POST(req(validBody));
    expect(r.status).toBe(503);
    const body = await r.json();
    expect(body.error).toBe("email_not_configured");
    expect(mockedUpsert).not.toHaveBeenCalled();
    expect(mockedSend).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("preview Vercel (NODE_ENV=production, VERCEL_ENV=preview) con envio apagado: 200 generico sin CIMA/DB/Resend", async () => {
    process.env.NODE_ENV = "production";
    process.env.VERCEL_ENV = "preview";
    process.env.VIGILA_EMAIL_SEND_ENABLED = "0";
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const r = await POST(req(validBody));
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body.ok).toBe(true);
    expect(body.message).toContain("Si la solicitud es v");
    expect(mockedUpsert).not.toHaveBeenCalled();
    expect(mockedSend).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("local/development con envio deshabilitado: 200 generico sin DB", async () => {
    process.env.NODE_ENV = "development";
    delete process.env.VERCEL_ENV;
    const r = await POST(req(validBody));
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body.debugSent).toBeUndefined();
    expect(mockedUpsert).not.toHaveBeenCalled();
    expect(mockedMetric).not.toHaveBeenCalled();
  });

  it("rechaza comerc false", async () => {
    process.env.NODE_ENV = "development";
    process.env.VIGILA_EMAIL_SEND_ENABLED = "1";
    process.env.VIGILA_PUBLIC_BASE_URL = "http://localhost:3011";
    process.env.EMAIL_FROM_VIGILA = "Nartalis <avisos@nartalis.com>";
    process.env.RESEND_API_KEY = "test";
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ nombre: "Med", labtitular: "Lab", presentaciones: [{ cn: "712729", nombre: "P", comerc: false }] }) })));
    const r = await POST(req(validBody));
    expect(r.status).toBe(400);
    const body = await r.json();
    expect(body.error).toBe("not_commercialized");
    vi.unstubAllGlobals();
  });

  it("si ya esta activa devuelve mensaje claro y no envia correo", async () => {
    process.env.NODE_ENV = "development";
    process.env.VIGILA_EMAIL_SEND_ENABLED = "1";
    process.env.VIGILA_PUBLIC_BASE_URL = "http://localhost:3011";
    process.env.EMAIL_FROM_VIGILA = "Nartalis <avisos@nartalis.com>";
    process.env.RESEND_API_KEY = "test";
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ nombre: "Med", labtitular: "Lab", presentaciones: [{ cn: "712729", nombre: "P", comerc: true }] }) })));
    mockedUpsert.mockResolvedValue({ kind: "active", subscriptionId: "sub1" } as Awaited<ReturnType<typeof upsertPendingSubscription>>);
    const r = await POST(req(validBody));
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body.status).toBe("already_active");
    expect(body.message).toContain("ya está en tu seguimiento");
    expect(mockedSend).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("rechaza comerc null/undefined", async () => {
    process.env.NODE_ENV = "development";
    process.env.VIGILA_EMAIL_SEND_ENABLED = "1";
    process.env.VIGILA_PUBLIC_BASE_URL = "http://localhost:3011";
    process.env.EMAIL_FROM_VIGILA = "Nartalis <avisos@nartalis.com>";
    process.env.RESEND_API_KEY = "test";
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ nombre: "Med", labtitular: "Lab", presentaciones: [{ cn: "712729", nombre: "P" }] }) })));
    const r = await POST(req(validBody));
    expect(r.status).toBe(400);
    vi.unstubAllGlobals();
  });

  it("CIMA caida devuelve 503", async () => {
    process.env.NODE_ENV = "development";
    process.env.VIGILA_EMAIL_SEND_ENABLED = "1";
    process.env.VIGILA_PUBLIC_BASE_URL = "http://localhost:3011";
    process.env.EMAIL_FROM_VIGILA = "Nartalis <avisos@nartalis.com>";
    process.env.RESEND_API_KEY = "test";
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("down"); }));
    const r = await POST(req(validBody));
    expect(r.status).toBe(503);
    expect(mockedUpsert).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("envio habilitado + comerc true + Resend ok => 200 generico", async () => {
    process.env.NODE_ENV = "development";
    process.env.VIGILA_EMAIL_SEND_ENABLED = "1";
    process.env.VIGILA_PUBLIC_BASE_URL = "http://localhost:3011";
    process.env.EMAIL_FROM_VIGILA = "Nartalis <avisos@nartalis.com>";
    process.env.RESEND_API_KEY = "test";
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ nombre: "Med", labtitular: "Lab", presentaciones: [{ cn: "712729", nombre: "P", comerc: true }] }) })));
    const token = Buffer.alloc(32, 1).toString("base64url");
    const token2 = Buffer.alloc(32, 2).toString("base64url");
    mockedUpsert.mockResolvedValue({ kind: "pending_created", subscriptionId: "sub1", confirmToken: token, unsubscribeToken: token2 } as Awaited<ReturnType<typeof upsertPendingSubscription>>);
    mockedSend.mockResolvedValue({ ok: true, id: "x" });
    const r = await POST(req(validBody));
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body.message).toContain("Si la solicitud es v");
    expect(body.debugSent).toBeUndefined();
    expect(mockedSend).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });

  it("Resend falla => 503 sin filtrar y NO invalida token confirmacion", async () => {
    process.env.NODE_ENV = "development";
    process.env.VIGILA_EMAIL_SEND_ENABLED = "1";
    process.env.VIGILA_PUBLIC_BASE_URL = "http://localhost:3011";
    process.env.EMAIL_FROM_VIGILA = "Nartalis <avisos@nartalis.com>";
    process.env.RESEND_API_KEY = "test";
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ nombre: "Med", labtitular: "Lab", presentaciones: [{ cn: "712729", nombre: "P", comerc: true }] }) })));
    const token = Buffer.alloc(32, 1).toString("base64url");
    const token2 = Buffer.alloc(32, 2).toString("base64url");
    mockedUpsert.mockResolvedValue({ kind: "pending_created", subscriptionId: "sub1", confirmToken: token, unsubscribeToken: token2 } as Awaited<ReturnType<typeof upsertPendingSubscription>>);
    mockedSend.mockResolvedValue({ ok: false, reason: "send_failed" });
    const r = await POST(req(validBody));
    expect(r.status).toBe(503);
    const body = await r.json();
    expect(body.error).toBe("send_failed");
    expect(mockedInvalidate).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("origen permitido (allowlist compartida cliente/servidor) se acepta; no permitido cae a invalido", async () => {
    process.env.NODE_ENV = "development";
    process.env.VIGILA_EMAIL_SEND_ENABLED = "1";
    process.env.VIGILA_PUBLIC_BASE_URL = "http://localhost:3011";
    process.env.EMAIL_FROM_VIGILA = "Nartalis <avisos@nartalis.com>";
    process.env.RESEND_API_KEY = "test";
    process.env.NEXT_PUBLIC_VIGILA_METRICS_ORIGIN_ALLOWLIST = "farmacia-001,asociacion-001";
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ nombre: "Med", labtitular: "Lab", presentaciones: [{ cn: "712729", nombre: "P", comerc: true }] }) })));
    const token = Buffer.alloc(32, 1).toString("base64url");
    const token2 = Buffer.alloc(32, 2).toString("base64url");
    mockedUpsert.mockResolvedValue({ kind: "pending_created", subscriptionId: "sub1", confirmToken: token, unsubscribeToken: token2 } as Awaited<ReturnType<typeof upsertPendingSubscription>>);
    mockedSend.mockResolvedValue({ ok: true, id: "x" });

    const r1 = await POST(req({ ...validBody, origin: "farmacia-001" }, "2.2.2.2"));
    expect(r1.status).toBe(200);
    expect(mockedUpsert.mock.calls[0]?.[0]).toMatchObject({ originCode: "farmacia-001" });
    expect(mockedMetric).toHaveBeenCalledWith({ eventName: "subscribe_pending_started", originCode: "farmacia-001" });

    vi.clearAllMocks();
    mockedManage.mockResolvedValue({ token: "manage-token", tokenId: "mt1", expiresAt: new Date("2026-04-01T00:00:00Z") } as never);
    const token3 = Buffer.alloc(32, 3).toString("base64url");
    const token4 = Buffer.alloc(32, 4).toString("base64url");
    mockedUpsert.mockResolvedValue({ kind: "pending_created", subscriptionId: "sub2", confirmToken: token3, unsubscribeToken: token4 } as Awaited<ReturnType<typeof upsertPendingSubscription>>);
    mockedSend.mockResolvedValue({ ok: true, id: "x2" });
    const r2 = await POST(req({ ...validBody, origin: "farmacia-999" }, "3.3.3.3"));
    expect(r2.status).toBe(200);
    expect(mockedUpsert.mock.calls[0]?.[0]).toMatchObject({ originCode: "invalido" });
    expect(mockedMetric).toHaveBeenCalledWith({ eventName: "subscribe_pending_started", originCode: "invalido" });
    delete process.env.NEXT_PUBLIC_VIGILA_METRICS_ORIGIN_ALLOWLIST;
    vi.unstubAllGlobals();
  });

  it("rate limit devuelve 429", async () => {
    process.env.NODE_ENV = "development";
    let last: Response | null = null;
    for (let i = 0; i < 6; i++) {
      last = await POST(req(validBody, "9.9.9.9"));
    }
    expect(last?.status).toBe(429);
  });
});
