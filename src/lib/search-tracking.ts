import { cookies } from 'next/headers';
import { CONSENT_COOKIE_NAME, isSensitiveAnalyticsPath, parseConsentCookie } from './consent';

const ANONYMOUS_ID_COOKIE = 'nartalis_anon_id';
const SESSION_ID_COOKIE = 'nartalis_session_id';
const SESSION_LAST_ACTIVITY_COOKIE = 'nartalis_session_last_activity';

const ANONYMOUS_ID_MAX_AGE = 60 * 60 * 24 * 365; // 1 year
const SESSION_MAX_AGE = 60 * 60 * 24 * 30; // 30 days (cookie max age)
const SESSION_INACTIVITY_THRESHOLD_MS = 30 * 60 * 1000; // 30 minutes

function generateUUID(): string {
  return crypto.randomUUID();
}

async function hasAcceptedConsentCookie(): Promise<boolean> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(CONSENT_COOKIE_NAME)?.value;
  return parseConsentCookie(raw ? decodeURIComponent(raw) : null) === 'accepted';
}

export function isSensitiveTrackingSource(source: string | null | undefined, sourcePage: string | null | undefined): boolean {
  if (source === 'espacio') return true;
  if (isSensitiveAnalyticsPath(sourcePage)) return true;
  return false;
}

export function canLogPublicSearchTracking(opts: {
  consentAccepted: boolean;
  source: string | null | undefined;
  sourcePage: string | null | undefined;
}): boolean {
  if (!opts.consentAccepted) return false;
  if (opts.source === 'espacio') return false;
  const page = opts.sourcePage;
  if (!page || !page.startsWith('/')) return false;
  if (isSensitiveAnalyticsPath(page)) return false;
  return true;
}

export async function getTrackingIdsIfAllowed(opts: {
  source?: string | null;
  sourcePage?: string | null;
}): Promise<{ anonymousId: string; sessionId: string; isNewSession: boolean } | null> {
  const consentAccepted = await hasAcceptedConsentCookie();
  if (!canLogPublicSearchTracking({ consentAccepted, source: opts.source, sourcePage: opts.sourcePage })) {
    return null;
  }
  return getTrackingIds();
}

/**
 * Obtiene ambos identificadores de tracking para una request.
 * Solo debe usarse cuando ya se ha comprobado consentimiento y ruta pública permitida.
 */
export async function getTrackingIds(): Promise<{
  anonymousId: string;
  sessionId: string;
  isNewSession: boolean;
}> {
  const cookieStore = await cookies();
  const now = Date.now();

  let anonymousId = cookieStore.get(ANONYMOUS_ID_COOKIE)?.value;
  if (!anonymousId) {
    anonymousId = generateUUID();
    cookieStore.set(ANONYMOUS_ID_COOKIE, anonymousId, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: ANONYMOUS_ID_MAX_AGE,
    });
  }

  let sessionId = cookieStore.get(SESSION_ID_COOKIE)?.value;
  const lastActivityStr = cookieStore.get(SESSION_LAST_ACTIVITY_COOKIE)?.value;
  const lastActivity = lastActivityStr ? parseInt(lastActivityStr, 10) : null;

  const isNewSession = !sessionId || !lastActivity || (now - lastActivity > SESSION_INACTIVITY_THRESHOLD_MS);

  if (isNewSession || !sessionId) {
    sessionId = generateUUID();
    cookieStore.set(SESSION_ID_COOKIE, sessionId, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: SESSION_MAX_AGE,
    });
  }

  cookieStore.set(SESSION_LAST_ACTIVITY_COOKIE, String(now), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE,
  });

  return { anonymousId, sessionId, isNewSession };
}

export function isTestRequest(req: Request): boolean {
  if (process.env.NODE_ENV !== 'production' && req.headers.get('x-nartalis-test') === '1') {
    return true;
  }
  const host = req.headers.get('host') || '';
  if (host.includes('localhost') || host.includes('127.0.0.1')) {
    return true;
  }
  return false;
}

export const TRACKING_COOKIE_NAMES = {
  anonymousId: ANONYMOUS_ID_COOKIE,
  sessionId: SESSION_ID_COOKIE,
  sessionLastActivity: SESSION_LAST_ACTIVITY_COOKIE,
} as const;
