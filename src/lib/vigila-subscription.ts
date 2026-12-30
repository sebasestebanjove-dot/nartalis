import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { normalizeCnValue, normalizeNregistroValue } from "./vigila-cn";
import { buildProblemState } from "./vigila-scan";
import { normalizeMetricOrigin } from "./vigila-metrics";

export const VIGILA_CONSENT_VERSION = "vigila-v1";
export const VIGILA_CONSENT_TEXT =
  "Quiero recibir un correo de Nartalis si cambia el estado oficial de suministro AEMPS/CIMA de esta presentación. Puedo darme de baja en cualquier momento.";
export const VIGILA_CONSENT_SOURCE = "vigila_web";
export const VIGILA_CONFIRM_TTL_MS = 48 * 60 * 60 * 1000;
export const VIGILA_RESEND_COOLDOWN_MS = 120 * 1000;
export const VIGILA_BASELINE_MAX_AGE_MS = 15 * 60 * 1000;
export const VIGILA_TOKEN_BYTES = 32;
export const VIGILA_MANAGE_TOKEN_TTL_MS = 90 * 24 * 60 * 60 * 1000;

export const VIGILA_RATE_LIMITS = {
  subscribeIp: { limit: 5, windowMs: 10 * 60 * 1000 },
  subscribeEmail: { limit: 3, windowMs: 10 * 60 * 1000 },
  subscribeCnIp: { limit: 3, windowMs: 10 * 60 * 1000 },
  confirmIp: { limit: 20, windowMs: 10 * 60 * 1000 },
  unsubscribeIp: { limit: 20, windowMs: 10 * 60 * 1000 },
  unsubscribeAllIp: { limit: 10, windowMs: 10 * 60 * 1000 },
  manageIp: { limit: 30, windowMs: 10 * 60 * 1000 },
  manageTokenIp: { limit: 30, windowMs: 10 * 60 * 1000 },
  manageSubscribeIp: { limit: 10, windowMs: 10 * 60 * 1000 },
  manageRequestLinkIp: { limit: 5, windowMs: 10 * 60 * 1000 },
  manageRequestLinkEmail: { limit: 3, windowMs: 10 * 60 * 1000 },
} as const;

export type VigilaSubscriptionStatus = "pending_confirmation" | "active" | "unsubscribed";
export type VigilaTokenPurpose = "confirm" | "unsubscribe";

export type SubscribeRequestInput = {
  cn?: unknown;
  nregistro?: unknown;
  email?: unknown;
  consent?: unknown;
  website?: unknown;
  origin?: unknown;
};

export type NormalizedSubscribeInput = {
  cn: string;
  nregistro: string;
  email: string;
  consent: true;
  website: string;
  originCode: string;
};

export type NormalizedManageSubscribeInput = {
  cn: string;
  nregistro: string;
  consent: true;
  website: string;
  originCode: string;
};

export type ValidationError = { ok: false; status: 400; error: string; message: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  if (!email || email.length > 254) return null;
  if (!EMAIL_RE.test(email)) return null;
  return email;
}

export function validateSubscribeRequest(input: SubscribeRequestInput): { ok: true; data: NormalizedSubscribeInput } | ValidationError {
  const cn = normalizeCnValue(input.cn);
  const nregistro = normalizeNregistroValue(input.nregistro);
  const email = normalizeEmail(input.email);
  const consent = input.consent === true;
  const website = typeof input.website === "string" ? input.website.trim() : "";
  const originCode = normalizeMetricOrigin(input.origin);

  if (!cn || !nregistro) {
    return { ok: false, status: 400, error: "invalid_request", message: "La presentaci\u00f3n seleccionada no es v\u00e1lida." };
  }
  if (!email) {
    return { ok: false, status: 400, error: "invalid_email", message: "Revisa el correo electr\u00f3nico." };
  }
  if (!consent) {
    return { ok: false, status: 400, error: "consent_required", message: "Necesitamos tu consentimiento para enviarte este aviso." };
  }
  return { ok: true, data: { cn, nregistro, email, consent: true, website, originCode } };
}

export function validateManageSubscribeRequest(input: SubscribeRequestInput): { ok: true; data: NormalizedManageSubscribeInput } | ValidationError {
  const cn = normalizeCnValue(input.cn);
  const nregistro = normalizeNregistroValue(input.nregistro);
  const consent = input.consent === true;
  const website = typeof input.website === "string" ? input.website.trim() : "";
  const originCode = normalizeMetricOrigin(input.origin);

  if (!cn || !nregistro) {
    return { ok: false, status: 400, error: "invalid_request", message: "La presentaci\u00f3n seleccionada no es v\u00e1lida." };
  }
  if (!consent) {
    return { ok: false, status: 400, error: "consent_required", message: "Necesitamos tu consentimiento para enviarte este aviso." };
  }
  return { ok: true, data: { cn, nregistro, consent: true, website, originCode } };
}

