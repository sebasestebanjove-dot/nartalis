import { NextRequest, NextResponse } from "next/server";
import {
  VIGILA_RATE_LIMITS,
  checkRateLimit,
  getTrustedClientIp,
  hashForRateLimit,
  isValidTokenFormat,
} from "../../../../../lib/vigila-subscription";
import { listManageSubscriptionsByToken } from "../../../../../lib/vigila-subscription-db";

const NO_STORE = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
function json(body: unknown, status = 200) { return NextResponse.json(body, { status, headers: NO_STORE }); }

export async function POST(request: NextRequest) {
  const ip = getTrustedClientIp(request.headers);
  const ipKey = hashForRateLimit(ip);
  const rl = checkRateLimit(`manage:list:ip:${ipKey}`, VIGILA_RATE_LIMITS.manageIp.limit, VIGILA_RATE_LIMITS.manageIp.windowMs);
  if (!rl.allowed) return json({ ok: false, error: "rate_limited", message: "Espera un momento antes de volver a intentarlo." }, 429);

  let body: unknown;
  try { body = await request.json(); } catch { return json({ ok: false, error: "invalid_request", message: "Solicitud no v?lida." }, 400); }
  const token = (body as { token?: unknown })?.token;
  if (!isValidTokenFormat(token)) {
    return json({ ok: false, error: "invalid_or_expired", message: "Este enlace no es válido o ha caducado." }, 400);
  }

  const rlToken = checkRateLimit(`manage:list:tok:${hashForRateLimit(token)}`, VIGILA_RATE_LIMITS.manageTokenIp.limit, VIGILA_RATE_LIMITS.manageTokenIp.windowMs);
  if (!rlToken.allowed) return json({ ok: false, error: "rate_limited", message: "Espera un momento antes de volver a intentarlo." }, 429);

  try {
    const result = await listManageSubscriptionsByToken(token);
    if (!result.ok) {
      return json({ ok: false, error: "invalid_or_expired", message: "Este enlace no es válido o ha caducado." }, 400);
    }
    return json({
      ok: true,
      emailMasked: result.emailMasked,
      emailConfirmedAt: result.emailConfirmedAt,
      subscriptions: result.subscriptions.map((s) => ({
        id: s.id,
        cn: s.cn,
        nregistro: s.nregistro,
        medName: s.med_name,
        presentationName: s.presentation_name,
        labName: s.lab_name,
        status: s.status,
        confirmedAt: s.confirmed_at,
        createdAt: s.created_at,
      })),
    });
  } catch {
    return json({ ok: false, error: "internal_error", message: "No se ha podido cargar la informaci?n ahora mismo." }, 500);
  }
}
