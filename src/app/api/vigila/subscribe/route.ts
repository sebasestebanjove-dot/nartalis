import { NextRequest, NextResponse } from "next/server";
import { buildVigilaConfirmEmail, buildVigilaAlreadyActiveEmail } from "../../../../lib/vigila-email";
import { sendVigilaEmail } from "../../../../lib/vigila-mailer";
import {
  VIGILA_RATE_LIMITS,
  buildVigilaActionUrl,
  buildVigilaManageUrl,
  canSendVigilaEmailInProduction,
  checkRateLimit,
  getCooldownRemainingMs,
  getTrustedClientIp,
  getVigilaPublicBaseUrl,
  hashForRateLimit,
  isLocalOrPreviewSendDisabled,
  isVigilaRealProduction,
  isValidTokenFormat,
  validateSubscribeRequest,
} from "../../../../lib/vigila-subscription";
import { upsertPendingSubscription, createManageTokenForSubscription, getActiveSubscriptionDetailsById } from "../../../../lib/vigila-subscription-db";
import { incrementVigilaMetric } from "../../../../lib/vigila-metrics";

const NO_STORE = { "Cache-Control": "no-store" };
const GENERIC_OK = {
  ok: true,
  status: "pending_confirmation",
  message: "Si la solicitud es válida, recibirás un correo para confirmar el aviso.",
};

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}
type CimaPres = { cn?: string | number; nombre?: string; comerc?: unknown };
type CimaMed = { nombre?: string; labtitular?: string; presentaciones?: CimaPres[] };

async function fetchPresentation(nregistro: string, cn: string): Promise<
  | { ok: true; medName: string; presentationName: string; labName: string | null; comerc: unknown }
  | { ok: false; status: 400 | 503; error: string; message: string }
