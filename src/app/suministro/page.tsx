import type { Metadata } from 'next'
import Link from 'next/link'
import { countUniqueActiveCns, filterSupplyList, formatSyncedAtMadrid, getSuministroSnapshot } from '../../lib/suministro'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Problemas de suministro de medicamentos | Nartalis',
  description: 'Consulta problemas de suministro de medicamentos comunicados por la AEMPS (CIMA). Información oficial orientativa.',
  robots: { index: true, follow: true },
  alternates: { canonical: 'https://nartalis.com/suministro' },
}

type Props = {
  searchParams: Promise<{ q?: string | string[] }>
}

const S = {
  page: { maxWidth: 980, margin: '0 auto', padding: '3rem 1.5rem', width: '100%' as const },
  h1: { fontSize: '1.8rem', fontWeight: 700, marginBottom: '0.5rem', color: '#EDEDED' },
  subtitle: { fontSize: '0.9rem', color: '#A0AEC0', marginBottom: '1.25rem', lineHeight: 1.6 },
  breadcrumb: { fontSize: 13, color: '#94A3B8', marginBottom: '1.5rem' },
  breadcrumbLink: { color: '#94A3B8', textDecoration: 'none' },
  breadcrumbSep: { margin: '0 0.4rem', color: '#64748B' },
  card: { background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 14, padding: '1rem' },
  input: {
    width: '100%', maxWidth: 420, padding: '0.75rem 0.9rem', borderRadius: 10,
    border: '1px solid rgba(255,255,255,0.14)', background: '#1C1C1E', color: '#F4F4F5', fontSize: 14,
  },
  meta: { fontSize: 13, color: '#A1A1AA', lineHeight: 1.6 },
  tableWrap: { overflowX: 'auto' as const, marginTop: '1rem' },
  table: { width: '100%', borderCollapse: 'collapse' as const, minWidth: 760 },
  th: { textAlign: 'left' as const, fontSize: 12, color: '#A1A1AA', padding: '0.65rem 0.5rem', borderBottom: '1px solid rgba(255,255,255,0.12)' },
  td: { fontSize: 13, color: '#D4D4D8', padding: '0.75rem 0.5rem', borderBottom: '1px solid rgba(255,255,255,0.06)', verticalAlign: 'top' as const, lineHeight: 1.5 },
  warn: { background: 'rgba(245, 158, 11, 0.08)', border: '1px solid rgba(245, 158, 11, 0.25)', color: '#FCD34D', borderRadius: 12, padding: '0.85rem 1rem', fontSize: 13, lineHeight: 1.6 },
  error: { background: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.25)', color: '#FCA5A5', borderRadius: 12, padding: '0.85rem 1rem', fontSize: 13, lineHeight: 1.6 },
}

export default async function SuministroPage({ searchParams }: Props) {
  const sp = await searchParams
  const q = typeof sp.q === 'string' ? sp.q : ''
  const status = await getSuministroSnapshot()
  const all = status.ok ? status.snapshot.activeItems : []
  const { items, totalMatches } = filterSupplyList(all, q, 100)
  const uniqueCns = countUniqueActiveCns(all)
  const syncedAtLabel = formatSyncedAtMadrid(status.syncedAt)

  return (
    <div style={S.page}>
      <nav aria-label="Breadcrumb" style={S.breadcrumb}>
        <Link href="/" style={S.breadcrumbLink}>Inicio</Link>
        <span style={S.breadcrumbSep}>/</span>
        <span style={{ color: '#64748B' }}>Problemas de suministro</span>
      </nav>

      <h1 style={S.h1}>Problemas de suministro</h1>
      <p style={S.subtitle}>
        Información oficial sobre problemas de suministro comunicados por la AEMPS (CIMA). Este listado es orientativo
        y puede cambiar. Para la situación concreta de un medicamento, consulta con tu farmacéutico o profesional sanitario.
      </p>
      <p style={{ ...S.subtitle, marginTop: '-0.5rem' }}>
        <Link href="/vigila" style={{ color: '#A78BFA', textDecoration: 'underline', textUnderlineOffset: 2 }}>
          Vigila una presentación concreta por CN
        </Link>
      </p>

      {!status.ok && (
        <div style={S.error} role="status">
          No se ha podido cargar la información de suministro en este momento. Fuente: AEMPS/CIMA.
        </div>
      )}

      {status.ok && (
        <>
          {status.stale && (
            <div style={{ ...S.warn, marginBottom: '1rem' }} role="status">
              No se ha podido actualizar la información ahora mismo. Se muestra la última sincronización correcta
              {syncedAtLabel ? ` (${syncedAtLabel})` : ''}.
            </div>
          )}

          <div style={S.card}>
            <form method="get" action="/suministro" style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'end' }}>
              <div style={{ flex: '1 1 260px' }}>
                <label htmlFor="q" style={{ display: 'block', fontSize: 12, color: '#A1A1AA', marginBottom: '0.35rem' }}>
                  Buscar por nombre de presentación o CN
                </label>
                <input id="q" name="q" type="search" defaultValue={q} placeholder="Ej. paracetamol o 680418" style={S.input} />
              </div>
              <button
                type="submit"
                style={{
                  minHeight: 44, padding: '0.75rem 1rem', borderRadius: 10, border: 'none',
                  background: '#3B82F6', color: '#FFFFFF', fontWeight: 700, cursor: 'pointer',
                }}
              >
                Buscar
              </button>
              {q && (
                <Link href="/suministro" style={{ fontSize: 13, color: '#A78BFA', alignSelf: 'center' }}>
                  Limpiar
                </Link>
              )}
            </form>

            <div style={{ marginTop: '0.9rem', display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
              <p style={S.meta}><strong style={{ color: '#E4E4E7' }}>{uniqueCns}</strong> presentaciones (CN) con problema activo</p>
              <p style={S.meta}><strong style={{ color: '#E4E4E7' }}>{all.length}</strong> registros activos</p>
              <p style={S.meta}>
                Mostrando <strong style={{ color: '#E4E4E7' }}>{items.length}</strong> de <strong style={{ color: '#E4E4E7' }}>{totalMatches}</strong> coincidencias
              </p>
              {syncedAtLabel && <p style={S.meta}>Última sincronización: {syncedAtLabel}</p>}
            </div>
            <p style={{ ...S.meta, marginTop: '0.35rem' }}>Fuente: AEMPS/CIMA (psuministro).</p>
          </div>

          <div style={S.tableWrap}>
            <table style={S.table}>
              <thead>
                <tr>
                  <th style={S.th}>Presentación</th>
                  <th style={S.th}>CN</th>
                  <th style={S.th}>Inicio</th>
                  <th style={S.th}>Fin previsto</th>
                  <th style={S.th}>Observación</th>
                </tr>
              </thead>
              <tbody>
                {items.length === 0 ? (
                  <tr>
                    <td style={S.td} colSpan={5}>
                      No hay resultados para la búsqueda actual.
                    </td>
                  </tr>
                ) : (
                  items.map((item, idx) => (
                    <tr key={`${item.cn}-${item.fini ?? 'n'}-${item.ffin ?? 'n'}-${idx}`}>
                      <td style={S.td}>{item.nombre || 'Presentación sin nombre'}</td>
                      <td style={{ ...S.td, whiteSpace: 'nowrap' }}>{item.cn}</td>
                      <td style={{ ...S.td, whiteSpace: 'nowrap' }}>{item.finiFmt}</td>
                      <td style={{ ...S.td, whiteSpace: 'nowrap' }}>{item.ffinFmt}</td>
                      <td style={S.td}>{item.observ || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}
