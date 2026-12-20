import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { createHmac } from "node:crypto";
import { sendVigilaEmail } from "../../../../../lib/vigila-mailer";

vi.mock("../../../../../lib/vigila-mailer", () => ({
  sendVigilaEmail: vi.fn(async () => ({ ok: true, id: "email_1" })),
}));

const mockedSend = vi.mocked(sendVigilaEmail);
const SECRET = "whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw";

function basePayload(overrides?: Record<string, unknown>) {
  const base = {
    type: "inbox.email.received",
    created_at: "2026-12-19T10:00:00.000Z",
    data: {
      source: "system",
      inbox_id: "inb_123",
      thread_id: "thr_123",
      email_id: "eml_123",
      thread: { subject: "Hola", folder: "inbox" },
      email: {
        id: "eml_123",
        direction: "inbound",
        from: "Remitente <remitente@example.test>",
        to: ["Privacidad Nartalis <privacidad@nartalis.com>"],
        cc: [],
        bcc: [],
        subject: "Asunto de prueba",
        message_id: "<msg-1@example.test>",
        attachments: [{ id: "att1", filename: "secret.pdf", content_type: "application/pdf", size: 12 }],
        received_at: "2026-12-19T10:00:00.000Z",
      },
    },
  };
  return { ...base, ...(overrides ?? {}) };
}

function sign(rawBody: string, msgId = "msg_evt_1", timestamp = new Date()) {
  const timestampStr = String(Math.floor(timestamp.getTime() / 1000));
  const toSign = `${msgId}.${timestampStr}.${rawBody}`;
  const key = Buffer.from(SECRET.slice("whsec_".length), "base64");
  const signature = createHmac("sha256", key).update(toSign).digest("base64");
  return {
    "svix-id": msgId,
    "svix-timestamp": timestampStr,
    "svix-signature": `v1,${signature}`,
    "content-type": "application/json",
  };
}

function makeReq(rawBody: string, headers: Record<string, string>) {
  return new NextRequest("http://localhost/api/webhooks/resend", {
    method: "POST",
    headers,
    body: rawBody,
  });
}

async function loadRoute() {
  vi.resetModules();
  return await import("../route");
}

