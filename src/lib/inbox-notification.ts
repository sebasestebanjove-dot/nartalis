import { createHash } from "node:crypto";

export const INBOX_ALLOWED_MAILBOXES = [
  "privacidad@nartalis.com",
  "info@nartalis.com",
  "avisos@nartalis.com",
] as const;

export type InboxAllowedMailbox = (typeof INBOX_ALLOWED_MAILBOXES)[number];

const INBOX_ALLOWED_SET = new Set<string>(INBOX_ALLOWED_MAILBOXES);
const MAX_SENDER_LEN = 320;
const MAX_SUBJECT_LEN = 200;
const MAILBOX_PRIORITY = new Map<string, number>(INBOX_ALLOWED_MAILBOXES.map((m, i) => [m, i]));

export type InboxNotificationContent = {
  subject: string;
  html: string;
  text: string;
  headers: Record<string, string>;
};

export type InboxEventEmail = {
  id?: unknown;
  direction?: unknown;
  from?: unknown;
  to?: unknown;
  cc?: unknown;
  bcc?: unknown;
  subject?: unknown;
  message_id?: unknown;
  attachments?: unknown;
  received_at?: unknown;
};

export type InboxWebhookEvent = {
  type?: unknown;
  created_at?: unknown;
  data?: {
    source?: unknown;
    inbox_id?: unknown;
    thread_id?: unknown;
    email_id?: unknown;
    thread?: { subject?: unknown; folder?: unknown } | null;
    email?: InboxEventEmail | null;
  };
};

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizeWhitespace(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
  const noCtl = value.replace(/[\u0000-\u001F\u007F]+/g, String.fromCharCode(32));
  const collapsed = noCtl.replace(/\s+/g, String.fromCharCode(32)).trim();
  if (collapsed.length <= maxLen) return collapsed;
  return collapsed.slice(0, maxLen).trimEnd();
}

export function normalizeEmailAddress(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  if (!raw) return null;
  const bracket = raw.match(/<([^<>]+)>/);
  const candidate = (bracket ? bracket[1] : raw).trim().toLowerCase();
  if (!candidate || /\s/.test(candidate)) return null;
  const at = candidate.indexOf("@");
  if (at <= 0 || at !== candidate.lastIndexOf("@") || at === candidate.length - 1) return null;
  return candidate;
}

function isIsoDateString(value: unknown): value is string {
  if (typeof value !== "string" || !value.trim()) return false;
  const t = Date.parse(value);
  return Number.isFinite(t);
}

export function formatMadridDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat("es-ES", {
      timeZone: "Europe/Madrid",
      dateStyle: "long",
      timeStyle: "short",
    }).format(d);
  } catch {
    return d.toISOString();
  }
}

export function extractAllowedMailboxes(email: { to?: unknown; cc?: unknown; bcc?: unknown }): InboxAllowedMailbox[] {
  const values: unknown[] = [];
  for (const field of [email.to, email.cc, email.bcc]) {
    if (Array.isArray(field)) values.push(...field);
  }
  const found = new Set<InboxAllowedMailbox>();
  for (const v of values) {
    const addr = normalizeEmailAddress(v);
    if (addr && INBOX_ALLOWED_SET.has(addr)) found.add(addr as InboxAllowedMailbox);
  }
  return [...found].sort((a, b) => (MAILBOX_PRIORITY.get(a) ?? 99) - (MAILBOX_PRIORITY.get(b) ?? 99));
}

export type ValidatedInboxReceivedEvent = {
  type: "inbox.email.received";
  svixId: string;
  eventCreatedAt: string | null;
  data: {
    inboxId: string;
    threadId: string;
    emailId: string;
    email: {
      id: string | null;
      direction: "inbound";
      from: string;
      to: string[];
      cc: string[];
      bcc: string[];
      subject: string | null;
      messageId: string | null;
      receivedAt: string;
    };
  };
};

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === "string");
}

export type ValidateInboxEventResult =
  | { ok: true; event: ValidatedInboxReceivedEvent }
  | { ok: false; reason: "unsupported_event" | "invalid_payload" | "email_missing" };

export function validateInboxWebhookEvent(payload: unknown, svixId: string): ValidateInboxEventResult {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { ok: false, reason: "invalid_payload" };
  }
  const p = payload as InboxWebhookEvent;
  if (typeof p.type !== "string") return { ok: false, reason: "invalid_payload" };
  if (p.type !== "inbox.email.received") return { ok: false, reason: "unsupported_event" };

  if (!p.data || typeof p.data !== "object" || Array.isArray(p.data)) {
    return { ok: false, reason: "invalid_payload" };
  }
  const d = p.data as NonNullable<InboxWebhookEvent["data"]>;
  if (typeof d.inbox_id !== "string" || !d.inbox_id.trim()) return { ok: false, reason: "invalid_payload" };
  if (typeof d.thread_id !== "string" || !d.thread_id.trim()) return { ok: false, reason: "invalid_payload" };
  if (typeof d.email_id !== "string" || !d.email_id.trim()) return { ok: false, reason: "invalid_payload" };
  const eventCreatedAt = p.created_at == null ? null : (isIsoDateString(p.created_at) ? p.created_at : null);
  if (p.created_at != null && eventCreatedAt === null) return { ok: false, reason: "invalid_payload" };

  if (d.email == null) return { ok: false, reason: "email_missing" };
  if (typeof d.email !== "object" || Array.isArray(d.email)) return { ok: false, reason: "invalid_payload" };
  const e = d.email as InboxEventEmail;

  if (e.direction !== "inbound") return { ok: false, reason: "invalid_payload" };
  if (typeof e.from !== "string" || !e.from.trim()) return { ok: false, reason: "invalid_payload" };
  if (!isStringArray(e.to) || !isStringArray(e.cc) || !isStringArray(e.bcc)) {
    return { ok: false, reason: "invalid_payload" };
  }
  if (!(e.subject === null || typeof e.subject === "string")) return { ok: false, reason: "invalid_payload" };
  if (!(e.message_id == null || typeof e.message_id === "string")) return { ok: false, reason: "invalid_payload" };
  if (!isIsoDateString(e.received_at)) return { ok: false, reason: "invalid_payload" };
  if (!(e.id == null || typeof e.id === "string")) return { ok: false, reason: "invalid_payload" };

  return {
    ok: true,
    event: {
      type: "inbox.email.received",
      svixId,
      eventCreatedAt,
      data: {
        inboxId: d.inbox_id,
        threadId: d.thread_id,
        emailId: d.email_id,
        email: {
          id: typeof e.id === "string" ? e.id : null,
          direction: "inbound",
          from: e.from,
          to: e.to,
          cc: e.cc,
          bcc: e.bcc,
          subject: e.subject,
          messageId: typeof e.message_id === "string" ? e.message_id : null,
          receivedAt: e.received_at,
        },
      },
    },
  };
}

