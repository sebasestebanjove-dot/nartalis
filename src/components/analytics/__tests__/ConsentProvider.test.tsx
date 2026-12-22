import { describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ usePathname: () => '/' }))
vi.mock('next/script', () => ({ default: () => null }))
vi.mock('@vercel/analytics/next', () => ({ Analytics: () => null }))
vi.mock('../../ProductViewEvents', () => ({ default: () => null }))
vi.mock('../ConsentProvider', () => ({ useConsent: () => ({ consent: 'unknown' }) }))

import { isSensitiveAnalyticsPath } from '../../../lib/consent'
import { shouldLoadAnalytics } from '../AnalyticsGate'

describe('ConsentProvider decisions', () => {
  it('banner solo aplica en ruta no sensible y sin decision (modelado por gate)', () => {
    expect(isSensitiveAnalyticsPath('/vigila')).toBe(true)
    expect(isSensitiveAnalyticsPath('/')).toBe(false)
  })

  it('aceptar/rechazar equivalentes en control de carga', () => {
    expect(shouldLoadAnalytics('accepted', '/')).toBe(true)
    expect(shouldLoadAnalytics('rejected', '/')).toBe(false)
    expect(shouldLoadAnalytics('unknown', '/')).toBe(false)
  })

  it('retirar equivale a rechazado', () => {
    expect(shouldLoadAnalytics('rejected', '/medicamentos')).toBe(false)
  })
})
