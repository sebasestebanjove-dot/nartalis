import type { Metadata } from 'next';
import FarmaWrapper from '@/components/farma/FarmaWrapper';
import { getNartalisSession, toPublicUser } from '@/lib/auth';

export const metadata: Metadata = {
  title: 'Nartalis - Información oficial de medicamentos | AEMPS',
  description: 'Consulta información oficial de medicamentos basada en datos de la AEMPS. Busca medicamentos, consulta prospectos y encuentra información clara y fiable en Nartalis.',
  robots: { index: true, follow: true },
  alternates: { canonical: 'https://nartalis.com/' },
  openGraph: {
    type: 'website',
    siteName: 'Nartalis',
    locale: 'es_ES',
    url: 'https://nartalis.com/',
    title: 'Nartalis - Información oficial de medicamentos | AEMPS',
    description: 'Consulta información oficial de medicamentos basada en datos de la AEMPS. Busca medicamentos, consulta prospectos y encuentra información clara y fiable en Nartalis.',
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
    title: 'Nartalis - Información oficial de medicamentos | AEMPS',
    description: 'Consulta información oficial de medicamentos basada en datos de la AEMPS. Busca medicamentos, consulta prospectos y encuentra información clara y fiable en Nartalis.',
  },
};

export const dynamic = 'force-dynamic';

const WEB_SITE_LD_JSON = JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: 'Nartalis',
  url: 'https://nartalis.com/',
  potentialAction: {
    '@type': 'SearchAction',
    target: 'https://nartalis.com/?q={search_term_string}',
    'query-input': 'required name=search_term_string',
  },
});

const ORG_LD_JSON = JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: 'Nartalis',
  url: 'https://nartalis.com/',
  description: 'Portal de consulta de informaci\u00f3n sobre medicamentos basado en datos oficiales de la AEMPS (CIMA).',
});

export default async function FarmaPage() {
  const user = await getNartalisSession();
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: WEB_SITE_LD_JSON }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ORG_LD_JSON }} />
      <FarmaWrapper initialSessionUser={user ? toPublicUser(user) : null} />
    </>
  );
}
