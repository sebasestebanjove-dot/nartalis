import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const getNartalisSession = vi.fn()
const destroyNartalisSession = vi.fn()
const { sql } = vi.hoisted(() => { const fn = vi.fn() as unknown as { (...args: unknown[]): unknown; query: (...args: unknown[]) => unknown }; fn.query = vi.fn(); return { sql: fn } })
vi.mock('../../../../../../lib/auth', () => ({
  getNartalisSession: (...args: unknown[]) => getNartalisSession(...args),
  destroyNartalisSession: (...args: unknown[]) => destroyNartalisSession(...args),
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
  return new NextRequest('https://nartalis.com/api/espacio/account/delete', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-nartalis-privacy-action': '1', origin: 'https://nartalis.com', ...headers },
    body: JSON.stringify(body),
  })
}

describe('POST /api/espacio/account/delete', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    _resetRateLimitForTests()
    getNartalisSession.mockResolvedValue(user)
    destroyNartalisSession.mockResolvedValue(undefined)
  })

  it('returns 401 without session', async () => {
    getNartalisSession.mockResolvedValue(null)
    const res = await POST(req({ password: PASSWORD, confirmation: 'BORRAR' }))
    expect(res.status).toBe(401)
  })

  it('rejects CSRF and invalid confirmation', async () => {
    let res = await POST(req({ password: PASSWORD, confirmation: 'BORRAR' }, { origin: 'https://evil.test' }))
    expect(res.status).toBe(403)
    res = await POST(req({ password: PASSWORD, confirmation: 'borrar' }))
    expect(res.status).toBe(400)
  })

  it('rejects wrong password and OAuth-without-password', async () => {
    sql.mockResolvedValueOnce([{ password_hash: hashPassword(PASSWORD) }])
    let res = await POST(req({ password: 'mala', confirmation: 'BORRAR' }))
    expect(res.status).toBe(401)

    getNartalisSession.mockResolvedValue({ ...user, password_hash: null, primary_provider: 'google' })
    sql.mockResolvedValueOnce([{ password_hash: null }])
    res = await POST(req({ password: PASSWORD, confirmation: 'BORRAR' }))
    expect(res.status).toBe(403)
    await expect(res.json()).resolves.toMatchObject({ error: 'reauth_unavailable' })
  })

  it('blocks last active admin', async () => {
    sql.mockResolvedValueOnce([{ password_hash: hashPassword(PASSWORD) }]) // reauth
    sql.query.mockResolvedValueOnce([{ target_exists: true, eligible: false, deleted_id: null }])
    const res = await POST(req({ password: PASSWORD, confirmation: 'BORRAR' }))
    expect(res.status).toBe(409)
    await expect(res.json()).resolves.toMatchObject({ error: 'last_admin' })
    expect(destroyNartalisSession).not.toHaveBeenCalled()
  })

  it('deletes account, linked tracking rows, destroys session and returns generic ok', async () => {
    sql.mockResolvedValueOnce([{ password_hash: hashPassword(PASSWORD) }]) // reauth
    sql.query.mockResolvedValueOnce([{ target_exists: true, eligible: true, deleted_id: 'u1' }])

    const res = await POST(req({ password: PASSWORD, confirmation: 'BORRAR' }))
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toContain('no-store')
    expect(res.headers.get('x-robots-tag')).toContain('noindex')
    const body = await res.json()
    expect(body).toMatchObject({ ok: true })
    expect(JSON.stringify(body)).not.toContain('ana@example.test')
    expect(destroyNartalisSession).toHaveBeenCalledTimes(1)
    const [query, params] = sql.query.mock.calls[0]
    expect(query).toContain('DELETE FROM nartalis_events')
    expect(query).toContain('DELETE FROM farma_search_log')
    expect(query).toContain('DELETE FROM nartalis_users')
    expect(params).toEqual(['u1'])
  })

  it('returns 401 when user no longer exists and does not destroy session', async () => {
    sql.mockResolvedValueOnce([{ password_hash: hashPassword(PASSWORD) }])
    sql.query.mockResolvedValueOnce([{ target_exists: false, eligible: false, deleted_id: null }])
    const res = await POST(req({ password: PASSWORD, confirmation: 'BORRAR' }))
    expect(res.status).toBe(401)
    expect(destroyNartalisSession).not.toHaveBeenCalled()
  })

  it('returns 500 without partial success when delete query fails', async () => {
    sql.mockResolvedValueOnce([{ password_hash: hashPassword(PASSWORD) }])
    sql.query.mockRejectedValueOnce(new Error('db fail'))
    const res = await POST(req({ password: PASSWORD, confirmation: 'BORRAR' }))
    expect(res.status).toBe(500)
    expect(destroyNartalisSession).not.toHaveBeenCalled()
  })
})
