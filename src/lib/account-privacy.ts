import { NextRequest } from 'next/server'
import { sql } from './db'
import { scryptSync, timingSafeEqual } from 'node:crypto'
import type { NartalisUser } from './auth'

function verifyPassword(password: string, stored: string): boolean {
  const [salt, key] = stored.split(':')
  if (!salt || !key || salt.length !== 32 || key.length !== 128) return false
  const hash = scryptSync(password, salt, 64).toString('hex')
  return timingSafeEqual(Buffer.from(hash), Buffer.from(key))
}
import { checkRateLimit, getTrustedClientIp, hashForRateLimit } from './vigila-subscription'

export const ACCOUNT_PRIVACY_SCHEMA_VERSION = 'nartalis-account-export-v1'
export const ACCOUNT_EXPORT_SCOPE = 'nartalis-account'
export const ACCOUNT_EXPORT_MAX_BYTES = 5 * 1024 * 1024
export const DELETE_CONFIRMATION = 'BORRAR'
export const PRIVACY_CONTACT_EMAIL = 'privacidad@nartalis.com'

const EXPORT_LIMIT = { limit: 5, windowMs: 10 * 60 * 1000 }
const DELETE_LIMIT = { limit: 3, windowMs: 10 * 60 * 1000 }

export type ReauthFailureCode = 'invalid_credentials' | 'reauth_unavailable' | 'invalid_request'

export type ReauthResult =
  | { ok: true }
  | { ok: false; status: 400 | 401 | 403; code: ReauthFailureCode; message: string }

export function hasSameSiteOrigin(request: NextRequest): boolean {
  const origin = request.headers.get('origin')
  if (origin) {
    try {
      return new URL(origin).origin === request.nextUrl.origin
    } catch {
      return false
    }
  }
  const referer = request.headers.get('referer')
  if (referer) {
    try {
      return new URL(referer).origin === request.nextUrl.origin
    } catch {
      return false
    }
  }
  return true
}

export function hasRequiredPrivacyHeader(request: NextRequest): boolean {
  return request.headers.get('x-nartalis-privacy-action') === '1'
}

export function validatePrivacyRequestSecurity(request: NextRequest): { ok: true } | { ok: false; status: 403; error: 'csrf_invalid'; message: string } {
  if (!hasRequiredPrivacyHeader(request) || !hasSameSiteOrigin(request)) {
    return { ok: false, status: 403, error: 'csrf_invalid', message: 'Solicitud no válida.' }
  }
  return { ok: true }
}

export function parsePasswordBody(body: unknown): { ok: true; password: string } | { ok: false; status: 400; error: 'invalid_request'; message: string } {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { ok: false, status: 400, error: 'invalid_request', message: 'Body inválido.' }
  }
  const payload = body as Record<string, unknown>
  const allowed = new Set(['password'])
  for (const key of Object.keys(payload)) {
    if (!allowed.has(key)) return { ok: false, status: 400, error: 'invalid_request', message: 'Body inválido.' }
  }
  if (typeof payload.password !== 'string' || !payload.password) {
    return { ok: false, status: 400, error: 'invalid_request', message: 'Introduce tu contraseña para continuar.' }
  }
  return { ok: true, password: payload.password }
}

export function parseDeleteBody(body: unknown): { ok: true; password: string; confirmation: 'BORRAR' } | { ok: false; status: 400; error: 'invalid_request'; message: string } {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { ok: false, status: 400, error: 'invalid_request', message: 'Body inválido.' }
  }
  const payload = body as Record<string, unknown>
  const allowed = new Set(['password', 'confirmation'])
  for (const key of Object.keys(payload)) {
    if (!allowed.has(key)) return { ok: false, status: 400, error: 'invalid_request', message: 'Body inválido.' }
  }
  if (typeof payload.password !== 'string' || !payload.password) {
    return { ok: false, status: 400, error: 'invalid_request', message: 'Introduce tu contraseña para continuar.' }
  }
  if (payload.confirmation !== DELETE_CONFIRMATION) {
    return { ok: false, status: 400, error: 'invalid_request', message: 'Escribe BORRAR para confirmar la eliminación.' }
  }
  return { ok: true, password: payload.password, confirmation: DELETE_CONFIRMATION }
}

