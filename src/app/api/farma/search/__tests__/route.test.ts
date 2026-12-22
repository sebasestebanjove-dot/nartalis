import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

type FromResult = { upsert: ReturnType<typeof vi.fn>; select: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> }

const mockState = vi.hoisted(() => {
  const upsert = vi.fn().mockResolvedValue({ error: null })
  const rpc = vi.fn().mockResolvedValue({ data: [], error: null })
  const maybeSingle = vi.fn().mockResolvedValue({ data: { search_count: 1 }, error: null })
  const selectEq = vi.fn().mockReturnValue({ maybeSingle })
  const select = vi.fn().mockReturnValue({ eq: selectEq })
  const eq2 = vi.fn().mockResolvedValue({ error: null })
  const neq = vi.fn().mockReturnValue({ eq: eq2 })
  const update = vi.fn().mockReturnValue({ neq })
  const from = vi.fn().mockImplementation((table: string): FromResult => {
    if (table === 'farma_search_stats') return { upsert, select, update }
    return { upsert: vi.fn().mockResolvedValue({ error: null }), select: vi.fn().mockReturnThis(), update: vi.fn().mockReturnThis() as never }
  })
  return { upsert, rpc, from }
})

vi.mock('@/lib/db', () => ({ sql: vi.fn(async () => []) }))
vi.mock('@/lib/auth', () => ({ getNartalisSession: vi.fn(async () => null) }))
vi.mock('@/lib/circuit-breaker', () => ({ cimaBreaker: { run: async (fn) => fn() } }))
vi.mock('@/lib/pa-principle', () => ({ ingestPrinciplesBatch: vi.fn(), collectPaPairs: vi.fn(() => []) }))
vi.mock('../../../../lib/search-tracking', () => ({ getTrackingIdsIfAllowed: () => ({ anonymousId: null, sessionId: null, visitorId: null }), isTestRequest: () => false }))
vi.mock('@/lib/supabaseServer', () => ({
  getSupabaseServer: () => ({
    rpc: mockState.rpc,
    from: mockState.from,
  }),
}))

import { POST } from '../route'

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

const CIMA_FULL = {
  nregistro: '12345',
  nombre: 'Medicamento Test 500 mg comprimidos',
  labtitular: 'Lab Test',
  pactivos: 'TEST',
  formaFarmaceutica: { nombre: 'COMPRIMIDO' },
  formaFarmaceuticaSimplificada: { nombre: 'COMPRIMIDO' },
  dosis: '500 mg',
  cpresc: 'Medicamento Sujeto A Prescripcion Medica',
  viasAdministracion: [{ nombre: 'VIA ORAL' }],
  principiosActivos: [{ nombre: 'TEST', cantidad: '500', unidad: 'mg' }],
  presentaciones: [{ cn: '111111', nombre: 'Medicamento Test 500 mg, 20 comprimidos', comercializado: true, psum: true }],
  fotos: [],
  docs: [{ tipo: 2, url: 'https://cima.aemps.es/cima/pdfs/ft/12345/FT_12345.pdf', fecha: 1 }],
}

function mockCimaFetch() {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.includes('/cima/rest/medicamento?cn=')) {
      return new Response(JSON.stringify({ resultados: [] }), { status: 200 })
    }
    if (url.includes('/cima/rest/medicamentos?')) {
      return new Response(JSON.stringify({ resultados: CIMA_ITEMS }), { status: 200 })
    }
    if (url.includes('/cima/rest/medicamento?nregistro=')) {
      return new Response(JSON.stringify(CIMA_FULL), { status: 200 })
    }
    if (url.includes('/cima/rest/psuministro/')) {
      return new Response(JSON.stringify({ resultados: [] }), { status: 200 })
    }
    return new Response(JSON.stringify({}), { status: 404 })
  })
}

function req(cookie = '', path = '/api/farma/search') {
  return new NextRequest('http://localhost' + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: JSON.stringify({ query: 'paracetamol' }),
  })
}

describe('POST /api/farma/search farma_search_stats consent gate', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key'
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('does not upsert farma_search_stats without analytics consent', async () => {
    mockCimaFetch()
    const res = await POST(req(''))
    expect(res.status).toBe(200)
    expect(mockState.upsert).not.toHaveBeenCalled()
  })

  it('upserts farma_search_stats with consent on public route', async () => {
    mockCimaFetch()
    const res = await POST(req('cookies-v1=%7B%22v%22%3A1%2C%22analytics%22%3Atrue%7D'))
    expect(res.status).toBe(200)
    expect(mockState.upsert).toHaveBeenCalled()
    const [payload, options] = mockState.upsert.mock.calls[0] as [Record<string, unknown>, Record<string, unknown>]
    expect(payload.query_normalized).toBe('paracetamol')
    expect(payload.search_count).toBe(1)
    expect(options).toMatchObject({ onConflict: 'query_normalized', ignoreDuplicates: false })
  })

  it('does not upsert farma_search_stats on sensitive route even with consent', async () => {
    mockCimaFetch()
    const res = await POST(req('cookies-v1=%7B%22v%22%3A1%2C%22analytics%22%3Atrue%7D', '/espacio'))
    expect(res.status).toBe(200)
    expect(mockState.upsert).not.toHaveBeenCalled()
  })
})
