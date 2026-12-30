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
} from "../../../../lib/vigila-subscription";
import { unsubscribeByToken, createManageTokenForSubscription } from "../../../../lib/vigila-subscription-db";
import { buildVigilaUnsubscribeEmail } from "../../../../lib/vigila-email";
import { sendVigilaEmail } from "../../../../lib/vigila-mailer";
import { incrementVigilaMetric } from "../../../../lib/vigila-metrics";

const NO_STORE = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
function json(body: unknown, status = 200) { return NextResponse.json(body, { status, headers: NO_STORE }); }

async function readToken(request: NextRequest): Promise<string | null> {
  const urlToken = request.nextUrl.searchParams.get("token");
  let bodyToken: unknown = undefined;
  const contentType = (request.headers.get("content-type") || "").toLowerCase();
  try {
    if (contentType.includes("application/json")) {
      const body = (await request.json()) as { token?: unknown };
      bodyToken = body?.token;
    } else if (contentType.includes("application/x-www-form-urlencoded") || contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      const t = form.get("token");
      if (typeof t === "string") bodyToken = t;
    } else {
      const text = await request.text();
      if (text) {
        try { const body = JSON.parse(text) as { token?: unknown }; bodyToken = body?.token; } catch { /* ignore */ }
      }
    }
  } catch {
    // ignore body parse; query token may still be valid
  }

  const q = typeof urlToken === "string" ? urlToken : null;
  const b = typeof bodyToken === "string" ? bodyToken : null;
  if (q && b && q !== b) return "__MISMATCH__";
  const token = q || b;
  return token;
}

export async function POST(request: NextRequest) {
  const ip = getTrustedClientIp(request.headers);
  const rl = checkRateLimit(`unsub:ip:${hashForRateLimit(ip)}`, VIGILA_RATE_LIMITS.unsubscribeIp.limit, VIGILA_RATE_LIMITS.unsubscribeIp.windowMs);
  if (!rl.allowed) return json({ ok: false, error: "rate_limited", message: "Espera un momento antes de volver a intentarlo." }, 429);

  const token = await readToken(request);
  if (token === "__MISMATCH__") {
    return json({ ok: true, status: "unsubscribed", message: "Si el enlace es vǭlido, el aviso quedarǭ dado de baja." }, 200);
  }
  if (!isValidTokenFormat(token)) {
    return json({ ok: true, status: "unsubscribed", message: "Si el enlace es vǭlido, el aviso quedarǭ dado de baja." }, 200);
  }

  let result: Awaited<ReturnType<typeof unsubscribeByToken>> | null = null;
  try {
    result = await unsubscribeByToken(token);
  } catch {
    return json({ ok: true, status: "unsubscribed", message: "Si el enlace es vǭlido, el aviso quedarǭ dado de baja." }, 200);
  }

  if (result.transitioned && result.subscription) {
    try {
      await incrementVigilaMetric({ eventName: "unsubscribe_success", originCode: result.originCode || "directo" });
    } catch {
      console.error("vigila_metric_increment_failed", { eventName: "unsubscribe_success" });
    }
    try {
      await incrementVigilaMetric({ eventName: "unsubscribe_subscription_total", originCode: result.originCode || "directo", amount: 1 });
    } catch {
      console.error("vigila_metric_increment_failed", { eventName: "unsubscribe_subscription_total" });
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

    if (canSend && baseUrl) {
      try {
        const vigilaUrl = new URL("/vigila", baseUrl).toString();
        let manageUrl: string | undefined;
        try {
          const manage = await createManageTokenForSubscription(result.subscription.subscriptionId);
          manageUrl = buildVigilaManageUrl(baseUrl, manage.token);
        } catch {
          console.error("vigila_manage_token_create_failed", { context: "unsubscribe_email" });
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
          console.error("[vigila] unsubscribe_email_send_failed", { cn: result.subscription.cn, reason: sendResult.reason });
        }
      } catch {
        console.error("[vigila] unsubscribe_email_send_failed", { cn: result.subscription.cn, reason: "unexpected" });
      }
    }
  }

    let manageUrl: string | undefined;
  if (result.transitioned && result.subscription) {
    const baseUrl = getVigilaPublicBaseUrl(process.env);
    if (baseUrl) {
      try {
        const manage = await createManageTokenForSubscription(result.subscription.subscriptionId);
        manageUrl = buildVigilaManageUrl(baseUrl, manage.token);
      } catch {
        console.error("vigila_manage_token_create_failed", { context: "unsubscribe_response" });
      }
    }
  }
  return json({ ok: true, status: "unsubscribed", message: "Si el enlace es v?lido, el aviso quedar? dado de baja.", ...(manageUrl ? { manageUrl } : {}) }, 200);
}