export async function reauthenticateUserById(userId: string, password: string): Promise<ReauthResult> {
  const rows = await sql`SELECT password_hash FROM nartalis_users WHERE id = ${userId}`
  const hash = (rows[0] as { password_hash?: string | null } | undefined)?.password_hash
  if (!hash) {
    return {
      ok: false,
      status: 403,
      code: 'reauth_unavailable',
      message: `Esta cuenta no tiene una contraseña de Nartalis. Para ejercer tus derechos, escribe a ${PRIVACY_CONTACT_EMAIL}.`,
    }
  }
  if (!verifyPassword(password, hash)) {
    return { ok: false, status: 401, code: 'invalid_credentials', message: 'La contraseña no es correcta.' }
  }
  return { ok: true }
}

export function checkAccountPrivacyRateLimit(kind: 'export' | 'delete', userId: string, request: NextRequest): { allowed: boolean } {
  const ip = getTrustedClientIp(request.headers)
  const ipKey = hashForRateLimit(ip)
  const userKey = hashForRateLimit(userId)
  const cfg = kind === 'export' ? EXPORT_LIMIT : DELETE_LIMIT
  const userCheck = checkRateLimit(`acct:${kind}:user:${userKey}`, cfg.limit, cfg.windowMs)
  const ipCheck = checkRateLimit(`acct:${kind}:ip:${ipKey}`, cfg.limit * 2, cfg.windowMs)
  return { allowed: userCheck.allowed && ipCheck.allowed }
}

export type AccountExportPayload = {
  schemaVersion: string
  exportedAt: string
  scope: typeof ACCOUNT_EXPORT_SCOPE
  account: {
    name: string
    email: string
    plan: string
    status: string
    emailVerified: boolean
    primaryProvider: string
    createdAt: string | null
    updatedAt: string | null
    lastLoginAt: string | null
  }
  savedMedicines: Array<{
    nregistro: string
    nombre: string
    isFavorite: boolean
    createdAt: string | null
    updatedAt: string | null
  }>
  consultations: Array<{
    nregistro: string
    nombre: string
    consultedAt: string | null
  }>
}

export function buildAccountExportPayload(data: {
  user: NartalisUser & { updated_at?: string | null }
  medicines: Array<Record<string, unknown>>
  consultations: Array<Record<string, unknown>>
  exportedAt?: Date
}): AccountExportPayload {
  return {
    schemaVersion: ACCOUNT_PRIVACY_SCHEMA_VERSION,
    exportedAt: (data.exportedAt || new Date()).toISOString(),
    scope: ACCOUNT_EXPORT_SCOPE,
    account: {
      name: data.user.name,
      email: data.user.email,
      plan: data.user.plan,
      status: data.user.status,
      emailVerified: data.user.email_verified,
      primaryProvider: data.user.primary_provider,
      createdAt: data.user.created_at ?? null,
      updatedAt: data.user.updated_at ?? null,
      lastLoginAt: data.user.last_login_at ?? null,
    },
    savedMedicines: data.medicines.map((m) => ({
      nregistro: String(m.nregistro ?? ''),
      nombre: String(m.nombre ?? ''),
      isFavorite: Boolean(m.is_favorite),
      createdAt: (m.created_at as string | null) ?? null,
      updatedAt: (m.updated_at as string | null) ?? null,
    })),
    consultations: data.consultations.map((c) => ({
      nregistro: String(c.nregistro ?? ''),
      nombre: String(c.nombre ?? ''),
      consultedAt: (c.consulted_at as string | null) ?? null,
    })),
  }
}

export function assertExportSize(payload: AccountExportPayload): { ok: true; json: string } | { ok: false; status: 413; error: 'export_too_large'; message: string } {
  const json = JSON.stringify(payload)
  const bytes = new TextEncoder().encode(json).byteLength
  if (bytes > ACCOUNT_EXPORT_MAX_BYTES) {
    return {
      ok: false,
      status: 413,
      error: 'export_too_large',
      message: `La exportación es demasiado grande para descargarla desde aquí. Escribe a ${PRIVACY_CONTACT_EMAIL} para solicitar tus datos.`,
    }
  }
  return { ok: true, json }
}

