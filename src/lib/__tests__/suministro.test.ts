import { describe, it, expect, beforeEach, vi } from 'vitest'
import {
  _resetSuministroStateForTests,
  buildSupplyNoticeForPresentaciones,
  buildSnapshot,
  countUniqueActiveCns,
  filterSupplyList,
  formatSupplyDate,
  getSuministroSnapshot,
  loadCompleteSnapshot,
  normalizeCn,
} from '../suministro'

function makeResponse(payload: unknown, ok = true, status = 200) {
  return { ok, status, json: async () => payload } as unknown as never
}

function pagePayload(pagina: number, totalFilas: number, tamanioPagina: number, resultados: unknown[]) {
  return { totalFilas, pagina, tamanioPagina, resultados }
}

const item = (over: Partial<Record<string, unknown>> = {}) => ({
  cn: '680418',
  nombre: 'MEDICAMENTO A 10 MG, 28 comprimidos',
  tipoProblemaSuministro: 5,
  fini: Date.UTC(2026, 0, 10),
  ffin: Date.UTC(2026, 0, 20),
  activo: true,
  observ: 'Observación oficial.',
  ...over,
})

describe('suministro lib', () => {
  beforeEach(() => {
    _resetSuministroStateForTests()
    vi.restoreAllMocks()
  })

  it('normaliza CN y descarta inválidos', () => {
    expect(normalizeCn(' 680418 ')).toBe('680418')
    expect(normalizeCn('68 0418')).toBe('680418')
    expect(normalizeCn('ABC')).toBeNull()
    expect(normalizeCn('')).toBeNull()
  })

  it('pagina hasta totalFilas y acumula resultados', async () => {
    const fetcher = vi.fn(async (url: string) => {
      if (url.includes('pagina=1')) return makeResponse(pagePayload(1, 3, 2, [item({ cn: '111111' }), item({ cn: '222222' })]))
      if (url.includes('pagina=2')) return makeResponse(pagePayload(2, 3, 2, [item({ cn: '333333' })]))
      return makeResponse(pagePayload(99, 3, 2, []))
    })
    const snap = await loadCompleteSnapshot(fetcher as unknown as never, Date.UTC(2026, 0, 1))
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(snap.totalFilas).toBe(3)
    expect(snap.activeItems.map((i) => i.cn)).toEqual(['111111', '222222', '333333'])
  })

  it('mantiene solo activo===true y une por CN normalizado', async () => {
    const fetcher = vi.fn(async () => makeResponse(pagePayload(1, 3, 10, [
      item({ cn: ' 001234 ', activo: true, nombre: 'ACTIVO' }),
      item({ cn: '001234', activo: false, nombre: 'INACTIVO' }),
      item({ cn: '009999', activo: true, nombre: 'OTRO' }),
    ])))
    const snap = await loadCompleteSnapshot(fetcher as unknown as never, Date.UTC(2026, 0, 1))
    expect(snap.activeItems).toHaveLength(2)
    expect(snap.itemsByCn.get('001234')?.[0].nombre).toBe('ACTIVO')
    expect(snap.itemsByCn.has('009999')).toBe(true)
  })

  it('mantiene varios problemas para el mismo CN y deduplica duplicados', async () => {
    const fetcher = vi.fn(async () => makeResponse(pagePayload(1, 3, 10, [
      item({ cn: '123456', fini: Date.UTC(2026, 0, 10), observ: 'A' }),
      item({ cn: '123456', fini: Date.UTC(2026, 1, 10), observ: 'B' }),
      item({ cn: '123456', fini: Date.UTC(2026, 0, 10), observ: 'A' }),
    ])))
    const snap = await loadCompleteSnapshot(fetcher as unknown as never, Date.UTC(2026, 0, 1))
    const probs = snap.itemsByCn.get('123456') || []
    expect(probs).toHaveLength(2)
    expect(probs[0].observ).toBe('B')
    expect(probs[1].observ).toBe('A')
  })

  it('formatea fechas Europe/Madrid y fin nulo', () => {
    expect(formatSupplyDate(Date.UTC(2026, 0, 1, 23, 30), 'start')).toBe('02/01/2026')
    expect(formatSupplyDate(null, 'end')).toBe('sin fecha prevista')
    expect(formatSupplyDate(undefined, 'start')).toBe('Fecha inicio no disponible')
  })

  it('falla y no publica snapshot en JSON inválido / paginación incompleta', async () => {
    const badJson = { ok: true, status: 200, json: async () => { throw new Error('bad json') } } as unknown as never
    await expect(loadCompleteSnapshot(vi.fn(async () => badJson) as unknown as never)).rejects.toThrow()

    const incomplete = vi.fn(async (url: string) => {
      if (url.includes('pagina=1')) return makeResponse(pagePayload(1, 3, 2, [item({ cn: '111111' }), item({ cn: '222222' })]))
      return makeResponse(pagePayload(2, 3, 2, [])) // página vacía antes de completar
    })
    await expect(loadCompleteSnapshot(incomplete as unknown as never)).rejects.toThrow()
  })

  it('sirve stale-if-error y no envenena la última instantánea válida', async () => {
    let now = Date.UTC(2026, 0, 1, 10, 0, 0)
    const nowFn = () => now
    const okFetcher = vi.fn(async () => makeResponse(pagePayload(1, 1, 10, [item({ cn: '111111' })])))
    const first = await getSuministroSnapshot({ now: nowFn, fetcher: okFetcher as unknown as never })
    expect(first.ok).toBe(true)
    expect(first.stale).toBe(false)

    now += 11 * 60 * 1000
    const failFetcher = vi.fn(async () => { throw new Error('timeout') })
    await getSuministroSnapshot({ now: nowFn, fetcher: failFetcher as unknown as never })
    // loadCompleteSnapshot (usado por getSuministroSnapshot) comparte retry acotado: 1 intento + 2 reintentos.
    expect(failFetcher).toHaveBeenCalledTimes(3)

    now += 60 * 1000 // dentro de cooldown
    const again = await getSuministroSnapshot({ now: nowFn, fetcher: failFetcher as unknown as never })
    expect(again.ok).toBe(true)
    expect(again.stale).toBe(true)
    expect(failFetcher).toHaveBeenCalledTimes(3)

    now += 2 * 60 * 1000 // sale cooldown
    await getSuministroSnapshot({ now: nowFn, fetcher: failFetcher as unknown as never })
    expect(failFetcher).toHaveBeenCalledTimes(6)
  })

  it('sin snapshot previo, fallo devuelve unavailable y cooldown evita martilleo', async () => {
    let now = Date.UTC(2026, 0, 1, 10, 0, 0)
    const nowFn = () => now
    const failFetcher = vi.fn(async () => { throw new Error('down') })
    const first = await getSuministroSnapshot({ now: nowFn, fetcher: failFetcher as unknown as never })
    expect(first.ok).toBe(false)
    expect(first.reason).toBe('unavailable')
    expect(first.syncedAt).toBeNull()
    // loadCompleteSnapshot sigue siendo 1 intento por pagina (sin reintento) para mantener contrato publico/cache.
    expect(failFetcher).toHaveBeenCalledTimes(1)

    now += 30 * 1000
    const second = await getSuministroSnapshot({ now: nowFn, fetcher: failFetcher as unknown as never })
    expect(second.ok).toBe(false)
    expect(failFetcher).toHaveBeenCalledTimes(1)
  })

  it('cuenta CN únicos activos y filtra por nombre/CN con acentos y límite', () => {
    const snap = buildSnapshot([
      { cn: '111111', nombre: 'ÁCIDO VALPROICO 500 MG', tipoProblemaSuministro: 1, fini: null, ffin: null, finiFmt: 'Fecha inicio no disponible', ffinFmt: 'sin fecha prevista', observ: '' },
      { cn: '111111', nombre: 'ÁCIDO VALPROICO 500 MG', tipoProblemaSuministro: 2, fini: null, ffin: null, finiFmt: 'Fecha inicio no disponible', ffinFmt: 'sin fecha prevista', observ: '' },
      { cn: '222222', nombre: 'IBUPROFENO 600 MG', tipoProblemaSuministro: 1, fini: null, ffin: null, finiFmt: 'Fecha inicio no disponible', ffinFmt: 'sin fecha prevista', observ: '' },
    ], 2, Date.UTC(2026, 0, 1))
    expect(countUniqueActiveCns(snap.activeItems)).toBe(2)
    const byName = filterSupplyList(snap.activeItems, 'acido valproico', 100)
    expect(byName.totalMatches).toBe(2)
    expect(byName.items).toHaveLength(2)
    const byCn = filterSupplyList(snap.activeItems, '222222', 100)
    expect(byCn.totalMatches).toBe(1)
    const limited = filterSupplyList(snap.activeItems, '', 1)
    expect(limited.items).toHaveLength(1)
    expect(limited.totalMatches).toBe(3)
  })

  it('construye aviso por presentación afectada usando CN (nunca nombre)', () => {
    const notice = buildSupplyNoticeForPresentaciones(
      [{ cn: '111111', nombre: 'Presentación X' }, { cn: '999999', nombre: 'Presentación Y' }],
      { '111111': [{ cn: '111111', nombre: 'OTRO NOMBRE CIMA', tipoProblemaSuministro: 1, fini: null, ffin: null, finiFmt: 'Fecha inicio no disponible', ffinFmt: 'sin fecha prevista', observ: 'Obs' }] },
    )
    expect(notice).toHaveLength(1)
    expect(notice[0].cn).toBe('111111')
    expect(notice[0].nombre).toBe('Presentación X')
    expect(notice[0].problems[0].observ).toBe('Obs')
  })

  it('reintenta pagina ante 5xx y luego completa', async () => {
    let calls = 0
    const fetcher = vi.fn(async (url: string) => {
      if (url.includes('pagina=1')) {
        calls += 1
        if (calls === 1) return makeResponse({}, false, 500)
        return makeResponse(pagePayload(1, 1, 10, [item({ cn: '111111' })]))
      }
      return makeResponse(pagePayload(99, 1, 10, []))
    })
    const snap = await loadCompleteSnapshot(fetcher as unknown as never, Date.UTC(2026, 0, 1))
    expect(snap.totalFilas).toBe(1)
    expect(fetcher).toHaveBeenCalledTimes(2)
  })
})