export function isCommercializedValue(comerc: unknown): boolean {
  return comerc === true;
}

export function getCommercializationBlockReason(comerc: unknown): "not_commercialized" | "unknown" | null {
  if (comerc === true) return null;
  if (comerc === false) return "not_commercialized";
  return "unknown";
}

export function generateActionToken(): string {
  return randomBytes(VIGILA_TOKEN_BYTES).toString("base64url");
}

export function hashActionToken(token: string): Buffer {
  return createHash("sha256").update(token, "utf8").digest();
}

export function tokenHashHex(token: string): string {
  return hashActionToken(token).toString("hex");
}

export function isValidTokenFormat(token: unknown): token is string {
  if (typeof token !== "string") return false;
  if (!/^[A-Za-z0-9_-]{43,64}$/.test(token)) return false;
  try {
    const buf = Buffer.from(token, "base64url");
    return buf.length === VIGILA_TOKEN_BYTES;
  } catch {
    return false;
  }
}

export function safeEqualTokenHash(a: Buffer, b: Buffer): boolean {
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function getConfirmExpiresAt(now = new Date()): Date {
  return new Date(now.getTime() + VIGILA_CONFIRM_TTL_MS);
}

export function isConfirmTokenExpired(expiresAt: Date | string | null, now = new Date()): boolean {
  if (!expiresAt) return true;
  const d = typeof expiresAt === "string" ? new Date(expiresAt) : expiresAt;
  if (Number.isNaN(d.getTime())) return true;
  return d.getTime() <= now.getTime();
}

export function getManageTokenExpiresAt(now = new Date()): Date {
  return new Date(now.getTime() + VIGILA_MANAGE_TOKEN_TTL_MS);
}

export function isManageTokenExpired(expiresAt: Date | string | null, now = new Date()): boolean {
  if (!expiresAt) return true;
  const d = typeof expiresAt === "string" ? new Date(expiresAt) : expiresAt;
  if (Number.isNaN(d.getTime())) return true;
  return d.getTime() <= now.getTime();
}

export function isBaselineFresh(syncedAtMs: number | null | undefined, stale: boolean, ok: boolean, nowMs: number): boolean {
  if (!ok || stale) return false;
  if (typeof syncedAtMs !== "number" || !Number.isFinite(syncedAtMs)) return false;
  return nowMs - syncedAtMs <= VIGILA_BASELINE_MAX_AGE_MS;
}

export function hashForRateLimit(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex").slice(0, 24);
}

export function getTrustedClientIp(headers: Headers): string {
  const vercelFwd = headers.get("x-vercel-forwarded-for");
  const realIp = headers.get("x-real-ip");
  const raw = vercelFwd || realIp || "";
  const first = raw.split(",")[0]?.trim() || "";
  if (!first) return "unknown";
  const safe = first.replace(/[^a-fA-F0-9:.\-]/g, "").slice(0, 80);
  return safe || "unknown";
}

type Bucket = { count: number; resetAt: number };
const rateBuckets = new Map<string, Bucket>();

export function checkRateLimit(key: string, limit: number, windowMs: number, nowMs = Date.now()): { allowed: boolean; remaining: number } {
  const existing = rateBuckets.get(key);
  if (!existing || existing.resetAt <= nowMs) {
    rateBuckets.set(key, { count: 1, resetAt: nowMs + windowMs });
    return { allowed: true, remaining: limit - 1 };
  }
  if (existing.count >= limit) return { allowed: false, remaining: 0 };
  existing.count += 1;
  return { allowed: true, remaining: Math.max(0, limit - existing.count) };
}

export function _resetRateLimitForTests(): void {
  rateBuckets.clear();
}

export function getVigilaPublicBaseUrl(env: NodeJS.ProcessEnv = process.env): string | null {
  const raw = (env.VIGILA_PUBLIC_BASE_URL || "").trim();
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const isLocal = url.protocol === "http:" && url.hostname === "localhost" && url.port === "3011";
  const isHttps = url.protocol === "https:";
  if (!isLocal && !isHttps) return null;
  if (url.username || url.password || url.search || url.hash) return null;
  if (url.pathname !== "/" && url.pathname !== "") return null;
  return url.origin;
}

export function buildVigilaBaselineFromProblems(problems: Array<{ tipoProblemaSuministro?: number; fini: number | null; ffin: number | null; observ: string }>) {
  return buildProblemState(problems);
}

export function timingSafeEqualString(a: string, b: string): boolean {
  const ab = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

export function buildVigilaActionUrl(baseUrl: string, path: "/vigila/confirmar" | "/vigila/baja", token: string): string {
  const u = new URL(path, baseUrl);
  u.searchParams.set("token", token);
  return u.toString();
}

export function buildVigilaManageUrl(baseUrl: string, token: string): string {
  const u = new URL("/vigila/mis-avisos", baseUrl);
  u.searchParams.set("token", token);
  return u.toString();
}

export function maskEmailForDisplay(email: string): string {
  const [localRaw = "", domainRaw = ""] = email.split("@");
  const local = localRaw || "x";
  const domainParts = domainRaw.split(".");
  const domainName = domainParts[0] || "x";
  const tld = domainParts.length > 1 ? domainParts.slice(1).join(".") : "";
  const localMasked = local.length <= 1 ? "*" : `${local.slice(0, 1)}${"*".repeat(Math.min(local.length - 1, 3))}`;
  const domainMasked = domainName.length <= 1 ? "*" : `${domainName.slice(0, 1)}${"*".repeat(Math.min(domainName.length - 1, 3))}`;
  return tld ? `${localMasked}@${domainMasked}.${tld}` : `${localMasked}@${domainMasked}`;
}

export function isVigilaEmailSendEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return (env.VIGILA_EMAIL_SEND_ENABLED || "").trim() === "1";
}

export function hasVigilaEmailConfig(env: NodeJS.ProcessEnv = process.env): boolean {
  const key = (env.RESEND_API_KEY || "").trim();
  const from = (env.EMAIL_FROM_VIGILA || "").trim();
  const base = getVigilaPublicBaseUrl(env);
  return Boolean(key && from && base);
}

export function canSendVigilaEmailInProduction(env: NodeJS.ProcessEnv = process.env): boolean {
  return hasVigilaEmailConfig(env) && isVigilaEmailSendEnabled(env);
}

export function isVigilaAlertSendEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return (env.VIGILA_ALERT_SEND_ENABLED || "").trim() === "1";
}