export async function fetchAccountExportData(userId: string): Promise<{ medicines: Array<Record<string, unknown>>; consultations: Array<Record<string, unknown>> }> {
  const medicines = await sql`
    SELECT nregistro, nombre, is_favorite, created_at::text AS created_at, updated_at::text AS updated_at
    FROM nartalis_user_medicamentos
    WHERE user_id = ${userId}
    ORDER BY created_at DESC, nregistro ASC
  `
  const consultations = await sql`
    SELECT nregistro, nombre, consulted_at::text AS consulted_at
    FROM nartalis_user_consultas
    WHERE user_id = ${userId}
    ORDER BY consulted_at DESC, id DESC
  `
  return { medicines: medicines as Array<Record<string, unknown>>, consultations: consultations as Array<Record<string, unknown>> }
}

export async function isLastActiveAdmin(userId: string): Promise<boolean> {
  const rows = await sql`
    SELECT COUNT(*)::int AS count
    FROM nartalis_users
    WHERE role = 'ADMIN' AND status = 'ACTIVE' AND id <> ${userId}
  `
  const count = Number((rows[0] as { count?: number } | undefined)?.count ?? 0)
  return count === 0
}

export function rowsOf<T = Record<string, unknown>>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[]
  if (result && typeof result === 'object' && Array.isArray((result as { rows?: unknown[] }).rows)) {
    return (result as { rows: T[] }).rows
  }
  return []
}

export async function deleteNartalisAccount(userId: string): Promise<{ ok: true; deleted: true } | { ok: false; reason: 'not_found' | 'last_admin' | 'db_error' }> {
  const result = await sql.query(
    `WITH target AS (
       SELECT id, role, status
       FROM nartalis_users
       WHERE id = $1
       FOR UPDATE
     ),
     admin_lock AS (
       SELECT id
       FROM nartalis_users
       WHERE role = 'ADMIN' AND status = 'ACTIVE'
       FOR UPDATE
     ),
     other_active_admin AS (
       SELECT 1 FROM admin_lock WHERE id <> $1 LIMIT 1
     ),
     eligible AS (
       SELECT t.id
       FROM target t
       WHERE NOT (
         t.role = 'ADMIN'
         AND t.status = 'ACTIVE'
         AND NOT EXISTS (SELECT 1 FROM other_active_admin)
       )
     ),
     links AS (
       SELECT anonymous_id, visitor_id
       FROM nartalis_identity_map
       WHERE user_id = $1
         AND EXISTS (SELECT 1 FROM eligible)
     ),
     del_events AS (
       DELETE FROM nartalis_events e
       WHERE EXISTS (SELECT 1 FROM eligible)
         AND (
           e.user_id = $1
           OR EXISTS (SELECT 1 FROM links l WHERE l.anonymous_id IS NOT NULL AND l.anonymous_id = e.anonymous_id)
           OR EXISTS (SELECT 1 FROM links l WHERE l.visitor_id IS NOT NULL AND l.visitor_id = e.visitor_id)
         )
       RETURNING 1
     ),
     del_search AS (
       DELETE FROM farma_search_log s
       WHERE EXISTS (SELECT 1 FROM eligible)
         AND (
           s.user_id = $1
           OR EXISTS (SELECT 1 FROM links l WHERE l.anonymous_id IS NOT NULL AND l.anonymous_id = s.anonymous_id)
         )
       RETURNING 1
     ),
     del_user AS (
       DELETE FROM nartalis_users u
       WHERE u.id = $1
         AND EXISTS (SELECT 1 FROM eligible)
       RETURNING u.id
     )
     SELECT
       EXISTS(SELECT 1 FROM target) AS target_exists,
       EXISTS(SELECT 1 FROM eligible) AS eligible,
       (SELECT id FROM del_user) AS deleted_id`,
    [userId],
  )

  const row = rowsOf<{ target_exists: boolean; eligible: boolean; deleted_id: string | null }>(result)[0]
  if (!row || !row.target_exists) return { ok: false, reason: 'not_found' }
  if (!row.eligible || !row.deleted_id) return { ok: false, reason: 'last_admin' }
  return { ok: true, deleted: true }
}

export function getSafeAccountLogMeta(kind: 'export' | 'delete', outcome: string) {
  return { event: `account_${kind}`, outcome }
}
