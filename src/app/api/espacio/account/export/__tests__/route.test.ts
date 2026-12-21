import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const getNartalisSession = vi.fn()
const { sql } = vi.hoisted(() => { const fn = vi.fn() as unknown as { (...args: unknown[]): unknown; query: (...args: unknown[]) => unknown }; fn.query = vi.fn(); return { sql: fn } })
vi.mock('../../../../../../lib/auth', () => ({
  getNartalisSession: (...args: unknown[]) => getNartalisSession(...args),
}))
vi.mock('../../../../../../lib/db', () => ({ sql }))

import { _resetRateLimitForTests } from '../../../../../../lib/vigila-subscription'
import { randomBytes, scryptSync } from 'node:crypto'
function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex')
  const hash = scryptSync(password, salt, 64).toString('hex')
  return `${salt}:${hash}`
}
import { POST } from '../route'

const PASSWORD = 'Secreta123'
const user = {
  id: 'u1', name: 'Ana', email: 'ana@example.test', avatar_url: null, primary_provider: 'email', google_id: null, apple_sub: null,
  status: 'ACTIVE', plan: 'FREE', role: 'USER', email_verified: true, created_at: '2026-01-01', last_login_at: null,
  password_hash: hashPassword(PASSWORD), updated_at: '2026-01-02',
}

function req(body: unknown, headers: Record<string, string> = {}) {
  return new NextRequest('https://nartalis.com/api/espacio/account/export', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-nartalis-privacy-action': '1', origin: 'https://nartalis.com', ...headers },
    body: JSON.stringify(body),
  })
}

describe('POST /api/espacio/account/export', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    _resetRateLimitForTests()
    getNartalisSession.mockResolvedValue(user)
  })

  it('returns 401 without session', async () => {
    getNartalisSession.mockResolvedValue(null)
    const res = await POST(req({ password: PASSWORD }))
    expect(res.status).toBe(401)
  })

  it('rejects CSRF/origin', async () => {
    const res = await POST(req({ password: PASSWORD }, { origin: 'https://evil.test' }))
    expect(res.status).toBe(403)
    await expect(res.json()).resolves.toMatchObject({ error: 'csrf_invalid' })
  })

  it('rejects wrong password and OAuth-without-password', async () => {
    sql.mockResolvedValueOnce([{ password_hash: hashPassword(PASSWORD) }])
    let res = await POST(req({ password: 'mala' }))
    expect(res.status).toBe(401)
    await expect(res.json()).resolves.toMatchObject({ error: 'invalid_credentials' })

    getNartalisSession.mockResolvedValue({ ...user, password_hash: null, primary_provider: 'google' })
    sql.mockResolvedValueOnce([{ password_hash: null }])
    res = await POST(req({ password: PASSWORD }))
    expect(res.status).toBe(403)
    await expect(res.json()).resolves.toMatchObject({ error: 'reauth_unavailable' })
  })

  it('exports JSON with expected content and without secrets', async () => {
    sql
      .mockResolvedValueOnce([{ password_hash: hashPassword(PASSWORD) }])
      .mockResolvedValueOnce([{ nregistro: '123', nombre: 'Ibuprofeno', is_favorite: true, created_at: '2026-01-01', updated_at: '2026-01-01' }])
      .mockResolvedValueOnce([{ nregistro: '123', nombre: 'Ibuprofeno', consulted_at: '2026-01-02' }])

    const res = await POST(req({ password: PASSWORD }))
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toContain('no-store')
    expect(res.headers.get('x-robots-tag')).toContain('noindex')
    expect(res.headers.get('content-disposition')).toContain('attachment; filename="nartalis-datos-')
    const text = await res.text()
    const body = JSON.parse(text)
    expect(body.scope).toBe('nartalis-account')
    expect(body.schemaVersion).toBe('nartalis-account-export-v1')
    expect(body.account).toMatchObject({ email: 'ana@example.test', name: 'Ana', plan: 'FREE', status: 'ACTIVE', primaryProvider: 'email' })
    expect(body.savedMedicines[0]).toMatchObject({ nregistro: '123', isFavorite: true })
    expect(body.consultations[0]).toMatchObject({ nregistro: '123' })
    expect(text).not.toContain('password_hash')
    expect(text).not.toContain('google_id')
    expect(text).not.toContain('apple_sub')
    expect(text).not.toContain('vigila')
    expect(text).not.toContain('anonymous_id')
    expect(text).not.toContain('session_id')
    expect(text).not.toContain('visitor_id')
  })

  it('returns 413 when export is too large', async () => {
    const bigName = 'Medicamento '.repeat(400000)
    sql
      .mockResolvedValueOnce([{ password_hash: hashPassword(PASSWORD) }])
      .mockResolvedValueOnce(Array.from({ length: 20 }, (_, i) => ({ nregistro: String(i), nombre: bigName, is_favorite: false, created_at: '2026-01-01', updated_at: '2026-01-01' })))
      .mockResolvedValueOnce([])
    const res = await POST(req({ password: PASSWORD }))
    expect(res.status).toBe(413)
    await expect(res.json()).resolves.toMatchObject({ error: 'export_too_large' })
  })
})
