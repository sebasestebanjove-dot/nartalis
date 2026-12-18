'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle } from 'lucide-react'
import { buildSupplyNoticeForPresentaciones, formatSyncedAtMadrid, normalizeCns, type SupplyApiResult, type SupplyNoticePresentation } from '../../lib/suministro'

type Props = {
  presentaciones: Array<{ cn: string; nombre: string }>
}

type ApiResponse =
  | { ok: true; syncedAt: string; stale: boolean; results: SupplyApiResult }
  | { ok: false; reason: string; syncedAt: string | null; results: SupplyApiResult }

export default function SuministroNotice({ presentaciones }: Props) {
  const [notices, setNotices] = useState<SupplyNoticePresentation[]>([])
  const [stale, setStale] = useState(false)
  const [syncedAt, setSyncedAt] = useState<string | null>(null)

  const cns = useMemo(
    () => normalizeCns((presentaciones || []).map((p) => p.cn)).slice(0, 30),
    [presentaciones],
  )
  const cnsKey = cns.join(',')

  useEffect(() => {
    if (!cnsKey) return
    const controller = new AbortController()
    let cancelled = false

    async function load() {
      try {
        const res = await fetch(`/api/farma/suministro?cns=${encodeURIComponent(cnsKey)}`, {
          signal: controller.signal,
          headers: { accept: 'application/json' },
          cache: 'no-store',
        })
        if (!res.ok) return
        const data = (await res.json()) as ApiResponse
        if (cancelled) return
        if (!data || data.ok !== true) {
          setNotices([])
          setStale(false)
          setSyncedAt(null)
          return
        }
        const built = buildSupplyNoticeForPresentaciones(presentaciones || [], data.results || {})
        setNotices(built)
        setStale(data.stale === true)
        setSyncedAt(typeof data.syncedAt === 'string' ? data.syncedAt : null)
      } catch {
        if (!cancelled) {
          // fail closed: do not show a false "no problems" claim; just show nothing
        }
      }
    }

    void load()
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [cnsKey, presentaciones])

  if (notices.length === 0) return null

  const syncedAtLabel = formatSyncedAtMadrid(syncedAt)

  return (
    <section
      aria-label="Problemas de suministro"
      style={{
        marginBottom: '1rem',
        borderRadius: 12,
        background: 'rgba(239, 68, 68, 0.08)',
        border: '1px solid rgba(239, 68, 68, 0.28)',
        padding: '0.85rem 0.95rem',
      }}
    >
      <div style={{ display: 'flex', gap: '0.55rem', alignItems: 'flex-start' }}>
        <AlertTriangle size={18} style={{ color: '#F87171', flexShrink: 0, marginTop: 2 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem 0.75rem', alignItems: 'baseline' }}>
            <h2 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: '#FCA5A5' }}>
              Problema de suministro (AEMPS)
            </h2>
            <span style={{ fontSize: 11, color: '#D1A3A3' }}>Fuente: AEMPS/CIMA</span>
          </div>
          <p style={{ margin: '0.35rem 0 0', fontSize: 12, color: '#F3D6D6', lineHeight: 1.5 }}>
            Se ha detectado un problema de suministro para alguna presentación de este medicamento. Consulta a tu farmacéutico o profesional sanitario.
          </p>
          {stale && (
            <p style={{ margin: '0.35rem 0 0', fontSize: 11, color: '#E7C7A0' }}>
              Actualización pendiente{syncedAtLabel ? ` · última sincronización correcta: ${syncedAtLabel}` : ''}.
            </p>
          )}
          {!stale && syncedAtLabel && (
            <p style={{ margin: '0.35rem 0 0', fontSize: 11, color: '#D1A3A3' }}>
              Última sincronización: {syncedAtLabel}
            </p>
          )}

          <div style={{ marginTop: '0.7rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            {notices.map((n) => (
              <div key={n.cn} style={{ paddingTop: '0.55rem', borderTop: '1px solid rgba(248, 113, 113, 0.18)' }}>
                <div style={{ fontSize: 13, color: '#FEE2E2', fontWeight: 600, lineHeight: 1.4 }}>
                  {n.nombre}
                </div>
                <div style={{ fontSize: 12, color: '#FCA5A5', marginTop: '0.1rem' }}>CN: {n.cn}</div>
                <div style={{ marginTop: '0.35rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                  {n.problems.map((p, idx) => (
                    <div
                      key={`${n.cn}-${p.fini ?? 'n'}-${p.ffin ?? 'n'}-${idx}`}
                      style={{ background: 'rgba(0,0,0,0.12)', borderRadius: 8, padding: '0.45rem 0.6rem' }}
                    >
                      <div style={{ fontSize: 12, color: '#FEE2E2', lineHeight: 1.5 }}>
                        <span style={{ color: '#FCA5A5' }}>Inicio:</span> {p.finiFmt}
                        <span style={{ color: '#9CA3AF' }}> · </span>
                        <span style={{ color: '#FCA5A5' }}>Fin previsto:</span> {p.ffinFmt}
                      </div>
                      {p.observ && (
                        <div style={{ fontSize: 12, color: '#E5CACA', lineHeight: 1.5, marginTop: '0.15rem' }}>
                          <span style={{ color: '#FCA5A5' }}>Observación:</span> {p.observ}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div style={{ marginTop: '0.75rem', paddingTop: '0.55rem', borderTop: '1px solid rgba(248, 113, 113, 0.18)', display: 'flex', gap: '0.9rem', flexWrap: 'wrap' }}>
            <Link
              href="/suministro"
              style={{ fontSize: 12, color: '#FECACA', textDecoration: 'underline', textUnderlineOffset: 2, fontWeight: 500 }}
            >
              Ver todos los problemas de suministro
            </Link>
            <Link
              href="/vigila"
              style={{ fontSize: 12, color: '#FECACA', textDecoration: 'underline', textUnderlineOffset: 2, fontWeight: 500 }}
            >
              Vigilar una presentación
            </Link>
          </div>
        </div>
      </div>
    </section>
  )
}
