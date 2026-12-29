import type { Metadata } from 'next';
import FarmaWrapper from '@/components/farma/FarmaWrapper';
import BuscaShell from '@/components/farma/BuscaShell';
import { getNartalisSession, toPublicUser } from '@/lib/auth';

export const metadata: Metadata = {
  title: 'Buscar medicamentos | Nartalis',
  description: 'Busca medicamentos y consulta prospectos y fichas t?cnicas con informaci?n oficial de la AEMPS (CIMA).',
  robots: { index: true, follow: true },
  alternates: { canonical: 'https://nartalis.com/buscar' },
};

export const dynamic = 'force-dynamic';

export default async function BuscarPage() {
  const user = await getNartalisSession();
  return (
    <BuscaShell>
      <style dangerouslySetInnerHTML={{__html: `
        footer { display: none !important; }
        .farma-search-layout { display: block !important; max-width: 100% !important; margin: 0 !important; padding: 0 !important; background: transparent !important; min-height: 0 !important; height: auto !important; }
        .farma-search-layout .farma-search-main { max-width: 100% !important; width: 100% !important; margin: 0 !important; padding: 0 !important; background: transparent !important; min-height: 0 !important; }
        .farma-search-layout .farma-search-sidebar,
        .farma-search-layout .farma-hero-logo,
        .farma-search-layout .farma-hero-brand,
        .farma-search-layout .farma-hero-h1,
        .farma-search-layout .farma-hero-sub,
        .farma-search-layout div:has(> .farma-hero-h1),
        .farma-search-layout div:has(> .farma-hero-brand) { display: none !important; height: 0 !important; margin: 0 !important; padding: 0 !important; overflow: hidden !important; }
        /* hide only specific legacy blocks (not ancestors of search input) */
        .farma-search-layout div:has(> a.ps-cta),
        .farma-search-layout div:has(> nav a[href="/medicamentos"]) { display: none !important; height: 0 !important; margin: 0 !important; padding: 0 !important; overflow: hidden !important; }
        .farma-search-layout .farma-search-main h2 { display: none !important; height: 0 !important; margin: 0 !important; padding: 0 !important; overflow: hidden !important; }
        .farma-search-layout .farma-search-initial { min-height: 0 !important; height: auto !important; padding: 0 !important; margin: 0 !important; background: transparent !important; gap: 0 !important; align-items: stretch !important; }
      `}} />
      <FarmaWrapper initialSessionUser={user ? toPublicUser(user) : null} />
    </BuscaShell>
  );
}
