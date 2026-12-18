export type CimaSupplyProblem = {
  cn: string
  nombre: string
  tipoProblemaSuministro?: number
  fini: number | null
  ffin: number | null
  activo: boolean
  observ: string
}

export type SupplyProblem = {
  cn: string
  nombre: string
  tipoProblemaSuministro?: number
  fini: number | null
  ffin: number | null
  finiFmt: string
  ffinFmt: string
  observ: string
}

export type SupplySnapshot = {
  syncedAt: string
  syncedAtMs: number
  itemsByCn: Map<string, SupplyProblem[]>
  activeItems: SupplyProblem[]
  totalFilas: number
}

export type SuministroState = {
  lastValidSnapshot: SupplySnapshot | null
  inFlight: Promise<SupplySnapshot> | null
  lastFailureAt: number | null
}

export type SuministroStatus =
  | { ok: true; syncedAt: string; stale: false; snapshot: SupplySnapshot; reason?: undefined }
  | { ok: true; syncedAt: string; stale: true; snapshot: SupplySnapshot; reason: 'refresh_failed' }
  | { ok: false; syncedAt: null; stale: false; snapshot: null; reason: 'unavailable' }

export type SupplyApiResult = Record<string, SupplyProblem[]>

type CimaPsuministroResponse = {
  totalFilas?: unknown
  pagina?: unknown
  tamanioPagina?: unknown
  resultados?: unknown
}

const CIMA_PSUMINISTRO_URL = 'https://cima.aemps.es/cima/rest/psuministro'
const TTL_MS = 10 * 60 * 1000
const FAILED_COOLDOWN_MS = 2 * 60 * 1000
const PAGE_TIMEOUT_MS = 10_000
const MAX_PAGES = 20
const MAX_PAGE_RETRIES = 2
const RETRY_BACKOFF_MS = 250
const CN_RE = /^\d{4,10}$/
const NO_DATE = 'sin fecha prevista'
const NO_START_DATE = 'Fecha inicio no disponible'
const TIME_ZONE = 'Europe/Madrid'

function getState(): SuministroState {
  const g = globalThis as typeof globalThis & { __nartalisSuministroState?: SuministroState }
  if (!g.__nartalisSuministroState) {
    g.__nartalisSuministroState = { lastValidSnapshot: null, inFlight: null, lastFailureAt: null }
  }
  return g.__nartalisSuministroState
}

export function _resetSuministroStateForTests(): void {
  const g = globalThis as typeof globalThis & { __nartalisSuministroState?: SuministroState }
  g.__nartalisSuministroState = { lastValidSnapshot: null, inFlight: null, lastFailureAt: null }
}

export function normalizeCn(value: unknown): string | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null
  const cn = String(value).trim().replace(/\s+/g, '')
  if (!CN_RE.test(cn)) return null
  return cn
}

export function normalizeCns(values: unknown[]): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const v of values) {
    const cn = normalizeCn(v)
    if (!cn || seen.has(cn)) continue
    seen.add(cn)
    out.push(cn)
  }
  return out
}

function normalizeEpochMs(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const n = typeof value === 'number' ? value : typeof value === 'string' && /^-?\d+$/.test(value.trim()) ? Number(value) : NaN
  if (!Number.isFinite(n) || n <= 0) return null
  const ms = Math.abs(n) < 10_000_000_000 ? n * 1000 : n
  const d = new Date(ms)
  if (Number.isNaN(d.getTime())) return null
  return ms
}

