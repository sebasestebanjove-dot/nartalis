import type { Metadata } from 'next';
import VigilaShell from '@/components/vigila/VigilaShell';

export const metadata: Metadata = {
  title: 'Nartalis Vigila - Avisos de suministro de medicamentos',
  description: 'Busca tu medicamento, elige la presentación exacta por CN y consulta el estado oficial de suministro AEMPS/CIMA. Recibe un aviso si cambia.',
  robots: { index: true, follow: true },
  alternates: { canonical: 'https://nartalis.com/' },
  openGraph: {
    type: 'website',
    siteName: 'Nartalis',
    locale: 'es_ES',
    url: 'https://nartalis.com/',
    title: 'Nartalis Vigila - Avisos de suministro de medicamentos',
    description: 'Busca tu medicamento, elige la presentación exacta por CN y consulta el estado oficial de suministro AEMPS/CIMA. Recibe un aviso si cambia.',
    images: [
      {
        url: '/logos/logo_ok_2026.png',
        width: 1254,
        height: 1254,
        alt: 'Nartalis',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Nartalis Vigila - Avisos de suministro de medicamentos',
    description: 'Busca tu medicamento, elige la presentación exacta por CN y consulta el estado oficial de suministro AEMPS/CIMA. Recibe un aviso si cambia.',
  },
};

export const dynamic = 'force-dynamic';

const WEB_SITE_LD_JSON = JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: 'Nartalis',
  url: 'https://nartalis.com/',
});

const ORG_LD_JSON = JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: 'Nartalis',
  url: 'https://nartalis.com/',
  description: 'Portal de consulta de informaci\u00f3n sobre medicamentos basado en datos oficiales de la AEMPS (CIMA).',
});

export default function HomePage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: WEB_SITE_LD_JSON }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ORG_LD_JSON }} />
      <VigilaShell />
    </>
  );
}
