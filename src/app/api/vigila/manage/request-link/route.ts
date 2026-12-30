import { NextRequest, NextResponse } from "next/server";
import { buildVigilaManageLinkEmail } from "../../../../../lib/vigila-email";
import { sendVigilaEmail } from "../../../../../lib/vigila-mailer";
import {
  VIGILA_RATE_LIMITS,
  buildVigilaManageUrl,
  canSendVigilaEmailInProduction,
  checkRateLimit,
  getTrustedClientIp,
  getVigilaPublicBaseUrl,
  hashForRateLimit,
  isLocalOrPreviewSendDisabled,
  isVigilaRealProduction,
  normalizeEmail,
} from "../../../../../lib/vigila-subscription";
import { createManageTokenForSubscriber, getConfirmedSubscriberForManageLink } from "../../../../../lib/vigila-subscription-db";

const NO_STORE = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
const GENERIC_OK = {
  ok: true,
  message: "Si el correo tiene avisos en Nartalis, recibir?s un enlace para gestionarlos.",
};

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try { body = await request.json(); } catch { return json({ ok: false, error: "invalid_request", message: "Solicitud no v?lida." }, 400); }

  const raw = (body || {}) as Record<string, unknown>;
  const email = normalizeEmail(raw.email);
  const website = typeof raw.website === "string" ? raw.website.trim() : "";

  if (!email) {
    return json({ ok: false, error: "invalid_email", message: "Revisa el correo electr?nico." }, 400);
  }
  if (website) return json(GENERIC_OK, 200);

  const ip = getTrustedClientIp(request.headers);
  const ipKey = hashForRateLimit(ip);
  const emailKey = hashForRateLimit(email);
  const rlChecks = [
    checkRateLimit(`manage:req:ip:${ipKey}`, VIGILA_RATE_LIMITS.manageRequestLinkIp.limit, VIGILA_RATE_LIMITS.manageRequestLinkIp.windowMs),
    checkRateLimit(`manage:req:email:${emailKey}`, VIGILA_RATE_LIMITS.manageRequestLinkEmail.limit, VIGILA_RATE_LIMITS.manageRequestLinkEmail.windowMs),
  ];
  if (rlChecks.some((r) => !r.allowed)) {
    return json({ ok: false, error: "rate_limited", message: "Espera un momento antes de volver a intentarlo." }, 429);
  }

  try {
    const subscriber = await getConfirmedSubscriberForManageLink(email);
    if (!subscriber) return json(GENERIC_OK, 200);

    const env = process.env;
    const sendEnabled = env.VIGILA_EMAIL_SEND_ENABLED === "1";
    const baseUrl = getVigilaPublicBaseUrl(env);
    const from = (env.EMAIL_FROM_VIGILA || "").trim();
    const hasConfig = Boolean((env.RESEND_API_KEY || "").trim() && from && baseUrl);
    const isRealProduction = isVigilaRealProduction(env);
    const canSend = isRealProduction
      ? (hasConfig && sendEnabled && canSendVigilaEmailInProduction(env))
      : (sendEnabled && hasConfig && !isLocalOrPreviewSendDisabled(env));

    if (!canSend || !baseUrl) {
      return json(GENERIC_OK, 200);
    }

    const manage = await createManageTokenForSubscriber(subscriber.subscriberId);
    const manageUrl = buildVigilaManageUrl(baseUrl, manage.token);
    const content = buildVigilaManageLinkEmail({ manageUrl });
    await sendVigilaEmail({
      to: email,
      from,
      content,
      idempotencyKey: `vigila-manage-link:${subscriber.subscriberId}:${manage.tokenId}`,
    }).catch(() => ({ ok: false as const, reason: "send_failed" as const, errorClass: "temporary" as const }));

    return json(GENERIC_OK, 200);
  } catch {
    return json(GENERIC_OK, 200);
  }
}