> {
  const cimaUrl = `https://cima.aemps.es/cima/rest/medicamento?nregistro=${encodeURIComponent(nregistro)}`;
  try {
    const res = await fetch(cimaUrl, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) return { ok: false, status: 503, error: "cima_unavailable", message: "No hemos podido verificar la presentación ahora mismo. Inténtalo de nuevo." };
    const data = (await res.json()) as CimaMed;
    const pres = Array.isArray(data?.presentaciones) ? data.presentaciones.find((p) => String(p?.cn) === cn) : null;
    if (!pres) return { ok: false, status: 400, error: "invalid_request", message: "La presentación seleccionada no es válida." };
    return {
      ok: true,
      medName: String(data?.nombre || ""),
      presentationName: String(pres?.nombre || `CN ${cn}`),
      labName: data?.labtitular ? String(data.labtitular) : null,
      comerc: pres?.comerc,
    };
  } catch {
    return { ok: false, status: 503, error: "cima_unavailable", message: "No hemos podido verificar la presentación ahora mismo. Inténtalo de nuevo." };
  }
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try { body = await request.json(); } catch { return json({ ok: false, error: "invalid_request", message: "Solicitud no válida." }, 400); }
  const parsed = validateSubscribeRequest((body || {}) as Record<string, unknown>);
  if (!parsed.ok) return json({ ok: false, error: parsed.error, message: parsed.message }, 400);
  const { cn, nregistro, email, website, originCode } = parsed.data;
  if (website) return json(GENERIC_OK, 200);

  const ip = getTrustedClientIp(request.headers);
  const ipKey = hashForRateLimit(ip);
  const emailKey = hashForRateLimit(email);
  const cnIpKey = hashForRateLimit(`${cn}|${ip}`);
  const limits = VIGILA_RATE_LIMITS;
  const rlChecks = [
    checkRateLimit(`sub:ip:${ipKey}`, limits.subscribeIp.limit, limits.subscribeIp.windowMs),
    checkRateLimit(`sub:email:${emailKey}`, limits.subscribeEmail.limit, limits.subscribeEmail.windowMs),
    checkRateLimit(`sub:cnip:${cnIpKey}`, limits.subscribeCnIp.limit, limits.subscribeCnIp.windowMs),
  ];
  if (rlChecks.some((r) => !r.allowed)) {
    return json({ ok: false, error: "rate_limited", message: "Espera un momento antes de volver a intentarlo." }, 429);
  }

  const env = process.env;
  const sendEnabled = env.VIGILA_EMAIL_SEND_ENABLED === "1";
  const baseUrl = getVigilaPublicBaseUrl(env);
  const hasConfig = Boolean((env.RESEND_API_KEY || "").trim() && (env.EMAIL_FROM_VIGILA || "").trim() && baseUrl);
  const isRealProduction = isVigilaRealProduction(env);

  if (isRealProduction) {
    if (!hasConfig || !sendEnabled || !canSendVigilaEmailInProduction(env)) {
      return json({ ok: false, error: "email_not_configured", message: "No se pueden enviar confirmaciones en este momento." }, 503);
    }
  } else {
    if (!sendEnabled) {
      return json(GENERIC_OK, 200);
    }
  }

  const pres = await fetchPresentation(nregistro, cn);
  if (!pres.ok) return json({ ok: false, error: pres.error, message: pres.message }, pres.status);
  if (pres.comerc !== true) {
    return json({ ok: false, error: "not_commercialized", message: "Esta presentación no admite avisos por correo." }, 400);
  }

  let upsert;
  try {
    upsert = await upsertPendingSubscription({
      emailNormalized: email,
      cn,
      nregistro,
      medName: pres.medName,
      presentationName: pres.presentationName,
      labName: pres.labName,
      originCode,
      cooldownActive: (createdAt) => getCooldownRemainingMs(createdAt, Date.now()) > 0,
    });
  } catch {
    if (!isRealProduction && isLocalOrPreviewSendDisabled(env)) return json(GENERIC_OK, 200);
    return json({ ok: false, error: "internal_error", message: "No se ha podido procesar la solicitud ahora mismo." }, 500);
  }

  if (upsert.kind === "active") {
    // No revelar en pantalla si el correo+CN ya est? en seguimiento.
    // Se intenta avisar al titular por correo (si est? configurado) con enlace a Mis avisos.
    try {
      const isRealProduction = isVigilaRealProduction(env);
      const sendEnabled = env.VIGILA_EMAIL_SEND_ENABLED === "1";
      const from = (env.EMAIL_FROM_VIGILA || "").trim();
      const hasConfig = Boolean((env.RESEND_API_KEY || "").trim() && from && baseUrl);
      const canSend = isRealProduction
        ? (hasConfig && sendEnabled && canSendVigilaEmailInProduction(env))
        : (sendEnabled && hasConfig && !isLocalOrPreviewSendDisabled(env));
      if (canSend && baseUrl) {
        const details = await getActiveSubscriptionDetailsById(upsert.subscriptionId);
        if (details) {
          let manageUrl: string | undefined;
          try {
            const manage = await createManageTokenForSubscription(upsert.subscriptionId);
            manageUrl = buildVigilaManageUrl(baseUrl, manage.token);
          } catch {
            console.error("vigila_manage_token_create_failed", { context: "already_active_email" });
          }
          const vigilaUrl = new URL("/vigila", baseUrl).toString();
          const content = buildVigilaAlreadyActiveEmail({
            medName: details.medName,
            presentationName: details.presentationName,
            cn: details.cn,
            labName: details.labName,
            vigilaUrl,
            manageUrl,
          });
          const sendResult = await sendVigilaEmail({
            to: details.emailNormalized,
            from,
            content,
            idempotencyKey: `vigila-already-active:${details.cn}:${details.subscriptionId}:${new Date().toISOString().slice(0, 10)}`,
          });
          if (!sendResult.ok) {
            console.error("[vigila] already_active_email_send_failed", { cn: details.cn, reason: sendResult.reason });
          }
        }
      }
    } catch {
      console.error("[vigila] already_active_email_send_failed", { reason: "unexpected" });
    }
    return json({ ok: true, status: "pending_confirmation", message: "Si la solicitud es v?lida, revisa tu correo." }, 200);
  }
  if (upsert.kind === "pending_cooldown") {
    return json(GENERIC_OK, 200);
  }

  const confirmToken = upsert.confirmToken;
  const unsubscribeToken = upsert.unsubscribeToken;
  if (!isValidTokenFormat(confirmToken) || !isValidTokenFormat(unsubscribeToken) || !baseUrl) {
    return json({ ok: false, error: "email_not_configured", message: "No se pueden enviar confirmaciones en este momento." }, 503);
  }

  const confirmUrl = buildVigilaActionUrl(baseUrl, "/vigila/confirmar", confirmToken);
  const unsubscribeUrl = buildVigilaActionUrl(baseUrl, "/vigila/baja", unsubscribeToken);
  let manageUrl: string | undefined;
  try {
    const manage = await createManageTokenForSubscription(upsert.subscriptionId);
    manageUrl = buildVigilaManageUrl(baseUrl, manage.token);
  } catch {
    console.error("vigila_manage_token_create_failed", { context: "subscribe_confirm_email" });
  }
  const content = buildVigilaConfirmEmail({
    confirmUrl,
    unsubscribeUrl,
    manageUrl,
    medName: pres.medName,
    presentationName: pres.presentationName,
    cn,
    labName: pres.labName,
  });
  const from = (env.EMAIL_FROM_VIGILA || "").trim();
  const sendResult = await sendVigilaEmail({
    to: email,
    from,
    content,
    idempotencyKey: `vigila-confirm:${upsert.subscriptionId}:${confirmToken.slice(0, 12)}`,
  });

  if (!sendResult.ok) {
    // Mantener pendiente y token de confirmaci��n vǭlido/no consumido. Solo se invalida al reintentar tras cooldown creando token nuevo.
    return json({ ok: false, error: "send_failed", message: "No se ha podido enviar el correo de confirmaci��n. Inténtalo de nuevo." }, 503);
  }

  if (upsert.kind === "pending_created" || upsert.kind === "reactivated_pending") {
    try {
      await incrementVigilaMetric({ eventName: "subscribe_pending_started", originCode });
    } catch {
      console.error("vigila_metric_increment_failed", { eventName: "subscribe_pending_started" });
    }
  }

  return json(GENERIC_OK, 200);
}
