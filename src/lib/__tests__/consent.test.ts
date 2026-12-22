import { describe, expect, it } from 'vitest'
import {
  buildConsentCookie,
  clearAnalyticsCookiesInBrowser,
  hasAnalyticsConsentFromRequest,
  isSensitiveAnalyticsPath,
  parseConsentCookie,
  readConsentFromCookieHeader,
  serializeConsentCookie,
} from '../consent'

describe('consent', () => {
  it('unknown por defecto / vacio / corrupto', () => {
    expect(parseConsentCookie(null)).toBe('unknown')
    expect(parseConsentCookie('')).toBe('unknown')
    expect(parseConsentCookie('{bad')).toBe('unknown')
  })

  it('aceptar y rechazar válidos', () => {
    const now = new Date('2026-05-13T10:00:00Z')
    expect(parseConsentCookie(serializeConsentCookie('accepted', now), now.getTime())).toBe('accepted')
    expect(parseConsentCookie(serializeConsentCookie('rejected', now), now.getTime())).toBe('rejected')
  })

  it('version distinta => unknown', () => {
    const raw = JSON.stringify({ v: 'old', a: 'accepted', t: '2026-05-13T10:00:00Z', e: '2026-12-01T10:00:00Z' })
    expect(parseConsentCookie(raw, Date.parse('2026-05-13T10:00:00Z'))).toBe('unknown')
  })

  it('expirado => unknown', () => {
    const now = new Date('2026-05-13T10:00:00Z')
    const raw = serializeConsentCookie('accepted', now)
    expect(parseConsentCookie(raw, Date.parse('2027-01-01T00:00:00Z'))).toBe('unknown')
  })

  it('lee cookie header y request', () => {
    const now = new Date('2026-05-13T10:00:00Z')
    const value = encodeURIComponent(serializeConsentCookie('accepted', now))
    const header = `foo=1; nartalis_cookie_consent=${value}; bar=2`
    expect(readConsentFromCookieHeader(header, now.getTime())).toBe('accepted')
    const req = new Request('http://localhost', { headers: { cookie: header } })
    expect(hasAnalyticsConsentFromRequest(req, now.getTime())).toBe(true)
  })

  it('rutas sensibles', () => {
    expect(isSensitiveAnalyticsPath('/vigila')).toBe(true)
    expect(isSensitiveAnalyticsPath('/vigila/confirmar')).toBe(true)
    expect(isSensitiveAnalyticsPath('/login')).toBe(true)
    expect(isSensitiveAnalyticsPath('/registro')).toBe(true)
    expect(isSensitiveAnalyticsPath('/espacio')).toBe(true)
    expect(isSensitiveAnalyticsPath('/admin/analytics')).toBe(true)
    expect(isSensitiveAnalyticsPath('/')).toBe(false)
    expect(isSensitiveAnalyticsPath('/prospectos/ibuprofeno')).toBe(false)
  })

  it('buildConsentCookie incluye atributos requeridos', () => {
    const now = new Date('2026-05-13T10:00:00Z')
    const cookie = buildConsentCookie('accepted', now)
    expect(cookie).toContain('nartalis_cookie_consent=')
    expect(cookie).toContain('Path=/')
    expect(cookie).toContain('Max-Age=')
    expect(cookie).toContain('SameSite=Lax')
  })

  it('clearAnalyticsCookiesInBrowser borra cookies conocidas', () => {
    const prev = globalThis.document
    // @ts-expect-error test stub
    globalThis.document = { cookie: '_ga=1; _ga_ABC=2; _gid=3; _gat=4; _clck=5; _clsk=6; nartalis_session=keep' }
    const writes: string[] = []
    Object.defineProperty(globalThis.document, 'cookie', {
      get() { return '_ga=1; _ga_ABC=2; _gid=3; _gat=4; _clck=5; _clsk=6; nartalis_session=keep' },
      set(v: string) { writes.push(v) },
      configurable: true,
    })
    // @ts-expect-error test stub
    globalThis.window = { location: { protocol: 'https:', hostname: 'nartalis.com' } }
    clearAnalyticsCookiesInBrowser()
    const joined = writes.join('\n')
    expect(joined).toContain('_ga=')
    expect(joined).toContain('_ga_ABC=')
    expect(joined).toContain('_gid=')
    expect(joined).toContain('_gat=')
    expect(joined).toContain('_clck=')
    expect(joined).toContain('_clsk=')
    expect(joined).not.toContain('nartalis_session=;')
    // restore
    // @ts-expect-error test stub
    globalThis.document = prev
  })
})
