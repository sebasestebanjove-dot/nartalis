import { NextRequest, NextResponse } from "next/server";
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
  isValidTokenFormat,
} from "../../../../../lib/vigila-subscription";
import { unsubscribeManageSubscriptionByToken, createManageTokenForSubscription } from "../../../../../lib/vigila-subscription-db";
import { buildVigilaUnsubscribeEmail } from "../../../../../lib/vigila-email";
import { sendVigilaEmail } from "../../../../../lib/vigila-mailer";
import { incrementVigilaMetric } from "../../../../../lib/vigila-metrics";

const NO_STORE = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
function json(body: unknown, status = 200) { return NextResponse.json(body, { status, headers: NO_STORE }); }

const GENERIC_OK = { ok: true, status: "unsubscribed", message: "Si el enlace es válido, el aviso quedará dado de baja." };

export async function POST(request: NextRequest) {
  const ip = getTrustedClientIp(request.headers);
  const ipKey = hashForRateLimit(ip);
  const rl = checkRateLimit(`manage:unsub:ip:${ipKey}`, VIGILA_RATE_LIMITS.manageIp.limit, VIGILA_RATE_LIMITS.manageIp.windowMs);
  if (!rl.allowed) return json({ ok: false, error: "rate_limited", message: "Espera un momento antes de volver a intentarlo." }, 429);

  let body: unknown;
  try { body = await request.json(); } catch { return json(GENERIC_OK, 200); }
  const token = (body as { token?: unknown; subscriptionId?: unknown })?.token;
  const subscriptionId = (body as { subscriptionId?: unknown })?.subscriptionId;
  if (!isValidTokenFormat(token) || typeof subscriptionId !== "string" || !/^[0-9a-fA-F-]{20,64}$/.test(subscriptionId)) {
    return json(GENERIC_OK, 200);
  }

  const rlToken = checkRateLimit(`manage:unsub:tok:${hashForRateLimit(token)}`, VIGILA_RATE_LIMITS.manageTokenIp.limit, VIGILA_RATE_LIMITS.manageTokenIp.windowMs);
  if (!rlToken.allowed) return json({ ok: false, error: "rate_limited", message: "Espera un momento antes de volver a intentarlo." }, 429);

  try {
    const result = await unsubscribeManageSubscriptionByToken(token, subscriptionId);
    if (result.transitioned) {
      try {
        await incrementVigilaMetric({ eventName: "unsubscribe_success", originCode: result.originCode || "directo" });
        await incrementVigilaMetric({ eventName: "unsubscribe_subscription_total", originCode: result.originCode || "directo", amount: 1 });
      } catch {
        console.error("vigila_metric_increment_failed", { eventName: "unsubscribe_success" });
      }

      if (result.subscription) {
        const env = process.env;
        const sendEnabled = env.VIGILA_EMAIL_SEND_ENABLED === "1";
        const baseUrl = getVigilaPublicBaseUrl(env);
        const from = (env.EMAIL_FROM_VIGILA || "").trim();
        const hasConfig = Boolean((env.RESEND_API_KEY || "").trim() && from && baseUrl);
        const isRealProduction = isVigilaRealProduction(env);
        const canSend = isRealProduction
          ? (hasConfig && sendEnabled && canSendVigilaEmailInProduction(env))
          : (sendEnabled && hasConfig && !isLocalOrPreviewSendDisabled(env));

        if (canSend && baseUrl) {
          try {
            const vigilaUrl = new URL("/vigila", baseUrl).toString();
            let manageUrl: string | undefined;
            try {
              const manage = await createManageTokenForSubscription(result.subscription.subscriptionId);
              manageUrl = buildVigilaManageUrl(baseUrl, manage.token);
            } catch {
              console.error("vigila_manage_token_create_failed", { context: "manage_unsubscribe_email" });
            }
            const content = buildVigilaUnsubscribeEmail({
              medName: result.subscription.medName,
              presentationName: result.subscription.presentationName,
              cn: result.subscription.cn,
              labName: result.subscription.labName,
              unsubscribedAt: result.subscription.unsubscribedAt,
              vigilaUrl,
              manageUrl,
            });
            const sendResult = await sendVigilaEmail({
              to: result.subscription.emailNormalized,
              from,
              content,
              idempotencyKey: `vigila-unsubscribe:${result.subscription.cn}:${result.subscription.unsubscribedAt}`,
            });
            if (!sendResult.ok) {
              console.error("[vigila] unsubscribe_email_send_failed", { context: "manage_unsubscribe", reason: sendResult.reason });
            }
          } catch {
            console.error("[vigila] unsubscribe_email_send_failed", { context: "manage_unsubscribe", reason: "unexpected" });
          }
        }
      }
    }
    return json(GENERIC_OK, 200);
  } catch {
    return json(GENERIC_OK, 200);
  }
}
