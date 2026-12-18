import { describe, expect, it, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("../../../../../lib/vigila-subscription-db", () => ({
  upsertPendingSubscription: vi.fn(),
  invalidateConfirmTokenByValue: vi.fn(),
}));
vi.mock("../../../../../lib/vigila-mailer", () => ({
  sendVigilaEmail: vi.fn(),
}));
import { upsertPendingSubscription, invalidateConfirmTokenByValue } from "../../../../../lib/vigila-subscription-db";
import { sendVigilaEmail } from "../../../../../lib/vigila-mailer";
import { POST } from "../route";
import { _resetRateLimitForTests } from "../../../../../lib/vigila-subscription";

const mockedUpsert = vi.mocked(upsertPendingSubscription);
const mockedSend = vi.mocked(sendVigilaEmail);
const mockedInvalidate = vi.mocked(invalidateConfirmTokenByValue);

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
    _resetRateLimitForTests();
    process.env.NODE_ENV = "test";
    delete process.env.VIGILA_EMAIL_SEND_ENABLED;
    delete process.env.RESEND_API_KEY;
    delete process.env.EMAIL_FROM_VIGILA;
    delete process.env.VIGILA_PUBLIC_BASE_URL;
  });

  it("rechaza correo inválido", async () => {
    const r = await POST(req({ ...validBody, email: "nope" }));
    expect(r.status).toBe(400);
  });

  it("rechaza sin consentimiento", async () => {
    const r = await POST(req({ ...validBody, consent: false }));
    expect(r.status).toBe(400);
  });

  it("honeypot devuelve 200 genérico sin DB ni envío", async () => {
    const r = await POST(req({ ...validBody, website: "spam" }));
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body.message).toContain("Si la solicitud es válida");
    expect(mockedUpsert).not.toHaveBeenCalled();
    expect(mockedSend).not.toHaveBeenCalled();
  });

  it("producción: gate faltante devuelve 503 antes de DB", async () => {
    process.env.NODE_ENV = "production";
    const r = await POST(req(validBody));
    expect(r.status).toBe(503);
    expect(mockedUpsert).not.toHaveBeenCalled();
  });

  it("local/preview con envío deshabilitado: 200 genérico sin DB", async () => {
    process.env.NODE_ENV = "development";
    const r = await POST(req(validBody));
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body.debugSent).toBeUndefined();
    expect(mockedUpsert).not.toHaveBeenCalled();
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

  it("CIMA caída devuelve 503", async () => {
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

  it("envío habilitado + comerc true + Resend ok => 200 genérico", async () => {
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
    expect(body.message).toContain("Si la solicitud es válida");
    expect(body.debugSent).toBeUndefined();
    expect(mockedSend).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });

  it("Resend falla => 503 sin filtrar y NO invalida token confirmación", async () => {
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

  it("rate limit devuelve 429", async () => {
    process.env.NODE_ENV = "development";
    let last: Response | null = null;
    for (let i = 0; i < 6; i++) {
      last = await POST(req(validBody, "9.9.9.9"));
    }
    expect(last?.status).toBe(429);
  });
});
