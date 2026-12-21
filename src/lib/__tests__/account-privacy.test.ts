import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const { sql } = vi.hoisted(() => { const fn = vi.fn() as unknown as { (...args: unknown[]): unknown; query: (...args: unknown[]) => unknown }; fn.query = vi.fn(); return { sql: fn } })
vi.mock('../db', () => ({ sql }))

import { _resetRateLimitForTests } from '../vigila-subscription'
import {
  assertExportSize,
  buildAccountExportPayload,
  checkAccountPrivacyRateLimit,
  deleteNartalisAccount,
  isLastActiveAdmin,
  parseDeleteBody,
  parsePasswordBody,
  reauthenticateUserById,
  validatePrivacyRequestSecurity,
} from '../account-privacy'
import { randomBytes, scryptSync } from 'node:crypto'
function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex')
  const hash = scryptSync(password, salt, 64).toString('hex')
  return `${salt}:${hash}`
}

function req(headers: Record<string, string> = {}, url = 'https://nartalis.com/api/espacio/account/export') {
  return new NextRequest(url, { method: 'POST', headers })
}

describe('account-privacy helpers', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    _resetRateLimitForTests()
  })

  it('validates CSRF same-site + custom header', () => {
    expect(validatePrivacyRequestSecurity(req({ 'x-nartalis-privacy-action': '1', origin: 'https://nartalis.com' })).ok).toBe(true)
    expect(validatePrivacyRequestSecurity(req({ origin: 'https://nartalis.com' }))).toMatchObject({ ok: false, status: 403 })
    expect(validatePrivacyRequestSecurity(req({ 'x-nartalis-privacy-action': '1', origin: 'https://evil.test' }))).toMatchObject({ ok: false, status: 403 })
  })

  it('parses export/delete bodies strictly', () => {
    expect(parsePasswordBody({ password: 'x' })).toMatchObject({ ok: true })
    expect(parsePasswordBody({ password: '' })).toMatchObject({ ok: false, status: 400 })
    expect(parsePasswordBody({ password: 'x', extra: 1 })).toMatchObject({ ok: false, status: 400 })
    expect(parseDeleteBody({ password: 'x', confirmation: 'BORRAR' })).toMatchObject({ ok: true })
    expect(parseDeleteBody({ password: 'x', confirmation: 'borrar' })).toMatchObject({ ok: false, status: 400 })
  })

  it('reauthenticates password accounts and blocks missing password hash', async () => {
    const passwordHash = hashPassword('Secreta123')
    sql.mockResolvedValueOnce([{ password_hash: passwordHash }])
    await expect(reauthenticateUserById('u1', 'Secreta123')).resolves.toEqual({ ok: true })
    sql.mockResolvedValueOnce([{ password_hash: passwordHash }])
    await expect(reauthenticateUserById('u1', 'bad')).resolves.toMatchObject({ ok: false, status: 401, code: 'invalid_credentials' })
    sql.mockResolvedValueOnce([{ password_hash: null }])
    await expect(reauthenticateUserById('u1', 'x')).resolves.toMatchObject({ ok: false, status: 403, code: 'reauth_unavailable' })
  })

  it('rate limits by user/ip', () => {
    const r = req({ 'x-forwarded-for': '1.2.3.4' })
    for (let i = 0; i < 5; i++) expect(checkAccountPrivacyRateLimit('export', 'u1', r).allowed).toBe(true)
    expect(checkAccountPrivacyRateLimit('export', 'u1', r).allowed).toBe(false)
  })

  it('builds export payload without secrets/internal IDs and enforces size', () => {
    const payload = buildAccountExportPayload({
      exportedAt: new Date('2026-01-02T00:00:00.000Z'),
      user: {
        id: 'u1', name: 'Ana', email: 'ana@example.test', avatar_url: null, primary_provider: 'email', google_id: 'g', apple_sub: null,
        status: 'ACTIVE', plan: 'FREE', role: 'USER', email_verified: true, created_at: '2026-01-01', last_login_at: null, password_hash: 'secret', updated_at: '2026-01-01',
      } as unknown as Parameters<typeof buildAccountExportPayload>[0]['user'] & { password_hash: string },
      medicines: [{ nregistro: '1', nombre: 'Med', is_favorite: true, created_at: '2026-01-01', updated_at: '2026-01-01' }],
      consultations: [{ nregistro: '1', nombre: 'Med', consulted_at: '2026-01-01' }],
    })
    const json = JSON.stringify(payload)
    expect(json).not.toContain('password_hash')
    expect(json).not.toContain('google_id')
    expect(json).not.toContain('apple_sub')
    expect(json).not.toContain('nartalis_identity_map')
    expect(json).not.toContain('nartalis_events')
    expect(json).not.toContain('vigila')
    expect(payload.account).not.toHaveProperty('id')

    const big = buildAccountExportPayload({
      user: { id: 'u1', name: 'A'.repeat(6 * 1024 * 1024), email: 'a@b.c', avatar_url: null, primary_provider: 'email', google_id: null, apple_sub: null, status: 'ACTIVE', plan: 'FREE', role: 'USER', email_verified: false, created_at: null, last_login_at: null } as unknown as Parameters<typeof buildAccountExportPayload>[0]['user'],
      medicines: [], consultations: [],
    })
    expect(assertExportSize(big)).toMatchObject({ ok: false, status: 413 })
  })

  it('detects last active admin', async () => {
    sql.mockResolvedValueOnce([{ count: 0 }])
    await expect(isLastActiveAdmin('u1')).resolves.toBe(true)
    sql.mockResolvedValueOnce([{ count: 2 }])
    await expect(isLastActiveAdmin('u1')).resolves.toBe(false)
  })

  it('deletes account with atomic CTE and linked events/search cleanup', async () => {
    sql.query.mockResolvedValueOnce([{ target_exists: true, eligible: true, deleted_id: 'u1' }])
    await expect(deleteNartalisAccount('u1')).resolves.toEqual({ ok: true, deleted: true })
    const [query, params] = sql.query.mock.calls[0]
    expect(query).toContain('DELETE FROM nartalis_events')
    expect(query).toContain('DELETE FROM farma_search_log')
    expect(query).toContain('DELETE FROM nartalis_users')
    expect(query).toContain('nartalis_identity_map')
    expect(query).toContain('EXISTS (SELECT 1 FROM eligible)')
    expect(query).toContain('admin_lock')
    expect(params).toEqual(['u1'])
  })

  it('returns not_found when delete target does not exist', async () => {
    sql.query.mockResolvedValueOnce([{ target_exists: false, eligible: false, deleted_id: null }])
    await expect(deleteNartalisAccount('missing')).resolves.toEqual({ ok: false, reason: 'not_found' })
  })

  it('returns last_admin without deleting when atomic guard blocks', async () => {
    sql.query.mockResolvedValueOnce([{ target_exists: true, eligible: false, deleted_id: null }])
    await expect(deleteNartalisAccount('admin-1')).resolves.toEqual({ ok: false, reason: 'last_admin' })
  })
})
