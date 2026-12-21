import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const { requireAdmin, sql } = vi.hoisted(() => {
  const fn = vi.fn() as unknown as { (...args: unknown[]): unknown; query: ReturnType<typeof vi.fn> }
  fn.query = vi.fn()
  return { requireAdmin: vi.fn(), sql: fn }
})
vi.mock('../../../../../../lib/admin', () => ({
  requireAdmin: (...args: unknown[]) => requireAdmin(...args),
  adminUnauthorized: (reason: 'no_session' | 'forbidden') => reason === 'forbidden'
    ? { error: 'Forbidden', status: 403 as const }
    : { error: 'No autorizado', status: 401 as const },
}))
vi.mock('../../../../../../lib/db', () => ({ sql }))

import { PATCH } from '../route'

const CTX = { params: Promise.resolve({ id: '11111111-1111-1111-1111-111111111111' }) }

function req(body: unknown) {
  return new NextRequest('https://nartalis.com/api/admin/users/11111111-1111-1111-1111-111111111111', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

describe('PATCH /api/admin/users/[id] last-admin guard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    requireAdmin.mockResolvedValue({ ok: true, user: { id: 'admin-1', role: 'ADMIN' } })
  })

  it('returns 409 when disabling the last active admin', async () => {
    ;(sql.query as ReturnType<typeof vi.fn>).mockResolvedValueOnce([{ target_exists: true, eligible: false, updated: null }])
    const res = await PATCH(req({ status: 'DISABLED' }), CTX)
    expect(res.status).toBe(409)
    await expect(res.json()).resolves.toMatchObject({ error: 'No puedes desactivar la última cuenta administradora activa.' })
    const [query, params] = (sql.query as ReturnType<typeof vi.fn>).mock.calls[0]
    expect(query).toContain('FOR UPDATE')
    expect(query).toContain('admin_lock')
    expect(query).toContain('EXISTS (SELECT 1 FROM eligible)')
    expect(params[0]).toBe('11111111-1111-1111-1111-111111111111')
    expect(params[1]).toBe(true)
  })

  it('allows disabling an admin when another active admin exists', async () => {
    ;(sql.query as ReturnType<typeof vi.fn>).mockResolvedValueOnce([{
      target_exists: true,
      eligible: true,
      updated: { id: '11111111-1111-1111-1111-111111111111', name: 'Admin', email: 'a@example.test', plan: 'FREE', role: 'ADMIN', status: 'DISABLED' },
    }])
    const res = await PATCH(req({ status: 'DISABLED' }), CTX)
    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toMatchObject({ ok: true, data: { status: 'DISABLED' } })
  })
})
