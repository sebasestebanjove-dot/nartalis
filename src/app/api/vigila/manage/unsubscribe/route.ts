import { NextRequest, NextResponse } from "next/server";
import {
  VIGILA_RATE_LIMITS,
  checkRateLimit,
  getTrustedClientIp,
  hashForRateLimit,
  isValidTokenFormat,
} from "../../../../../lib/vigila-subscription";
import { unsubscribeManageSubscriptionByToken } from "../../../../../lib/vigila-subscription-db";
import { incrementVigilaMetric } from "../../../../../lib/vigila-metrics";

const NO_STORE = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
function json(body: unknown, status = 200) { return NextResponse.json(body, { status, headers: NO_STORE }); }

const GENERIC_OK = { ok: true, status: "unsubscribed", message: "Si el enlace es v?lido, el aviso quedar? dado de baja." };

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
    }
    return json(GENERIC_OK, 200);
  } catch {
    return json(GENERIC_OK, 200);
  }
}
