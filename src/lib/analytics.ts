import { readConsentCookieInBrowser } from './consent';

type AnalyticsParams = Record<string, string | number | boolean>;

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
  }
}

function hasAnalyticsConsent(): boolean {
  return readConsentCookieInBrowser() === 'accepted';
}

export function track(event: string, params: AnalyticsParams = {}): void {
  if (typeof window === 'undefined') return;
  if (!hasAnalyticsConsent()) return;
  if (typeof window.gtag !== 'function') return;
  window.gtag('event', event, params);
}

export function setUserId(userId: string | null): void {
  void userId;
  return;
}
