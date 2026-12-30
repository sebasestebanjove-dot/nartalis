import { NextRequest, NextResponse } from "next/server";
import { getProblemsForCns } from "../../../../../lib/suministro";
import {
  VIGILA_RATE_LIMITS,
  buildVigilaBaselineFromProblems,
  checkRateLimit,
  getTrustedClientIp,
  hashForRateLimit,
  isBaselineFresh,
  isValidTokenFormat,
  validateManageSubscribeRequest,
} from "../../../../../lib/vigila-subscription";
import { activateSubscriptionFromManageToken, getManageTokenContext } from "../../../../../lib/vigila-subscription-db";

const NO_STORE = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
function json(body: unknown, status = 200) { return NextResponse.json(body, { status, headers: NO_STORE }); }

type CimaPres = { cn?: string | number; nombre?: string; comerc?: unknown };
type CimaMed = { nombre?: string; labtitular?: string; presentaciones?: CimaPres[] };

async function fetchPresentation(nregistro: string, cn: string): Promise<
  | { ok: true; medName: string; presentationName: string; labName: string | null; comerc: unknown }
  | { ok: false; status: 400 | 503; error: string; message: string }
> {
  const cimaUrl = `https://cima.aemps.es/cima/rest/medicamento?nregistro=${encodeURIComponent(nregistro)}`;
  try {
    const res = await fetch(cimaUrl, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) return { ok: false, status: 503, error: "cima_unavailable", message: "No hemos podido verificar la presentaci?n ahora mismo. Int?ntalo de nuevo." };
    const data = (await res.json()) as CimaMed;
    const pres = Array.isArray(data?.presentaciones) ? data.presentaciones.find((p) => String(p?.cn) === cn) : null;
    if (!pres) return { ok: false, status: 400, error: "invalid_request", message: "La presentaci?n seleccionada no es v?lida." };
    return {
      ok: true,
      medName: String(data?.nombre || ""),
      presentationName: String(pres?.nombre || `CN ${cn}`),
      labName: data?.labtitular ? String(data.labtitular) : null,
      comerc: pres?.comerc,
    };
  } catch {
    return { ok: false, status: 503, error: "cima_unavailable", message: "No hemos podido verificar la presentaci?n ahora mismo. Int?ntalo de nuevo." };
  }
}

export async function POST(request: NextRequest) {
  const ip = getTrustedClientIp(request.headers);
  const ipKey = hashForRateLimit(ip);
  const rl = checkRateLimit(`manage:sub:ip:${ipKey}`, VIGILA_RATE_LIMITS.manageSubscribeIp.limit, VIGILA_RATE_LIMITS.manageSubscribeIp.windowMs);
  if (!rl.allowed) return json({ ok: false, error: "rate_limited", message: "Espera un momento antes de volver a intentarlo." }, 429);

  let body: unknown;
  try { body = await request.json(); } catch { return json({ ok: false, error: "invalid_request", message: "Solicitud no v?lida." }, 400); }
  const raw = (body || {}) as Record<string, unknown>;
  const token = raw.token;
  if (!isValidTokenFormat(token)) {
    return json({ ok: false, error: "invalid_or_expired", message: "Este enlace no es v?lido o ha caducado." }, 400);
  }
  const rlToken = checkRateLimit(`manage:sub:tok:${hashForRateLimit(token)}`, VIGILA_RATE_LIMITS.manageTokenIp.limit, VIGILA_RATE_LIMITS.manageTokenIp.windowMs);
  if (!rlToken.allowed) return json({ ok: false, error: "rate_limited", message: "Espera un momento antes de volver a intentarlo." }, 429);

  const parsed = validateManageSubscribeRequest({
    cn: raw.cn,
    nregistro: raw.nregistro,
    consent: raw.consent,
    website: raw.website,
    origin: raw.origin,
  });
  if (!parsed.ok) return json({ ok: false, error: parsed.error, message: parsed.message }, 400);
  const { cn, nregistro, website, originCode } = parsed.data;
  if (website) return json({ ok: true, status: "active", message: "Aviso activado para esta presentaci?n." }, 200);

  let ctx;
  try {
    ctx = await getManageTokenContext(token);
  } catch {
    return json({ ok: false, error: "internal_error", message: "No se ha podido activar el aviso ahora mismo." }, 500);
  }
  if (!ctx) return json({ ok: false, error: "invalid_or_expired", message: "Este enlace no es v?lido o ha caducado." }, 400);
  if (!ctx.emailConfirmedAt) return json({ ok: false, error: "not_allowed", message: "Confirma antes tu correo desde el primer aviso para gestionar m?s avisos sin una nueva confirmaci?n." }, 403);

  const pres = await fetchPresentation(nregistro, cn);
  if (!pres.ok) return json({ ok: false, error: pres.error, message: pres.message }, pres.status);
  if (pres.comerc !== true) {
    return json({ ok: false, error: "not_commercialized", message: "Esta presentaci?n no admite avisos por correo." }, 400);
  }

  let supply;
  try {
    supply = await getProblemsForCns([cn]);
  } catch {
    return json({ ok: false, error: "baseline_unavailable", message: "No hemos podido confirmar el estado actual. Int?ntalo de nuevo en unos minutos." }, 503);
  }
  const snapshot = supply.status.ok ? supply.status.snapshot : null;
  const fresh = isBaselineFresh(snapshot?.syncedAtMs ?? null, supply.status.stale, supply.status.ok, Date.now());
  if (!fresh || !snapshot || !supply.status.ok) {
    return json({ ok: false, error: "baseline_unavailable", message: "No hemos podido confirmar el estado actual. Int?ntalo de nuevo en unos minutos." }, 503);
  }
  const problems = supply.results[cn] || [];
  const baseline = buildVigilaBaselineFromProblems(problems);

  const result = await activateSubscriptionFromManageToken({
    token,
    cn,
    nregistro,
    medName: pres.medName,
    presentationName: pres.presentationName,
    labName: pres.labName,
    originCode,
    baseline: {
      status: baseline.status,
      checkedAt: new Date(),
      syncedAt: snapshot.syncedAt,
      stale: false,
      signature: baseline.signature,
      problemPayload: baseline.payload,
    },
  }).catch(() => null);

  if (!result) return json({ ok: false, error: "internal_error", message: "No se ha podido activar el aviso ahora mismo." }, 500);
  if (!result.ok) {
    if (result.reason === "invalid_or_expired") return json({ ok: false, error: "invalid_or_expired", message: "Este enlace no es v?lido o ha caducado." }, 400);
    if (result.reason === "email_not_confirmed") return json({ ok: false, error: "not_allowed", message: "Confirma antes tu correo desde el primer aviso para gestionar m?s avisos sin una nueva confirmaci?n." }, 403);
    return json({ ok: false, error: "internal_error", message: "No se ha podido activar el aviso ahora mismo." }, 500);
  }

  if (result.idempotent) {
    return json({ ok: true, status: "already_active", message: "Este medicamento ya está en tu seguimiento en Nartalis-Vigila." }, 200);
  }
  return json({ ok: true, status: "active", message: "Aviso activado para esta presentaci?n." }, 200);
}
