import { Resend } from "resend";
import type { VigilaEmailContent } from "@/lib/vigila-email";
import { classifyAlertSendFailure, type AlertSendErrorClass } from "./vigila-scan";

export type VigilaSendResult =
  | { ok: true; id?: string }
  | { ok: false; reason: "send_failed" | "config_missing"; errorClass: AlertSendErrorClass; statusCode?: number | null };

export type ResendLike = {
  emails: {
    send: (
      payload: { from: string; to: string[]; subject: string; html: string; text: string; headers?: Record<string, string> },
      options?: { idempotencyKey?: string }
    ) => Promise<{ data?: { id?: string } | null; error?: { message?: string; name?: string; statusCode?: number } | null }>;
  };
};

export type SendVigilaEmailDeps = {
  resendClient?: ResendLike;
  now?: () => number;
  timeoutMs?: number;
};

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("timeout")), timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  }) as Promise<T>;
}

export async function sendVigilaEmail(input: {
  to: string;
  from: string;
  content: VigilaEmailContent;
  idempotencyKey?: string;
}, deps: SendVigilaEmailDeps = {}): Promise<VigilaSendResult> {
  const apiKey = (process.env.RESEND_API_KEY || "").trim();
  const from = (input.from || "").trim();
  if (!from) return { ok: false, reason: "config_missing", errorClass: "permanent", statusCode: null };

  const client = deps.resendClient ?? (apiKey ? (new Resend(apiKey) as unknown as ResendLike) : null);
  if (!client) return { ok: false, reason: "config_missing", errorClass: "permanent", statusCode: null };

  const timeoutMs = deps.timeoutMs ?? 10_000;
  try {
    const payload = {
      from,
      to: [input.to],
      subject: input.content.subject,
      html: input.content.html,
      text: input.content.text,
      headers: input.content.headers,
    };
    const options = input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : undefined;
    const res = await withTimeout(client.emails.send(payload, options), timeoutMs);
    if (res?.error) {
      const statusCode = typeof res.error.statusCode === "number" ? res.error.statusCode : null;
      return { ok: false, reason: "send_failed", statusCode, errorClass: classifyAlertSendFailure({ reason: "send_failed", statusCode, errorName: res.error.name, errorMessage: res.error.message }) };
    }
    return { ok: true, id: res?.data?.id ?? undefined };
  } catch (e) {
    const err = e as { name?: string; message?: string; statusCode?: number };
    const statusCode = typeof err?.statusCode === "number" ? err.statusCode : null;
    return { ok: false, reason: "send_failed", statusCode, errorClass: classifyAlertSendFailure({ reason: "send_failed", statusCode, errorName: err?.name, errorMessage: err?.message }) };
  }
}
