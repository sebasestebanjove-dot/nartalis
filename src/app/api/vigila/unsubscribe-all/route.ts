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
} from "../../../../lib/vigila-subscription";
import { unsubscribeAllByToken } from "../../../../lib/vigila-subscription-db";
import { buildVigilaUnsubscribeAllEmail } from "../../../../lib/vigila-email";
import { sendVigilaEmail } from "../../../../lib/vigila-mailer";
import { incrementVigilaMetric } from "../../../../lib/vigila-metrics";

const NO_STORE = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
const GENERIC_OK = {
  ok: true,
  status: "unsubscribed_all",
  message: "Si el enlace es válido, se darán de baja todos los avisos de Nartalis-Vigila asociados a ese correo.",
} as const;

function json(body: unknown, status = 200) { return NextResponse.json(body, { status, headers: NO_STORE }); }

async function readTokenFromBody(request: NextRequest): Promise<string | null | "__MISMATCH__"> {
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
    // ignore parse errors; treat as invalid/missing below
  }

  if (request.nextUrl.searchParams.get("token")) {
    // Token in query is not accepted for this endpoint.
    if (typeof bodyToken === "string") return "__MISMATCH__";
    return null;
  }
  return typeof bodyToken === "string" ? bodyToken : null;
}

export async function POST(request: NextRequest) {
  const ip = getTrustedClientIp(request.headers);
  const rl = checkRateLimit(`unsuball:ip:${hashForRateLimit(ip)}`, VIGILA_RATE_LIMITS.unsubscribeAllIp.limit, VIGILA_RATE_LIMITS.unsubscribeAllIp.windowMs);
  if (!rl.allowed) return json({ ok: false, error: "rate_limited", message: "Espera un momento antes de volver a intentarlo." }, 429);

  const token = await readTokenFromBody(request);
  if (token === "__MISMATCH__" || !isValidTokenFormat(token)) {
    return json(GENERIC_OK, 200);
  }

  let result: Awaited<ReturnType<typeof unsubscribeAllByToken>> | null = null;
  try {
    result = await unsubscribeAllByToken(token);
  } catch {
    return json(GENERIC_OK, 200);
  }

  if (result.transitionedCount > 0 && result.subscriberId && result.emailNormalized && result.maxUnsubscribedAt) {
    const originCounts = result.originCounts && result.originCounts.length > 0 ? result.originCounts : [{ originCode: "directo", count: result.transitionedCount }];
    const eventOrigin = originCounts.length === 1 ? (originCounts[0]?.originCode || "directo") : "directo";
    try {
      await incrementVigilaMetric({ eventName: "unsubscribe_all_success", originCode: eventOrigin });
    } catch {
      console.error("vigila_metric_increment_failed", { eventName: "unsubscribe_all_success" });
    }
    for (const item of originCounts) {
      try {
        await incrementVigilaMetric({ eventName: "unsubscribe_subscription_total", originCode: item.originCode || "directo", amount: item.count });
      } catch {
        console.error("vigila_metric_increment_failed", { eventName: "unsubscribe_subscription_total" });
      }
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
          console.error("[vigila] unsubscribe_all_email_send_failed", { reason: sendResult.reason });
        }
      } catch {
        console.error("[vigila] unsubscribe_all_email_send_failed", { reason: "unexpected" });
      }
    }
  }

  return json(GENERIC_OK, 200);
}
