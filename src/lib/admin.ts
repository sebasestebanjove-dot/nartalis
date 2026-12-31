import { getNartalisSession, type NartalisUser } from '@/lib/auth'

// Modelo de autorizaci?n administrativa de Nartalis.
// La autorizaci?n SIEMPRE depende de session.user.role === 'ADMIN'.
// Nunca de emails hardcodeados ni de valores enviados por el cliente.
// Excepci?n controlada (solo ruta Vigila/dashboard m?trico): Preview Vercel + flag expl?cita.

export type AdminGuardResult =
  | { ok: true; user: NartalisUser }
  | { ok: false; reason: 'no_session' | 'forbidden' }

const PREVIEW_ADMIN_USER: NartalisUser = {
  id: 'preview-admin',
  name: 'Preview admin',
  email: '',
  avatar_url: null,
  primary_provider: 'email',
  google_id: null,
  apple_sub: null,
  has_password: false,
  status: 'ACTIVE',
  plan: 'FREE',
  role: 'ADMIN',
  email_verified: false,
  created_at: '',
  last_login_at: null,
}

// Bypass SOLO para Preview Vercel + flag expl?cita. Nunca en production, nunca sin flag,
// nunca solo por NEXT_PUBLIC/hostname/query/referer.
export function isVigilaPreviewAdminEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.VERCEL_ENV === 'preview' && env.NEXT_PUBLIC_VIGILA_PREVIEW_ADMIN === '1'
}

// La misma flag controla visibilidad del enlace Admin en cliente.
export function isVigilaPreviewAdminLinkVisible(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NEXT_PUBLIC_VIGILA_PREVIEW_ADMIN === '1'
}

// Guard server-side para p?ginas y APIs administrativas (COMPORTAMIENTO ORIGINAL).
// - Sin sesi?n: { ok:false, reason:'no_session' } -> 401 en APIs, redirect /login en p?ginas
// - Sesi?n USER: { ok:false, reason:'forbidden' } -> 403 en APIs, redirect /espacio en p?ginas
// - Sesi?n ADMIN: { ok:true, user }
// Sin bypass preview. Usar solo en APIs/admin sensibles y como base del resto.
export async function requireAdmin(): Promise<AdminGuardResult> {
  const user = await getNartalisSession()
  if (!user) {
    return { ok: false, reason: 'no_session' }
  }
  if (user.role !== 'ADMIN') {
    return { ok: false, reason: 'forbidden' }
  }
  return { ok: true, user }
}

// SOLO para /admin (pesta?a Vigila) y GET /api/admin/vigila-metrics.
// Permite: Preview Vercel + NEXT_PUBLIC_VIGILA_PREVIEW_ADMIN=1, o sesi?n ADMIN real.
// Production+flag, Preview sin flag, flag sin VERCEL_ENV=preview => denegado sin ADMIN real.
export async function requireAdminOrVigilaPreview(env: NodeJS.ProcessEnv = process.env): Promise<AdminGuardResult> {
  if (isVigilaPreviewAdminEnabled(env)) {
    return { ok: true, user: PREVIEW_ADMIN_USER }
  }
  return requireAdmin()
}

export function isAdminUser(user: Pick<NartalisUser, 'role'> | null): boolean {
  return !!user && user.role === 'ADMIN'
}

// Respuesta JSON est?ndar para denegar acceso en APIs administrativas.
export function adminUnauthorized(reason: 'no_session' | 'forbidden') {
  return reason === 'forbidden'
    ? { error: 'Forbidden', status: 403 as const }
    : { error: 'No autorizado', status: 401 as const }
}
