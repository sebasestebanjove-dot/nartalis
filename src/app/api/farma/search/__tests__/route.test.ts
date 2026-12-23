import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mockState = vi.hoisted(() => {
  const tagged = vi.fn(async () => [])
  return { tagged }
})

vi.mock('@/lib/db', () => {
  const sql: any = (...args: unknown[]) => mockState.tagged(...args)
  return { sql }
})
vi.mock('@/lib/auth', () => ({ getNartalisSession: vi.fn(async () => null) }))
vi.mock('@/lib/circuit-breaker', () => ({ cimaBreaker: { shouldAttemptCima: () => true, onCimaSuccess: () => {}, onCimaFailure: () => {}, getState: () => 'closed', setOpenTimeoutMs: () => {} } }))
vi.mock('@/lib/pa-principle', () => ({ ingestPrinciplesBatch: vi.fn(), collectPaPairs: vi.fn(() => []) }))
vi.mock('../../../../../lib/search-tracking', () => ({ getTrackingIdsIfAllowed: async () => ({ anonymousId: null, sessionId: null, visitorId: null }), isTestRequest: () => false }))

import { GET } from '../route'

const CIMA_ITEMS = [
  {
    nregistro: '12345',
    nombre: 'Medicamento Test 500 mg comprimidos',
    labtitular: 'Lab Test',
    cpresc: 'Medicamento Sujeto A Prescripcion Medica',
    formafarmaceutica: { nombre: 'COMPRIMIDO' },
    viasadministracion: [{ nombre: 'VIA ORAL' }],
    principiosactivos: [{ nombre: 'TEST', cantidad: '500', unidad: 'mg' }],
    fotos: [],
    docs: [{ tipo: 2, url: 'https://cima.aemps.es/cima/pdfs/ft/12345/FT_12345.pdf', fecha: 1 }],
  },
]

function mockCimaFetch() {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.includes('/cima/rest/medicamento?cn=')) {
      return new Response(JSON.stringify({ resultados: [] }), { status: 200 })
    }
    if (url.includes('/cima/rest/medicamentos?')) {
      return new Response(JSON.stringify({ resultados: CIMA_ITEMS }), { status: 200 })
    }
    if (url.includes('/cima/rest/psuministro/')) {
      return new Response(JSON.stringify({ resultados: [] }), { status: 200 })
    }
    return new Response(JSON.stringify({}), { status: 404 })
  })
}

function req(cookie = '', path = '/api/farma/search') {
  return new NextRequest('http://localhost' + path + '?q=paracetamol', {
    method: 'GET',
    headers: cookie ? { cookie } : {},
  })
}

function statsCalls() {
  return mockState.tagged.mock.calls.filter((c) => String((c[0] as TemplateStringsArray | undefined)?.[0] ?? '').includes('farma_search_stats'))
}

describe('GET /api/farma/search farma_search_stats consent gate', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('does not upsert farma_search_stats without analytics consent', async () => {
    mockCimaFetch()
    const res = await GET(req(''))
    expect(res.status).toBe(200)
    expect(statsCalls()).toHaveLength(0)
  })

  it('upserts farma_search_stats with consent on public route', async () => {
    mockCimaFetch()
    const res = await GET(req('nartalis_cookie_consent=%7B%22v%22%3A%22cookies-v1%22%2C%22a%22%3A%22accepted%22%2C%22t%22%3A%222026-12-23T00%3A00%3A00.000Z%22%2C%22e%22%3A%222027-06-21T00%3A00%3A00.000Z%22%7D'))
    expect(res.status).toBe(200)
    const stats = statsCalls()
    expect(stats.length).toBeGreaterThan(0)
    const values = stats[0].slice(1)
    expect(values).toContain('paracetamol')
  })

  it('does not upsert farma_search_stats on sensitive route even with consent', async () => {
    mockCimaFetch()
    const res = await GET(req('nartalis_cookie_consent=%7B%22v%22%3A%22cookies-v1%22%2C%22a%22%3A%22accepted%22%2C%22t%22%3A%222026-12-23T00%3A00%3A00.000Z%22%2C%22e%22%3A%222027-06-21T00%3A00%3A00.000Z%22%7D', '/espacio'))
    expect(res.status).toBe(200)
    expect(statsCalls()).toHaveLength(0)
  })
})
