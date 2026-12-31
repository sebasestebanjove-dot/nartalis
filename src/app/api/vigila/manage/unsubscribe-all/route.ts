import { NextRequest, NextResponse } from "next/server";
import {
  VIGILA_RATE_LIMITS,
  canSendVigilaEmailInProduction,
  checkRateLimit,
  getTrustedClientIp,
  getVigilaPublicBaseUrl,
  hashForRateLimit,
  isLocalOrPreviewSendDisabled,
  isVigilaRealProduction,
  isValidTokenFormat,
} from "../../../../../lib/vigila-subscription";
import { unsubscribeAllManageByToken } from "../../../../../lib/vigila-subscription-db";
import { buildVigilaUnsubscribeAllEmail } from "../../../../../lib/vigila-email";
import { sendVigilaEmail } from "../../../../../lib/vigila-mailer";
import { incrementVigilaMetric } from "../../../../../lib/vigila-metrics";

const NO_STORE = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
function json(body: unknown, status = 200) { return NextResponse.json(body, { status, headers: NO_STORE }); }

const GENERIC_OK = { ok: true, status: "unsubscribed_all", message: "Si el enlace es válido, se darán de baja todos los avisos de Nartalis-Vigila asociados a ese correo." };

export async function POST(request: NextRequest) {
  const ip = getTrustedClientIp(request.headers);
  const ipKey = hashForRateLimit(ip);
  const rl = checkRateLimit(`manage:unsuball:ip:${ipKey}`, VIGILA_RATE_LIMITS.manageIp.limit, VIGILA_RATE_LIMITS.manageIp.windowMs);
  if (!rl.allowed) return json({ ok: false, error: "rate_limited", message: "Espera un momento antes de volver a intentarlo." }, 429);

  let body: unknown;
  try { body = await request.json(); } catch { return json(GENERIC_OK, 200); }
  const token = (body as { token?: unknown })?.token;
  if (!isValidTokenFormat(token)) return json(GENERIC_OK, 200);

  const rlToken = checkRateLimit(`manage:unsuball:tok:${hashForRateLimit(token)}`, VIGILA_RATE_LIMITS.manageTokenIp.limit, VIGILA_RATE_LIMITS.manageTokenIp.windowMs);
  if (!rlToken.allowed) return json({ ok: false, error: "rate_limited", message: "Espera un momento antes de volver a intentarlo." }, 429);

  try {
    const result = await unsubscribeAllManageByToken(token);
    if (result.transitionedCount > 0) {
      const originCounts = result.originCounts && result.originCounts.length > 0 ? result.originCounts : [{ originCode: "directo", count: result.transitionedCount }];
      const eventOrigin = originCounts.length === 1 ? (originCounts[0]?.originCode || "directo") : "directo";
      try { await incrementVigilaMetric({ eventName: "unsubscribe_all_success", originCode: eventOrigin }); } catch { console.error("vigila_metric_increment_failed", { eventName: "unsubscribe_all_success" }); }
      for (const item of originCounts) {
        try { await incrementVigilaMetric({ eventName: "unsubscribe_subscription_total", originCode: item.originCode || "directo", amount: item.count }); } catch { console.error("vigila_metric_increment_failed", { eventName: "unsubscribe_subscription_total" }); }
      }

      const env = process.env;
      const sendEnabled = env.VIGILA_EMAIL_SEND_ENABLED === "1";
      const baseUrl = getVigilaPublicBaseUrl(env);
      const from = (env.EMAIL_FROM_VIGILA || "").trim();
      const hasConfig = Boolean((env.RESEND_API_KEY || "").trim() && from && baseUrl);
      const isRealProduction = isVigilaRealProduction(env);
      const canSend = isRealProduction
        ? (hasConfig && sendEnabled && canSendVigilaEmailInProduction(env))
        : (sendEnabled && hasConfig && !isLocalOrPreviewSendDisabled(env));

      if (canSend && baseUrl && result.emailNormalized && result.maxUnsubscribedAt && result.subscriberId) {
        try {
          const vigilaUrl = new URL("/vigila", baseUrl).toString();
          // No se genera enlace de gesti?n: la baja total invalida los tokens de gesti?n.
          const content = buildVigilaUnsubscribeAllEmail({
            unsubscribedAt: result.maxUnsubscribedAt,
            vigilaUrl,
          });
          const sendResult = await sendVigilaEmail({
            to: result.emailNormalized,
            from,
            content,
            idempotencyKey: `vigila-unsubscribe-all:${result.subscriberId}:${result.maxUnsubscribedAt}`,
          });
          if (!sendResult.ok) {
            console.error("[vigila] unsubscribe_all_email_send_failed", { context: "manage_unsubscribe_all", reason: sendResult.reason });
          }
        } catch {
          console.error("[vigila] unsubscribe_all_email_send_failed", { context: "manage_unsubscribe_all", reason: "unexpected" });
        }
      }
    }
    return json(GENERIC_OK, 200);
  } catch {
    return json(GENERIC_OK, 200);
  }
}
