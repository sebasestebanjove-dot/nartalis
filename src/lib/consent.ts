export const CONSENT_COOKIE_NAME = "nartalis_cookie_consent";
export const CONSENT_VERSION = "cookies-v1";
export const CONSENT_MAX_AGE_DAYS = 180;
export const CONSENT_MAX_AGE_SECONDS = CONSENT_MAX_AGE_DAYS * 24 * 60 * 60;

export type ConsentChoice = "accepted" | "rejected";
export type ConsentState = ConsentChoice | "unknown";

export interface ConsentCookieValue {
  v: string;
  a: ConsentChoice;
  t: string;
  e: string;
}

const SENSITIVE_PREFIXES = ["/vigila", "/login", "/registro", "/espacio", "/admin"] as const;

export function isSensitiveAnalyticsPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  for (const base of SENSITIVE_PREFIXES) {
    if (pathname === base || pathname.startsWith(base + "/")) return true;
  }
  return false;
}

export function parseConsentCookie(raw: string | null | undefined, now = Date.now()): ConsentState {
  if (!raw) return "unknown";
  try {
    const parsed = JSON.parse(raw) as Partial<ConsentCookieValue>;
    if (parsed.v !== CONSENT_VERSION) return "unknown";
    if (parsed.a !== "accepted" && parsed.a !== "rejected") return "unknown";
    if (typeof parsed.e !== "string") return "unknown";
    const exp = Date.parse(parsed.e);
    if (!Number.isFinite(exp) || exp <= now) return "unknown";
    const ts = Date.parse(parsed.t || "");
    if (!Number.isFinite(ts)) return "unknown";
    return parsed.a;
  } catch {
    return "unknown";
  }
}

export function serializeConsentCookie(choice: ConsentChoice, now = new Date()): string {
  const exp = new Date(now.getTime() + CONSENT_MAX_AGE_SECONDS * 1000);
  const value: ConsentCookieValue = {
    v: CONSENT_VERSION,
    a: choice,
    t: now.toISOString(),
    e: exp.toISOString(),
  };
  return JSON.stringify(value);
}

export function buildConsentCookie(choice: ConsentChoice, now = new Date()): string {
  const value = encodeURIComponent(serializeConsentCookie(choice, now));
  const secure = typeof window === "undefined"
    ? process.env.NODE_ENV === "production"
    : window.location.protocol === "https:";
  const attrs = [
    `${CONSENT_COOKIE_NAME}=${value}`,
    "Path=/",
    `Max-Age=${CONSENT_MAX_AGE_SECONDS}`,
    "SameSite=Lax",
  ];
  if (secure) attrs.push("Secure");
  return attrs.join("; ");
}

export function readConsentCookieInBrowser(): ConsentState {
  if (typeof document === "undefined") return "unknown";
  const prefix = CONSENT_COOKIE_NAME + "=";
  const parts = document.cookie ? document.cookie.split(/; */) : [];
  for (const part of parts) {
    if (!part.startsWith(prefix)) continue;
    const raw = part.slice(prefix.length);
    try {
      return parseConsentCookie(decodeURIComponent(raw));
    } catch {
      return "unknown";
    }
  }
  return "unknown";
}

export function writeConsentCookieInBrowser(choice: ConsentChoice, now = new Date()): void {
  if (typeof document === "undefined") return;
  document.cookie = buildConsentCookie(choice, now);
}

export function readConsentFromCookieHeader(cookieHeader: string | null | undefined, now = Date.now()): ConsentState {
  if (!cookieHeader) return "unknown";
  const parts = cookieHeader.split(/;/);
  for (const part of parts) {
    const [name, ...rest] = part.trim().split("=");
    if (name !== CONSENT_COOKIE_NAME) continue;
    const raw = rest.join("=");
    try {
      return parseConsentCookie(decodeURIComponent(raw), now);
    } catch {
      return "unknown";
    }
  }
  return "unknown";
}

export function hasAnalyticsConsentFromRequest(req: Request, now = Date.now()): boolean {
  return readConsentFromCookieHeader(req.headers.get("cookie"), now) === "accepted";
}

const ANALYTICS_COOKIE_PATTERNS = [/^_ga($|_)/, /^_gid$/, /^_gat/, /^_clck$/, /^_clsk$/];

export function clearAnalyticsCookiesInBrowser(): void {
  if (typeof document === "undefined") return;
  const cookies = document.cookie ? document.cookie.split(/; */) : [];
  const names = new Set<string>();
  for (const part of cookies) {
    const [name] = part.split("=");
    const trimmed = (name || "").trim();
    if (!trimmed) continue;
    if (ANALYTICS_COOKIE_PATTERNS.some((re) => re.test(trimmed))) names.add(trimmed);
  }
  const secure = window.location.protocol === "https:";
  const host = window.location.hostname;
  const domains = [undefined, host, "." + host];
  for (const cookieName of names) {
    for (const domain of domains) {
      const base = `${cookieName}=; Path=/; Max-Age=0; SameSite=Lax`;
      document.cookie = secure ? base + "; Secure" : base;
      if (domain) {
        const withDomain = `${base}; Domain=${domain}`;
        document.cookie = secure ? withDomain + "; Secure" : withDomain;
      }
    }
  }
}


export function hasAnalyticsConsent(consent: ConsentState): boolean {
  return consent === 'accepted';
}
