import { describe, it, expect, beforeEach, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('../../../../../lib/suministro', async () => {
  const actual = await vi.importActual<typeof import('../../../../../lib/suministro')>('../../../../../lib/suministro')
  return {
    ...actual,
    getProblemsForCns: vi.fn(),
  }
})

import { getProblemsForCns } from '../../../../../lib/suministro'
import { GET } from '../route'

const mockedGetProblemsForCns = vi.mocked(getProblemsForCns)

function req(url: string) {
  return new NextRequest(url)
}

describe('GET /api/farma/suministro', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('rechaza sin cns y con demasiados cns', async () => {
    const r1 = await GET(req('http://localhost/api/farma/suministro'))
    expect(r1.status).toBe(400)

    const many = Array.from({ length: 31 }, (_, i) => String(100000 + i)).join(',')
    const r2 = await GET(req(`http://localhost/api/farma/suministro?cns=${many}`))
    expect(r2.status).toBe(400)
  })

  it('normaliza/deduplica CNs y devuelve solo los solicitados', async () => {
    mockedGetProblemsForCns.mockResolvedValue({
      status: { ok: true, syncedAt: '2026-01-01T00:00:00.000Z', stale: false, snapshot: { activeItems: [{ cn: '123456' }] } as unknown as never },
      results: {
        '123456': [{ cn: '123456', nombre: 'A', fini: null, ffin: null, finiFmt: 'Fecha inicio no disponible', ffinFmt: 'sin fecha prevista', observ: 'x' }],
        '654321': [],
      },
    } as unknown as never)

    const r = await GET(req('http://localhost/api/farma/suministro?cns=123456,%20123456%20,654321'))
    expect(r.status).toBe(200)
    const body = await r.json()
    expect(mockedGetProblemsForCns).toHaveBeenCalledWith(['123456', '654321'])
    expect(Object.keys(body.results)).toEqual(['123456', '654321'])
    expect(body.results['654321']).toEqual([])
    expect(body.results['123456'][0].cn).toBe('123456')
  })

  it('devuelve stale cuando se sirve última instantánea válida', async () => {
    mockedGetProblemsForCns.mockResolvedValue({
      status: { ok: true, syncedAt: '2026-01-01T00:00:00.000Z', stale: true, snapshot: { activeItems: [] } as unknown as never },
      results: { '123456': [] },
    } as unknown as never)

    const r = await GET(req('http://localhost/api/farma/suministro?cns=123456'))
    const body = await r.json()
    expect(body.ok).toBe(true)
    expect(body.stale).toBe(true)
    expect(body.syncedAt).toBe('2026-01-01T00:00:00.000Z')
  })

  it('devuelve degradado 200 sin afirmar sin problemas cuando no hay snapshot', async () => {
    mockedGetProblemsForCns.mockResolvedValue({
      status: { ok: false, reason: 'unavailable', syncedAt: null, stale: false, snapshot: null },
      results: {},
    } as unknown as never)

    const r = await GET(req('http://localhost/api/farma/suministro?cns=123456'))
    expect(r.status).toBe(200)
    const body = await r.json()
    expect(body).toEqual({ ok: false, reason: 'unavailable', syncedAt: null, stale: false, results: {} })
  })
})