function formatDateMadrid(ms: number | null, fallback: string): string {
  if (ms === null) return fallback
  const d = new Date(ms)
  if (Number.isNaN(d.getTime())) return fallback
  const parts = new Intl.DateTimeFormat('es-ES', {
    timeZone: TIME_ZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(d)
  const get = (type: string) => parts.find((p) => p.type === type)?.value || ''
  const dd = get('day')
  const mm = get('month')
  const yyyy = get('year')
  if (!dd || !mm || !yyyy) return fallback
  return `${dd}/${mm}/${yyyy}`
}

export function formatSupplyDate(value: unknown, kind: 'start' | 'end'): string {
  const ms = normalizeEpochMs(value)
  return formatDateMadrid(ms, kind === 'start' ? NO_START_DATE : NO_DATE)
}

function normalizeText(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
}

function asPositiveInt(value: unknown): number | null {
  const n = typeof value === 'number' ? value : typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : NaN
  if (!Number.isFinite(n) || n <= 0 || !Number.isInteger(n)) return null
  return n
}

function parseProblem(raw: unknown): { ok: true; value: CimaSupplyProblem } | { ok: false } {
  if (!raw || typeof raw !== 'object') return { ok: false }
  const r = raw as Record<string, unknown>
  if (typeof r.activo !== 'boolean') return { ok: false }
  const cn = normalizeCn(r.cn)
  if (!cn) return { ok: false }
  const nombre = normalizeText(r.nombre)
  const observ = normalizeText(r.observ)
  const fini = normalizeEpochMs(r.fini)
  const ffin = normalizeEpochMs(r.ffin)
  let tipoProblemaSuministro: number | undefined
  if (r.tipoProblemaSuministro !== undefined && r.tipoProblemaSuministro !== null && r.tipoProblemaSuministro !== '') {
    const t = typeof r.tipoProblemaSuministro === 'number' ? r.tipoProblemaSuministro : Number(r.tipoProblemaSuministro)
    if (!Number.isFinite(t)) return { ok: false }
    tipoProblemaSuministro = t
  }
  return { ok: true, value: { cn, nombre, tipoProblemaSuministro, fini, ffin, activo: r.activo, observ } }
}

function buildProblem(p: CimaSupplyProblem): SupplyProblem {
  return {
    cn: p.cn,
    nombre: p.nombre,
    tipoProblemaSuministro: p.tipoProblemaSuministro,
    fini: p.fini,
    ffin: p.ffin,
    finiFmt: formatDateMadrid(p.fini, NO_START_DATE),
    ffinFmt: formatDateMadrid(p.ffin, NO_DATE),
    observ: p.observ,
  }
}

function dedupeKey(p: SupplyProblem): string {
  return [p.cn, p.tipoProblemaSuministro ?? '', p.fini ?? '', p.ffin ?? '', p.observ.toLowerCase()].join('|')
}

export function buildSnapshot(items: SupplyProblem[], totalFilas: number, syncedAtMs = Date.now()): SupplySnapshot {
  const sorted = [...items].sort((a, b) => {
    if (a.cn !== b.cn) return a.cn.localeCompare(b.cn)
    return (b.fini ?? 0) - (a.fini ?? 0)
  })
  const itemsByCn = new Map<string, SupplyProblem[]>()
  for (const item of sorted) {
    const list = itemsByCn.get(item.cn) || []
    list.push(item)
    itemsByCn.set(item.cn, list)
  }
  return { syncedAt: new Date(syncedAtMs).toISOString(), syncedAtMs, itemsByCn, activeItems: sorted, totalFilas }
}

export async function fetchCimaPsuministroPage(page: number, fetcher: typeof fetch = fetch): Promise<CimaPsuministroResponse> {
  const url = `${CIMA_PSUMINISTRO_URL}?pagina=${page}`
  const res = await fetcher(url, { signal: AbortSignal.timeout(PAGE_TIMEOUT_MS), headers: { accept: 'application/json' } })
  if (!res.ok) throw new Error(`psuministro_http_${res.status}`)
  return (await res.json()) as CimaPsuministroResponse
}

function isRetryablePageError(err: unknown): boolean {
  if (!(err instanceof Error)) return false
  const msg = err.message
  if (msg.startsWith('psuministro_http_')) {
    const status = Number(msg.slice('psuministro_http_'.length))
    return status >= 500 && status <= 599
  }
  // Network/timeout/abort errors from fetch.
  return err.name === 'AbortError' || err.name === 'TimeoutError' || msg.includes('fetch failed') || msg.includes('network') || msg.includes('timeout')
}

async function sleepMs(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms))
}