describe("POST /api/webhooks/resend", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.RESEND_WEBHOOK_SECRET = SECRET;
    process.env.RESEND_API_KEY = "re_test_key";
    process.env.NARTALIS_INBOX_NOTIFICATION_TO = "owner@example.test";
  });

  afterEach(() => {
    delete process.env.RESEND_WEBHOOK_SECRET;
    delete process.env.RESEND_API_KEY;
    delete process.env.NARTALIS_INBOX_NOTIFICATION_TO;
  });

  it("firma real v?lida inbox.email.received para privacidad@ -> 200 notified y un env?o", async () => {
    const raw = JSON.stringify(basePayload());
    const { POST } = await loadRoute();
    const res = await POST(makeReq(raw, sign(raw)));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body).toEqual({ ok: true, status: "notified" });
    expect(mockedSend).toHaveBeenCalledTimes(1);
    const call = mockedSend.mock.calls[0][0];
    expect(call.to).toBe("owner@example.test");
    expect(call.from).toBe("Nartalis <avisos@nartalis.com>");
    expect(call.content.subject).toBe("Nuevo correo en privacidad@nartalis.com");
    expect(call.idempotencyKey).toMatch(/^inbox-notification:[a-f0-9]{64}$/);
  });

  it("firma inv?lida -> 400 invalid_signature y cero env?os", async () => {
    const raw = JSON.stringify(basePayload());
    const headers = sign(raw);
    headers["svix-signature"] = "v1,invalidsignature";
    const { POST } = await loadRoute();
    const res = await POST(makeReq(raw, headers));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: "invalid_signature" });
    expect(mockedSend).not.toHaveBeenCalled();
  });

  it("falta cada cabecera Svix -> 400 y cero env?os", async () => {
    const raw = JSON.stringify(basePayload());
    for (const missing of ["svix-id", "svix-timestamp", "svix-signature"]) {
      mockedSend.mockClear();
      const headers = sign(raw);
      delete (headers as Record<string, string>)[missing];
      const { POST } = await loadRoute();
      const res = await POST(makeReq(raw, headers));
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ ok: false, error: "invalid_signature" });
      expect(mockedSend).not.toHaveBeenCalled();
    }
  });

  it("falta RESEND_WEBHOOK_SECRET -> 503 config_missing y cero env?os", async () => {
    delete process.env.RESEND_WEBHOOK_SECRET;
    const raw = JSON.stringify(basePayload());
    const { POST } = await loadRoute();
    const res = await POST(makeReq(raw, sign(raw)));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, error: "config_missing" });
    expect(mockedSend).not.toHaveBeenCalled();
  });

  it("falta RESEND_API_KEY aunque el resto sea v?lido -> 503 config_missing y cero env?os", async () => {
    delete process.env.RESEND_API_KEY;
    const raw = JSON.stringify(basePayload());
    const { POST } = await loadRoute();
    const res = await POST(makeReq(raw, sign(raw)));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, error: "config_missing" });
    expect(mockedSend).not.toHaveBeenCalled();
  });

  it("evento email.received verificado -> 200 ignored unsupported_event y cero env?os", async () => {
    const raw = JSON.stringify(basePayload({ type: "email.received" }));
    const { POST } = await loadRoute();
    const res = await POST(makeReq(raw, sign(raw)));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, ignored: true, reason: "unsupported_event" });
    expect(mockedSend).not.toHaveBeenCalled();
  });

  it("otro evento inbox verificado -> 200 ignored y cero env?os", async () => {
    const raw = JSON.stringify(basePayload({ type: "inbox.email.sent" }));
    const { POST } = await loadRoute();
    const res = await POST(makeReq(raw, sign(raw)));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, ignored: true, reason: "unsupported_event" });
    expect(mockedSend).not.toHaveBeenCalled();
  });

  it("buz?n no permitido -> 200 ignored mailbox_not_allowed y cero env?os", async () => {
    const payload = basePayload();
    (payload.data as unknown as { email: Record<string, unknown> }).email.to = ["otro@example.test"];
    const raw = JSON.stringify(payload);
    const { POST } = await loadRoute();
    const res = await POST(makeReq(raw, sign(raw)));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, ignored: true, reason: "mailbox_not_allowed" });
    expect(mockedSend).not.toHaveBeenCalled();
  });

  it("data.email ausente -> 200 ignored email_missing y cero env?os", async () => {
    const payload = basePayload();
    delete (payload.data as unknown as { email: Record<string, unknown> }).email;
    const raw = JSON.stringify(payload);
    const { POST } = await loadRoute();
    const res = await POST(makeReq(raw, sign(raw)));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, ignored: true, reason: "email_missing" });
    expect(mockedSend).not.toHaveBeenCalled();
  });

  it("direction outbound -> 400 invalid_payload y cero env?os", async () => {
    const payload = basePayload();
    (payload.data as unknown as { email: Record<string, unknown> }).email.direction = "outbound";
    const raw = JSON.stringify(payload);
    const { POST } = await loadRoute();
    const res = await POST(makeReq(raw, sign(raw)));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: "invalid_payload" });
    expect(mockedSend).not.toHaveBeenCalled();
  });

  it("payload estructuralmente inv?lido -> 400 invalid_payload y cero env?os", async () => {
    const payload = basePayload();
    delete (payload.data as unknown as { email: Record<string, unknown> }).email_id;
    const raw = JSON.stringify(payload);
    const { POST } = await loadRoute();
    const res = await POST(makeReq(raw, sign(raw)));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: "invalid_payload" });
    expect(mockedSend).not.toHaveBeenCalled();
  });

  it("asunto null -> aviso con (sin asunto)", async () => {
    const payload = basePayload();
    (payload.data as unknown as { email: Record<string, unknown> }).email.subject = null;
    const raw = JSON.stringify(payload);
    const { POST } = await loadRoute();
    const res = await POST(makeReq(raw, sign(raw)));
    expect(res.status).toBe(200);
    const call = mockedSend.mock.calls[0][0];
    expect(call.content.text).toContain("Asunto: (sin asunto)");
  });

  it("remitente/asunto con HTML -> escapados en HTML y sin adjuntos", async () => {
    const payload = basePayload();
    (payload.data as unknown as { email: Record<string, unknown> }).email.from = "Evil <evil@example.test> <img src=x onerror=alert(1)>";
    (payload.data as unknown as { email: Record<string, unknown> }).email.subject = "<script>x()</script>";
    const raw = JSON.stringify(payload);
    const { POST } = await loadRoute();
    const res = await POST(makeReq(raw, sign(raw)));
    expect(res.status).toBe(200);
    const call = mockedSend.mock.calls[0][0];
    expect(call.content.html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(call.content.html).toContain("&lt;script&gt;x()&lt;/script&gt;");
    expect(call.content.html).not.toContain("<script>x()</script>");
    expect(call.content.html).not.toContain("secret.pdf");
    expect(call.content.html).not.toContain("att1");
    expect(call.content.text).not.toContain("secret.pdf");
  });

  it("dos reintentos mismo svix-id/message_id -> misma idempotency key", async () => {
    const raw = JSON.stringify(basePayload());
    const headers = sign(raw, "msg_evt_same");
    const { POST } = await loadRoute();
    const r1 = await POST(makeReq(raw, headers));
    const r2 = await POST(makeReq(raw, headers));
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    const k1 = mockedSend.mock.calls[0][0].idempotencyKey;
    const k2 = mockedSend.mock.calls[1][0].idempotencyKey;
    expect(k1).toBe(k2);
  });

  it("dos eventos de buzones distintos con mismo message_id y mismos buzones detectados -> misma idempotency key", async () => {
    const p1 = basePayload();
    (p1.data as unknown as { email: Record<string, unknown> }).email.to = ["privacidad@nartalis.com"];
    (p1.data as unknown as { email: Record<string, unknown> }).email.cc = ["info@nartalis.com"];
    (p1.data as unknown as { email: Record<string, unknown> }).email.message_id = "<shared@example.test>";
    const p2 = basePayload();
    (p2.data as unknown as { email: Record<string, unknown> }).email.to = ["info@nartalis.com"];
    (p2.data as unknown as { email: Record<string, unknown> }).email.cc = ["privacidad@nartalis.com"];
    (p2.data as unknown as { email: Record<string, unknown> }).email.message_id = "<shared@example.test>";
    const raw1 = JSON.stringify(p1);
    const raw2 = JSON.stringify(p2);
    const { POST } = await loadRoute();
    await POST(makeReq(raw1, sign(raw1, "evt_1")));
    await POST(makeReq(raw2, sign(raw2, "evt_2")));
    expect(mockedSend.mock.calls[0][0].idempotencyKey).toBe(mockedSend.mock.calls[1][0].idempotencyKey);
  });

  it("falta NARTALIS_INBOX_NOTIFICATION_TO tras evento v?lido -> 503 y cero env?os", async () => {
    const raw = JSON.stringify(basePayload());
    delete process.env.NARTALIS_INBOX_NOTIFICATION_TO;
    const { POST } = await loadRoute();
    const res = await POST(makeReq(raw, sign(raw)));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, error: "config_missing" });
    expect(mockedSend).not.toHaveBeenCalled();
  });

  it("fallo transitorio del mailer -> 502", async () => {
    mockedSend.mockResolvedValueOnce({ ok: false, reason: "send_failed", errorClass: "temporary", statusCode: 500 });
    const raw = JSON.stringify(basePayload());
    const { POST } = await loadRoute();
    const res = await POST(makeReq(raw, sign(raw)));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, error: "notification_send_failed" });
  });

  it("fallo permanente/configuraci?n del mailer -> 503", async () => {
    mockedSend.mockResolvedValueOnce({ ok: false, reason: "config_missing", errorClass: "permanent", statusCode: null });
    const raw = JSON.stringify(basePayload());
    const { POST } = await loadRoute();
    const res = await POST(makeReq(raw, sign(raw)));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, error: "config_missing" });
  });

  it("cuerpo mayor de 256 KiB -> 413 y cero env?os", async () => {
    const big = "a".repeat(256 * 1024 + 10);
    const raw = JSON.stringify({ ...basePayload(), big });
    const { POST } = await loadRoute();
    const res = await POST(makeReq(raw, sign(raw)));
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ ok: false, error: "payload_too_large" });
    expect(mockedSend).not.toHaveBeenCalled();
  });

  it("no usa correos personales reales en env?o (solo owner@example.test)", async () => {
    const raw = JSON.stringify(basePayload());
    const { POST } = await loadRoute();
    await POST(makeReq(raw, sign(raw)));
    const call = mockedSend.mock.calls[0][0];
    expect(call.to).toBe("owner@example.test");
    expect(call.from).toContain("avisos@nartalis.com");
  });
});
