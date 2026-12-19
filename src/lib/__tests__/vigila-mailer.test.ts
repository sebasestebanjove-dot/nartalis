import { describe, expect, it, vi } from "vitest";
import { sendVigilaEmail } from "../vigila-mailer";
import type { ResendLike } from "../vigila-mailer";

const content = {
  subject: "Confirma tu aviso de suministro en Nartalis",
  html: "<p>Hola</p>",
  text: "Hola",
  headers: { "List-Unsubscribe": "<https://nartalis.com/vigila/baja?token=x>", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
};

describe("vigila-mailer", () => {
  it("no envía sin config/cliente", async () => {
    const prev = process.env.RESEND_API_KEY;
    delete process.env.RESEND_API_KEY;
    const r = await sendVigilaEmail({ to: "a@b.com", from: "", content });
    expect(r).toEqual({ ok: false, reason: "config_missing", errorClass: "permanent", statusCode: null });
    if (prev) process.env.RESEND_API_KEY = prev;
  });

  it("envía con cliente inyectado e idempotency key", async () => {
    const send = vi.fn(async () => ({ data: { id: "mail_1" }, error: null }));
    const r = await sendVigilaEmail(
      { to: "a@b.com", from: "Nartalis <avisos@nartalis.com>", content, idempotencyKey: "vigila-confirm:sub:token" },
      { resendClient: { emails: { send } } }
    );
    expect(r).toEqual({ ok: true, id: "mail_1" });
    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.calls[0][1]).toEqual({ idempotencyKey: "vigila-confirm:sub:token" });
  });

  it("mapea error de proveedor a send_failed", async () => {
    const send = vi.fn(async () => ({ data: null, error: { message: "boom", name: "validation_error", statusCode: 400 } }));
    const r = await sendVigilaEmail(
      { to: "a@b.com", from: "Nartalis <avisos@nartalis.com>", content },
      { resendClient: { emails: { send } } }
    );
    expect(r).toEqual({ ok: false, reason: "send_failed", statusCode: 400, errorClass: "permanent" });
  });

  it("timeout devuelve send_failed temporal", async () => {
    const send: ResendLike["emails"]["send"] = vi.fn(() => new Promise(() => ({ data: null, error: null })) as never);
    const r = await sendVigilaEmail(
      { to: "a@b.com", from: "Nartalis <avisos@nartalis.com>", content },
      { resendClient: { emails: { send } }, timeoutMs: 5 }
    );
    expect(r).toEqual({ ok: false, reason: "send_failed", statusCode: null, errorClass: "temporary" });
  });
});
