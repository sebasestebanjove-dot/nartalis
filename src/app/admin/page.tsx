import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { toPublicUser } from '@/lib/auth'
import { isVigilaPreviewAdminEnabled, requireAdminOrVigilaPreview } from '@/lib/admin'
import AdminLayout from '@/components/admin/AdminLayout'

export const metadata: Metadata = {
  title: 'Administraci?n ? Nartalis',
  robots: { index: false, follow: false, nocache: true },
}

export const dynamic = 'force-dynamic'

export default async function AdminPage() {
  const guard = await requireAdminOrVigilaPreview()
  if (!guard.ok) {
    if (guard.reason === 'no_session') redirect('/login?next=/admin')
    redirect('/espacio')
  }

  const previewVigilaOnly = isVigilaPreviewAdminEnabled()
  return <AdminLayout sessionUser={toPublicUser(guard.user)} previewVigilaOnly={previewVigilaOnly} />
}