export function buildInboxNotificationIdempotencyKey(input: {
  svixId: string;
  messageId: string | null;
  mailboxes: InboxAllowedMailbox[];
}): string {
  const mailboxes = [...input.mailboxes].sort((a, b) => (MAILBOX_PRIORITY.get(a) ?? 99) - (MAILBOX_PRIORITY.get(b) ?? 99));
  const base = input.messageId && input.messageId.trim()
    ? `message_id:${input.messageId.trim()}|mailboxes:${mailboxes.join(",")}`
    : `svix_id:${input.svixId.trim()}`;
  const digest = createHash("sha256").update(base, "utf8").digest("hex");
  return `inbox-notification:${digest}`;
}

export function buildInboxNotificationEmail(input: {
  mailboxes: InboxAllowedMailbox[];
  from: string;
  subject: string | null;
  receivedAt: string;
}): InboxNotificationContent {
  const mailboxes = [...input.mailboxes].sort((a, b) => (MAILBOX_PRIORITY.get(a) ?? 99) - (MAILBOX_PRIORITY.get(b) ?? 99));
  const mailboxLabel = mailboxes.join(", ");
  const subjectLine = mailboxes.length === 1
    ? `Nuevo correo en ${mailboxes[0]}`
    : "Nuevo correo en buzones de Nartalis";
  const fromSafe = normalizeWhitespace(input.from, MAX_SENDER_LEN) || "(remitente no disponible)";
  const subjectRaw = normalizeWhitespace(input.subject, MAX_SUBJECT_LEN);
  const subjectSafe = subjectRaw || "(sin asunto)";
  const receivedSafe = isIsoDateString(input.receivedAt)
    ? formatMadridDateTime(input.receivedAt)
    : normalizeWhitespace(input.receivedAt, 64) || "(fecha no disponible)";
  const link = "https://resend.com/inboxes";

  const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(subjectLine)}</title>
</head>
<body style="margin:0;padding:0;background:#F6FAF9;color:#1F2937;font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6FAF9;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:620px;background:#FFFFFF;border:1px solid #DCEAE7;border-radius:16px;padding:24px;">
        <tr><td style="font-size:14px;font-weight:700;color:#0F766E;padding-bottom:8px;">Nartalis</td></tr>
        <tr><td style="font-size:22px;line-height:1.3;font-weight:700;color:#134E4A;padding-bottom:12px;">Aviso de correo recibido</td></tr>
        <tr><td style="font-size:14px;line-height:1.7;color:#1F2937;padding:14px 16px;background:#F7FBFA;border:1px solid #DCEAE7;border-radius:12px;">
          <strong>Buzón receptor:</strong> ${escapeHtml(mailboxLabel)}<br>
          <strong>De:</strong> ${escapeHtml(fromSafe)}<br>
          <strong>Asunto:</strong> ${escapeHtml(subjectSafe)}<br>
          <strong>Fecha:</strong> ${escapeHtml(receivedSafe)} (hora peninsular)
        </td></tr>
        <tr><td style="padding:18px 0 8px 0;">
          <a href="${link}" style="display:inline-block;background:#0F766E;color:#FFFFFF;text-decoration:none;padding:12px 18px;border-radius:10px;font-weight:700;font-size:14px;">Abrir Resend</a>
        </td></tr>
        <tr><td style="font-size:12px;line-height:1.7;color:#6B7280;padding-top:10px;">
          Este aviso contiene solo metadatos mínimos. No incluye el contenido del correo ni adjuntos.
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  const text = [
    "Nartalis - Aviso de correo recibido",
    "",
    `Buzón receptor: ${mailboxLabel}`,
    `De: ${fromSafe}`,
    `Asunto: ${subjectSafe}`,
    `Fecha: ${receivedSafe} (hora peninsular)`,
    "",
    `Abrir Resend: ${link}`,
    "",
    "Este aviso contiene solo metadatos mínimos. No incluye el contenido del correo ni adjuntos.",
  ].join("\n");

  return { subject: subjectLine, html, text, headers: {} };
}

export function mapMailerResultToHttpStatus(result: { ok: true } | { ok: false; reason: "send_failed" | "config_missing"; errorClass: "temporary" | "permanent" }): 200 | 502 | 503 {
  if (result.ok) return 200;
  if (result.reason === "config_missing") return 503;
  return result.errorClass === "permanent" ? 503 : 502;
}
