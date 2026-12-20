import { NextRequest, NextResponse } from "next/server";
import { Resend } from "resend";
import { sendVigilaEmail } from "../../../../lib/vigila-mailer";
import {
  buildInboxNotificationEmail,
  buildInboxNotificationIdempotencyKey,
  extractAllowedMailboxes,
  mapMailerResultToHttpStatus,
  validateInboxWebhookEvent,
} from "../../../../lib/inbox-notification";

const MAX_BODY_BYTES = 256 * 1024;
const NO_STORE = { "Cache-Control": "no-store" };
const FROM = "Nartalis <avisos@nartalis.com>";

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

function getHeader(req: NextRequest, name: string): string | null {
  const v = req.headers.get(name);
  if (typeof v !== "string") return null;
  const trimmed = v.trim();
  return trimmed ? trimmed : null;
}

function isValidEmailAddress(value: string): boolean {
  const v = value.trim();
  const at = v.indexOf("@");
  return at > 0 && at === v.length - 1 ? false : at > 0 && at === v.lastIndexOf("@") && !/\s/.test(v);
}

function logEvent(event: string, meta?: Record<string, string | number | boolean | null | undefined>) {
  // PII-safe structured log: only fixed event names and allowlisted/non-sensitive metadata.
  console.info(event, meta ?? {});
}

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const bodyBytes = new TextEncoder().encode(rawBody).byteLength;
  if (bodyBytes > MAX_BODY_BYTES) {
    return json({ ok: false, error: "payload_too_large" }, 413);
  }

  const webhookSecret = (process.env.RESEND_WEBHOOK_SECRET || "").trim();
  const apiKey = (process.env.RESEND_API_KEY || "").trim();
  if (!webhookSecret || !apiKey) {
    logEvent("inbox_webhook_config_missing", { reason: "webhook_config_missing" });
    return json({ ok: false, error: "config_missing" }, 503);
  }

  const svixId = getHeader(req, "svix-id");
  const svixTimestamp = getHeader(req, "svix-timestamp");
  const svixSignature = getHeader(req, "svix-signature");
  if (!svixId || !svixTimestamp || !svixSignature) {
    logEvent("inbox_webhook_invalid_signature", { reason: "missing_headers" });
    return json({ ok: false, error: "invalid_signature" }, 400);
  }

  let verified: unknown;
  try {
    const resendForVerify = new Resend(apiKey);
    verified = resendForVerify.webhooks.verify({
      payload: rawBody,
      headers: { id: svixId, timestamp: svixTimestamp, signature: svixSignature },
      webhookSecret,
    });
  } catch {
    logEvent("inbox_webhook_invalid_signature", { reason: "verify_failed" });
    return json({ ok: false, error: "invalid_signature" }, 400);
  }

  const validated = validateInboxWebhookEvent(verified, svixId);
  if (!validated.ok) {
    if (validated.reason === "unsupported_event") {
      return json({ ok: true, ignored: true, reason: "unsupported_event" }, 200);
    }
    if (validated.reason === "email_missing") {
      logEvent("inbox_webhook_ignored", { reason: "email_missing" });
      return json({ ok: true, ignored: true, reason: "email_missing" }, 200);
    }
    return json({ ok: false, error: "invalid_payload" }, 400);
  }

  const mailboxes = extractAllowedMailboxes(validated.event.data.email);
  if (mailboxes.length === 0) {
    logEvent("inbox_webhook_ignored", { reason: "mailbox_not_allowed" });
    return json({ ok: true, ignored: true, reason: "mailbox_not_allowed" }, 200);
  }

  const notificationTo = (process.env.NARTALIS_INBOX_NOTIFICATION_TO || "").trim();
  if (!notificationTo || !isValidEmailAddress(notificationTo)) {
    logEvent("inbox_webhook_config_missing", { reason: "send_config_missing" });
    return json({ ok: false, error: "config_missing" }, 503);
  }

  const content = buildInboxNotificationEmail({
    mailboxes,
    from: validated.event.data.email.from,
    subject: validated.event.data.email.subject,
    receivedAt: validated.event.data.email.receivedAt,
  });
  const idempotencyKey = buildInboxNotificationIdempotencyKey({
    svixId,
    messageId: validated.event.data.email.messageId,
    mailboxes,
  });

  const result = await sendVigilaEmail({
    to: notificationTo,
    from: FROM,
    content,
    idempotencyKey,
  });

  if (!result.ok) {
    const status = mapMailerResultToHttpStatus(result);
    if (status === 503) {
      logEvent("inbox_webhook_config_missing", { reason: "mailer_config", errorClass: result.errorClass });
      return json({ ok: false, error: "config_missing" }, 503);
    }
    logEvent("inbox_webhook_send_failed", { errorClass: result.errorClass, statusCode: result.statusCode ?? null });
    return json({ ok: false, error: "notification_send_failed" }, 502);
  }

  logEvent("inbox_webhook_notified", { mailbox: mailboxes[0], mailboxCount: mailboxes.length });
  return json({ ok: true, status: "notified" }, 200);
}
