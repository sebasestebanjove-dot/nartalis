import { NextRequest, NextResponse } from "next/server";
import { getProblemsForCns } from "../../../../lib/suministro";
import {
  VIGILA_RATE_LIMITS,
  buildVigilaBaselineFromProblems,
  buildVigilaManageUrl,
  checkRateLimit,
  getTrustedClientIp,
  getVigilaPublicBaseUrl,
  hashForRateLimit,
  isBaselineFresh,
  isValidTokenFormat,
} from "../../../../lib/vigila-subscription";
import { confirmSubscriptionByToken, createManageTokenForSubscription, getSubscriptionForConfirm } from "../../../../lib/vigila-subscription-db";
import { incrementVigilaMetric } from "../../../../lib/vigila-metrics";

const NO_STORE = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
function json(body: unknown, status = 200) { return NextResponse.json(body, { status, headers: NO_STORE }); }

async function buildManageUrlForSubscription(subscriptionId: string): Promise<string | undefined> {
  const baseUrl = getVigilaPublicBaseUrl(process.env);
  if (!baseUrl) return undefined;
  try {
    const manage = await createManageTokenForSubscription(subscriptionId);
    return buildVigilaManageUrl(baseUrl, manage.token);
  } catch {
    console.error("vigila_manage_token_create_failed", { context: "confirm_response" });
    return undefined;
  }
}

export async function POST(request: NextRequest) {
  const ip = getTrustedClientIp(request.headers);
  const rl = checkRateLimit(`confirm:ip:${hashForRateLimit(ip)}`, VIGILA_RATE_LIMITS.confirmIp.limit, VIGILA_RATE_LIMITS.confirmIp.windowMs);
  if (!rl.allowed) return json({ ok: false, error: "rate_limited", message: "Espera un momento antes de volver a intentarlo." }, 429);

  let body: unknown;
  try { body = await request.json(); } catch { return json({ ok: false, error: "invalid_request", message: "Solicitud no v?lida." }, 400); }
  const token = (body as { token?: unknown })?.token;
  if (!isValidTokenFormat(token)) {
    return json({ ok: false, error: "invalid_or_expired", message: "Este enlace no es v?lido o ha caducado. Solicita un nuevo aviso." }, 400);
  }

  let sub;
  try {
    sub = await getSubscriptionForConfirm(token);
  } catch {
    return json({ ok: false, error: "internal_error", message: "No se ha podido confirmar el aviso ahora mismo." }, 500);
  }
  if (!sub) {
    return json({ ok: false, error: "invalid_or_expired", message: "Este enlace no es v?lido o ha caducado. Solicita un nuevo aviso." }, 400);
  }

  if (sub.status === "pending_confirmation") {
    let supply;
    try {
      supply = await getProblemsForCns([sub.cn]);
    } catch {
      return json({ ok: false, error: "baseline_unavailable", message: "No hemos podido confirmar el estado actual. Int?ntalo de nuevo en unos minutos." }, 503);
    }
    const snapshot = supply.status.ok ? supply.status.snapshot : null;
    const fresh = isBaselineFresh(snapshot?.syncedAtMs ?? null, supply.status.stale, supply.status.ok, Date.now());
    if (!fresh || !snapshot || !supply.status.ok) {
      return json({ ok: false, error: "baseline_unavailable", message: "No hemos podido confirmar el estado actual. Int?ntalo de nuevo en unos minutos." }, 503);
    }
    const problems = supply.results[sub.cn] || [];
    const baseline = buildVigilaBaselineFromProblems(problems);
    const result = await confirmSubscriptionByToken(token, {
      status: baseline.status,
      checkedAt: new Date(),
      syncedAt: snapshot.syncedAt,
      stale: false,
      signature: baseline.signature,
      problemPayload: baseline.payload,
    }).catch(() => null);
    if (!result) return json({ ok: false, error: "internal_error", message: "No se ha podido confirmar el aviso ahora mismo." }, 500);
    if (!result.ok) return json({ ok: false, error: "invalid_or_expired", message: "Este enlace no es v?lido o ha caducado. Solicita un nuevo aviso." }, 400);
    if (!result.idempotent) {
      try {
        await incrementVigilaMetric({ eventName: "confirm_success", originCode: sub.origin_code || "directo" });
      } catch {
        console.error("vigila_metric_increment_failed", { eventName: "confirm_success" });
      }
    }
    const manageUrl = await buildManageUrlForSubscription(sub.id);
    return json({ ok: true, status: "active", message: "Aviso confirmado para esta presentaci?n.", ...(manageUrl ? { manageUrl } : {}) }, 200);
  }

  const result = await confirmSubscriptionByToken(token, {
    status: "no_problem_known",
    checkedAt: new Date(),
    syncedAt: null,
    stale: false,
  }).catch(() => null);
  if (!result) return json({ ok: false, error: "internal_error", message: "No se ha podido confirmar el aviso ahora mismo." }, 500);
  if (!result.ok) return json({ ok: false, error: "invalid_or_expired", message: "Este enlace no es v?lido o ha caducado. Solicita un nuevo aviso." }, 400);
  const manageUrl = await buildManageUrlForSubscription(sub.id);
  return json({ ok: true, status: "active", message: "Aviso confirmado para esta presentaci?n.", ...(manageUrl ? { manageUrl } : {}) }, 200);
}
