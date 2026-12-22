import { beforeEach, describe, expect, it, vi } from 'vitest'

const trackMock = vi.fn()
const readConsentCookieInBrowser = vi.fn()

vi.mock('../analytics', () => ({ track: (...args: unknown[]) => trackMock(...args) }))
vi.mock('../consent', () => ({ readConsentCookieInBrowser: () => readConsentCookieInBrowser() }))

describe('product-events consent', () => {
  beforeEach(() => {
    vi.resetModules()
    trackMock.mockReset()
    readConsentCookieInBrowser.mockReset()
    // @ts-expect-error stub
    globalThis.window = { location: { pathname: '/', search: '' } }
    // @ts-expect-error stub
    globalThis.document = { referrer: '' }
    // @ts-expect-error stub
    globalThis.localStorage = { getItem: vi.fn(() => null), setItem: vi.fn() }
    // @ts-expect-error stub
    globalThis.fetch = vi.fn()
    Object.defineProperty(globalThis, 'crypto', { value: { randomUUID: () => '11111111-1111-1111-1111-111111111111' }, configurable: true })
  })

  it('sin consentimiento no fetch, no gtag, no localStorage', async () => {
    readConsentCookieInBrowser.mockReturnValue('unknown')
    const mod = await import('../product-events')
    mod.emit('page_view', { page: '/prospectos/test' })
    mod.persist('cta_click')
    expect(trackMock).not.toHaveBeenCalled()
    expect(globalThis.fetch).not.toHaveBeenCalled()
    expect(globalThis.localStorage.setItem).not.toHaveBeenCalled()
  })

  it('con consentimiento emite y persiste', async () => {
    readConsentCookieInBrowser.mockReturnValue('accepted')
    const mod = await import('../product-events')
    mod.emit('page_view', { page: '/prospectos/test' })
    expect(trackMock).toHaveBeenCalled()
    expect(globalThis.fetch).toHaveBeenCalled()
  })
})