export async function fetchCimaPsuministroPageWithRetry(page: number, fetcher: typeof fetch = fetch): Promise<CimaPsuministroResponse> {
  let lastErr: unknown
  for (let attempt = 0; attempt <= MAX_PAGE_RETRIES; attempt += 1) {
    try {
      return await fetchCimaPsuministroPage(page, fetcher)
    } catch (err) {
      lastErr = err
      if (attempt >= MAX_PAGE_RETRIES || !isRetryablePageError(err)) throw err
      await sleepMs(RETRY_BACKOFF_MS * (attempt + 1))
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('psuministro_fetch_failed')
}

export type FreshSupplyDataset = {
  snapshot: SupplySnapshot
  totalFilas: number
  activeRows: number
  pagesFetched: number
}

async function loadCompleteSnapshotInternal(
  fetcher: typeof fetch,
  nowMs: number,
  pageFetcher: (page: number, fetcher: typeof fetch) => Promise<CimaPsuministroResponse>,
): Promise<FreshSupplyDataset> {
  const collected: SupplyProblem[] = []
  const seen = new Set<string>()
  let expectedTotal: number | null = null
  let pageSize: number | null = null
  let page = 1
  let pagesFetched = 0
  let activeRows = 0

  while (page <= MAX_PAGES) {
    const data = await pageFetcher(page, fetcher)
    pagesFetched += 1
    const totalFilas = asPositiveInt(data.totalFilas)
    const pagina = asPositiveInt(data.pagina)
    const tamanioPagina = asPositiveInt(data.tamanioPagina)
    const resultados = Array.isArray(data.resultados) ? data.resultados : null
    if (!totalFilas || !pagina || !tamanioPagina || !resultados) throw new Error('psuministro_invalid_shape')
    if (pagina !== page) throw new Error('psuministro_inconsistent_page')
    if (expectedTotal === null) expectedTotal = totalFilas
    if (pageSize === null) pageSize = tamanioPagina
    if (totalFilas !== expectedTotal || tamanioPagina !== pageSize) throw new Error('psuministro_inconsistent_total')

    for (const raw of resultados) {
      const parsed = parseProblem(raw)
      if (!parsed.ok) throw new Error('psuministro_unexpected_item')
      if (parsed.value.activo !== true) continue
      activeRows += 1
      const item = buildProblem(parsed.value)
      const key = dedupeKey(item)
      if (seen.has(key)) continue
      seen.add(key)
      collected.push(item)
    }

    const maxPages = Math.ceil(expectedTotal / pageSize)
    if (page > maxPages) throw new Error('psuministro_too_many_pages')
    if (resultados.length === 0) {
      if (collected.length === 0 && expectedTotal === 0) break
      throw new Error('psuministro_empty_page')
    }
    if (page >= maxPages) {
      break
    }
    if (resultados.length < tamanioPagina) throw new Error('psuministro_incomplete_page')
    page += 1
  }

  if (expectedTotal === null || pageSize === null) throw new Error('psuministro_missing_meta')
  const maxPages = Math.ceil(expectedTotal / pageSize)
  if (page > MAX_PAGES) throw new Error('psuministro_max_pages')
  if (page < maxPages) throw new Error('psuministro_incomplete')
  return {
    snapshot: buildSnapshot(collected, expectedTotal, nowMs),
    totalFilas: expectedTotal,
    activeRows,
    pagesFetched,
  }
}

export async function loadFreshSupplyDataset(fetcher: typeof fetch = fetch, nowMs = Date.now()): Promise<FreshSupplyDataset> {
  return loadCompleteSnapshotInternal(fetcher, nowMs, fetchCimaPsuministroPageWithRetry)
}

export async function loadCompleteSnapshot(fetcher: typeof fetch = fetch, nowMs = Date.now()): Promise<SupplySnapshot> {
  return (await loadCompleteSnapshotInternal(fetcher, nowMs, fetchCimaPsuministroPageWithRetry)).snapshot
}

export async function getSuministroSnapshot(options?: { forceRefresh?: boolean; now?: () => number; fetcher?: typeof fetch }): Promise<SuministroStatus> {
  const state = getState()
  const now = options?.now ?? Date.now
  const fetcher = options?.fetcher ?? fetch
  const nowMs = now()
  const snapshot = state.lastValidSnapshot
  const fresh = snapshot && nowMs - snapshot.syncedAtMs < TTL_MS
  if (fresh && !options?.forceRefresh) {
    return { ok: true, syncedAt: snapshot.syncedAt, stale: false, snapshot }
  }

  if (state.inFlight) {
    try {
      const loaded = await state.inFlight
      return { ok: true, syncedAt: loaded.syncedAt, stale: false, snapshot: loaded }
    } catch {
      const current = state.lastValidSnapshot
      if (current) {
        return { ok: true, syncedAt: current.syncedAt, stale: true, snapshot: current, reason: 'refresh_failed' as const }
      }
      return { ok: false, syncedAt: null, stale: false, snapshot: null, reason: 'unavailable' as const }
    }
  }

  const inCooldown = state.lastFailureAt !== null && nowMs - state.lastFailureAt < FAILED_COOLDOWN_MS
  if (inCooldown) {
    if (snapshot) {
      return { ok: true, syncedAt: snapshot.syncedAt, stale: true, snapshot, reason: 'refresh_failed' as const }
    }
    return { ok: false, syncedAt: null, stale: false, snapshot: null, reason: 'unavailable' as const }
  }

  state.inFlight = (async () => {
    const loaded = await loadCompleteSnapshot(fetcher, now())
    state.lastValidSnapshot = loaded
    state.lastFailureAt = null
    return loaded
  })()

  try {
    const loaded = await state.inFlight
    return { ok: true, syncedAt: loaded.syncedAt, stale: false, snapshot: loaded }
  } catch {
    state.lastFailureAt = now()
    const current = state.lastValidSnapshot
    if (current) {
      return { ok: true, syncedAt: current.syncedAt, stale: true, snapshot: current, reason: 'refresh_failed' as const }
    }
    return { ok: false, syncedAt: null, stale: false, snapshot: null, reason: 'unavailable' as const }
  } finally {
    state.inFlight = null
  }
}

export async function getProblemsForCns(cns: string[], options?: { now?: () => number; fetcher?: typeof fetch }): Promise<{
  status: SuministroStatus
  results: SupplyApiResult
}> {
  const status = await getSuministroSnapshot(options)
  const normalized = normalizeCns(cns)
  const results: SupplyApiResult = {}
  for (const cn of normalized) {
    results[cn] = status.ok ? (status.snapshot.itemsByCn.get(cn) || []) : []
  }
  return { status, results }
}

export type SupplyPresentationInput = { cn: string; nombre: string }
export type SupplyNoticePresentation = {
  cn: string
  nombre: string
  problems: SupplyProblem[]
}

export function buildSupplyNoticeForPresentaciones(
  presentaciones: SupplyPresentationInput[],
  resultsByCn: SupplyApiResult,
): SupplyNoticePresentation[] {
  const out: SupplyNoticePresentation[] = []
  const seen = new Set<string>()
  for (const p of presentaciones || []) {
    const cn = normalizeCn(p.cn)
    if (!cn || seen.has(cn)) continue
    seen.add(cn)
    const problems = resultsByCn[cn] || []
    if (problems.length === 0) continue
    out.push({ cn, nombre: normalizeText(p.nombre) || `Presentación CN ${cn}`, problems })
  }
  return out
}

export function countUniqueActiveCns(items: SupplyProblem[]): number {
  return new Set(items.map((i) => i.cn)).size
}

export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

export function filterSupplyList(items: SupplyProblem[], query: string, limit = 100): { items: SupplyProblem[]; totalMatches: number } {
  const q = normalizeSearchText(query || '')
  const qCn = (query || '').trim().replace(/\s+/g, '')
  const filtered = !q
    ? items
    : items.filter((item) => {
        const name = normalizeSearchText(item.nombre)
        const obs = normalizeSearchText(item.observ)
        return name.includes(q) || obs.includes(q) || item.cn.includes(qCn)
      })
  return { items: filtered.slice(0, limit), totalMatches: filtered.length }
}

export function formatSyncedAtMadrid(iso: string | null): string | null {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  return new Intl.DateTimeFormat('es-ES', {
    timeZone: TIME_ZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d)
}
