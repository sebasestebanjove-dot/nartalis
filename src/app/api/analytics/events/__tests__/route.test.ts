import { describe, expect, it, vi, beforeEach } from 'vitest'

const sqlMock = vi.fn()
const getNartalisSession = vi.fn()
const getTrackingIdsIfAllowed = vi.fn()

vi.mock('../../../../../lib/db', () => ({ sql: (...args: unknown[]) => (sqlMock as unknown as (...a: unknown[]) => unknown)(...args) }))
vi.mock('../../../../../lib/auth', () => ({ getNartalisSession: () => getNartalisSession() }))
vi.mock('../../../../../lib/search-tracking', () => ({ getTrackingIdsIfAllowed: (...args: unknown[]) => (getTrackingIdsIfAllowed as unknown as (...a: unknown[]) => unknown)(...args) }))
vi.mock('../../../../../lib/consent', async () => {
  const actual = await vi.importActual<typeof import('../../../../../lib/consent')>('../../../../../lib/consent')
  return {
    hasAnalyticsConsentFromRequest: actual.hasAnalyticsConsentFromRequest,
    isSensitiveAnalyticsPath: actual.isSensitiveAnalyticsPath,
  }
})

import { POST } from '../route'

describe('POST /api/analytics/events', () => {
  beforeEach(() => { sqlMock.mockReset(); getNartalisSession.mockReset(); getTrackingIdsIfAllowed.mockReset() })

  it('sin consentimiento no inserta ni crea tracking', async () => {
    const req = new Request('http://localhost/api/analytics/events', { method:'POST', body: JSON.stringify({event_name:'page_view', page:'/'}) })
    const res = await POST(req as unknown as import('next/server').NextRequest)
    expect(res.status).toBe(204)
    expect(sqlMock).not.toHaveBeenCalled()
    expect(getTrackingIdsIfAllowed).not.toHaveBeenCalled()
  })

  it('con consentimiento en ruta sensible no inserta', async () => {
    const value = encodeURIComponent(JSON.stringify({v:'cookies-v1',a:'accepted',t:'2026-05-13T10:00:00Z',e:'2027-01-01T10:00:00Z'}))
    const req = new Request('http://localhost/api/analytics/events', { method:'POST', headers:{cookie:`nartalis_cookie_consent=${value}`}, body: JSON.stringify({event_name:'page_view', page:'/espacio'}) })
    const res = await POST(req as unknown as import('next/server').NextRequest)
    expect(res.status).toBe(204)
    expect(sqlMock).not.toHaveBeenCalled()
  })
})
