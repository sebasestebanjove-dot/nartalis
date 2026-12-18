import { Resend } from "resend";
import type { VigilaEmailContent } from "@/lib/vigila-email";

export type VigilaSendResult =
  | { ok: true; id?: string }
  | { ok: false; reason: "send_failed" | "config_missing" };

export type ResendLike = {
  emails: {
    send: (
      payload: { from: string; to: string[]; subject: string; html: string; text: string; headers?: Record<string, string> },
      options?: { idempotencyKey?: string }
    ) => Promise<{ data?: { id?: string } | null; error?: { message?: string; name?: string } | null }>;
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
  if (!from) return { ok: false, reason: "config_missing" };

  const client = deps.resendClient ?? (apiKey ? (new Resend(apiKey) as unknown as ResendLike) : null);
  if (!client) return { ok: false, reason: "config_missing" };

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
    if (res?.error) return { ok: false, reason: "send_failed" };
    return { ok: true, id: res?.data?.id ?? undefined };
  } catch {
    return { ok: false, reason: "send_failed" };
  }
}
