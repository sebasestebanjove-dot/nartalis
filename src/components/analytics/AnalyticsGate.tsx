'use client';

import { usePathname } from 'next/navigation';
import Script from 'next/script';
import { Analytics } from '@vercel/analytics/next';
import AnalyticsUserId from '../auth/AnalyticsUserId';
import ProductViewEvents from '../ProductViewEvents';

const EXCLUDED_EXACT = new Set(['/vigila', '/login', '/registro', '/espacio', '/admin']);

export function isAnalyticsExcludedPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  if (EXCLUDED_EXACT.has(pathname)) return true;
  for (const base of EXCLUDED_EXACT) {
    if (pathname.startsWith(base + '/')) return true;
  }
  return false;
}

export default function AnalyticsGate() {
  const pathname = usePathname() || '';
  if (isAnalyticsExcludedPath(pathname)) return null;
  return (
    <>
      {process.env.NEXT_PUBLIC_GA_ID && (
        <>
          <Script src={`https://www.googletagmanager.com/gtag/js?id=${process.env.NEXT_PUBLIC_GA_ID}`} strategy="afterInteractive" />
          <Script id="ga-init" strategy="afterInteractive">{`window.dataLayer = window.dataLayer || []; function gtag(){dataLayer.push(arguments);} gtag('js', new Date()); gtag('config', '${process.env.NEXT_PUBLIC_GA_ID}');`}</Script>
        </>
      )}
      {process.env.NEXT_PUBLIC_CLARITY_ID && (
        <Script id="microsoft-clarity" strategy="afterInteractive" dangerouslySetInnerHTML={{ __html: `(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window, document, "clarity", "script", "${process.env.NEXT_PUBLIC_CLARITY_ID}");` }} />
      )}
      <AnalyticsUserId />
      <ProductViewEvents />
      <Analytics />
    </>
  );
}
