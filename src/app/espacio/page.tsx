import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { getNartalisSession } from '@/lib/auth';
import EspacioDashboard from '@/components/espacio/EspacioDashboard';
import EspacioSaveResolver from '@/components/espacio/EspacioSaveResolver';
import AuthResultTracker from '@/components/auth/AuthResultTracker';
import EspacioCleanUrl from '@/components/auth/EspacioCleanUrl';
import { sql } from '@/lib/db';

export const metadata: Metadata = {
  title: 'Tu espacio personal | Nartalis',
  robots: { index: false, follow: true },
};

export const dynamic = 'force-dynamic';

type EspacioSearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

export default async function EspacioPage({ searchParams }: { searchParams: EspacioSearchParams }) {
  const user = await getNartalisSession();
  if (!user) {
    redirect('/registro');
  }

  const sp = await searchParams;
  const welcome = sp.welcome === '1';
  const medicamentos = await sql`SELECT nregistro, nombre, is_favorite, EXISTS(SELECT 1 FROM vigila_subscribers vs JOIN vigila_subscriptions v ON v.subscriber_id=vs.id WHERE vs.email_normalized=lower(${user.email}) AND v.nregistro=nartalis_user_medicamentos.nregistro AND v.status='active') AS in_vigila FROM nartalis_user_medicamentos WHERE user_id = ${user.id} ORDER BY created_at DESC`;
  const consultas = await sql`SELECT nregistro, nombre, consulted_at::text AS consulted_at FROM nartalis_user_consultas WHERE user_id = ${user.id} ORDER BY consulted_at DESC LIMIT 20`;

  return (
    <>
      <EspacioDashboard name={user.name || 'Mi cuenta'} welcome={welcome} role={user.role} plan={user.plan} email={user.email} primaryProvider={user.primary_provider} hasPassword={user.has_password} emailVerified={user.email_verified} medicamentos={medicamentos} consultas={consultas} />
      <Suspense fallback={null}>
        <EspacioSaveResolver />
        <AuthResultTracker result="success" />
      </Suspense>
      <EspacioCleanUrl />
    </>
  );
}
