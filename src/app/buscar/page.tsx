import type { Metadata } from 'next';
import FarmaWrapper from '@/components/farma/FarmaWrapper';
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
  return <FarmaWrapper initialSessionUser={user ? toPublicUser(user) : null} />;
}