export function isVigilaAlertTestMode(env: NodeJS.ProcessEnv = process.env): boolean {
  return (env.VIGILA_ALERT_TEST_MODE || "").trim() === "1";
}

export function parseVigilaAlertTestAllowlist(env: NodeJS.ProcessEnv = process.env): string[] {
  const raw = (env.VIGILA_ALERT_TEST_TO || "").trim();
  if (!raw) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of raw.split(/[\s,;]+/)) {
    const email = normalizeEmail(part);
    if (!email || seen.has(email)) continue;
    seen.add(email);
    out.push(email);
  }
  return out;
}

export function isVigilaLocalDevRuntime(env: NodeJS.ProcessEnv = process.env): boolean {
  const vercelEnv = (env.VERCEL_ENV || "").trim();
  if (vercelEnv) return false;
  if ((env.CI || "").trim() === "1" || (env.CI || "").trim().toLowerCase() === "true") return false;
  return env.NODE_ENV !== "production";
}

export function canRunVigilaAlertDrainInEnvironment(env: NodeJS.ProcessEnv = process.env): boolean {
  if (isVigilaRealProduction(env)) return false;
  if (isVigilaPreviewOrDevelopment(env)) return false;
  return isVigilaLocalDevRuntime(env);
}

export function getVigilaAlertBaseUrl(env: NodeJS.ProcessEnv = process.env): string | null {
  const raw = (env.VIGILA_PUBLIC_BASE_URL || "").trim();
  if (!raw) return null;
  let url: URL;
  try { url = new URL(raw); } catch { return null; }
  const isLocal = url.protocol === "http:" && url.hostname === "localhost" && url.port === "3011";
  if (!isLocal) return null;
  if (url.username || url.password || url.search || url.hash) return null;
  if (url.pathname !== "/" && url.pathname !== "") return null;
  if (!isVigilaAlertTestMode(env)) return null;
  if (!canRunVigilaAlertDrainInEnvironment(env)) return null;
  return url.origin;
}

export function hasVigilaAlertSendConfig(env: NodeJS.ProcessEnv = process.env): boolean {
  const key = (env.RESEND_API_KEY || "").trim();
  const from = (env.EMAIL_FROM_VIGILA || "").trim();
  const base = getVigilaAlertBaseUrl(env);
  return Boolean(key && from && base);
}

export function isVigilaPreviewOrDevelopment(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.VERCEL_ENV === "preview" || env.VERCEL_ENV === "development";
}

export function isVigilaRealProduction(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NODE_ENV === "production" && !isVigilaPreviewOrDevelopment(env);
}

export function isLocalOrPreviewSendDisabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return !isVigilaRealProduction(env) && !isVigilaEmailSendEnabled(env);
}

export function getCooldownRemainingMs(lastSentAt: Date | string | null, nowMs = Date.now()): number {
  if (!lastSentAt) return 0;
  const d = typeof lastSentAt === "string" ? new Date(lastSentAt) : lastSentAt;
  if (Number.isNaN(d.getTime())) return 0;
  const remaining = d.getTime() + VIGILA_RESEND_COOLDOWN_MS - nowMs;
  return remaining > 0 ? remaining : 0;
}
