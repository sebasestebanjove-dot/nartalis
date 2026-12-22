'use client';

import { usePathname } from 'next/navigation';
import Script from 'next/script';
import { Analytics } from '@vercel/analytics/next';
import ProductViewEvents from '../ProductViewEvents';
import { useConsent } from './ConsentProvider';
import { isSensitiveAnalyticsPath, type ConsentState } from '../../lib/consent';

const EXCLUDED_EXACT = new Set(['/vigila', '/login', '/registro', '/espacio', '/admin']);

export function isAnalyticsExcludedPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  if (isSensitiveAnalyticsPath(pathname)) return true;
  if (EXCLUDED_EXACT.has(pathname)) return true;
  for (const base of EXCLUDED_EXACT) {
    if (pathname.startsWith(base + '/')) return true;
  }
  return false;
}

export function shouldLoadAnalytics(consent: ConsentState, pathname: string | null | undefined): boolean {
  return consent === 'accepted' && !isAnalyticsExcludedPath(pathname);
}

export default function AnalyticsGate() {
  const pathname = usePathname() || '';
  const { consent } = useConsent();
  if (!shouldLoadAnalytics(consent, pathname)) return null;
  return (
    <>
      {process.env.NEXT_PUBLIC_GA_ID && (
        <>
          <Script src={`https://www.googletagmanager.com/gtag/js\u003fid=${process.env.NEXT_PUBLIC_GA_ID}`} strategy="afterInteractive" />
          <Script id="ga-init" strategy="afterInteractive">{`window.dataLayer = window.dataLayer || []; function gtag(){dataLayer.push(arguments);} gtag('js', new Date()); gtag('config', '${process.env.NEXT_PUBLIC_GA_ID}', { send_page_view: false });`}</Script>
        </>
      )}
      <ProductViewEvents />
      <Analytics />
    </>
  );
}
