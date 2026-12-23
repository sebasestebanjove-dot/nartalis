'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import EspacioAccountActions from './EspacioAccountActions'

type Medicamento = {
  nregistro: string
  nombre: string
  is_favorite: boolean
}

type Consulta = {
  nregistro: string
  nombre: string
  consulted_at: string
}

type EspacioDashboardProps = {
  name: string | null
  welcome?: boolean
  role?: 'USER' | 'ADMIN'
  plan?: 'FREE' | 'PREMIUM'
  email: string | null
  primaryProvider: 'email' | 'google' | 'apple'
  medicamentos?: Medicamento[]
  consultas?: Consulta[]
}

function formatDate(iso: string) {
  try {
    return new Intl.DateTimeFormat('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
  } catch {
    return iso
  }
}

export default function EspacioDashboard({ name, welcome: _welcome, role: _role, plan: _plan, email, primaryProvider, medicamentos: initialMeds = [], consultas = [] }: EspacioDashboardProps) {
  const router = useRouter()
  const [medicamentos, setMedicamentos] = useState(initialMeds)
  const [query, setQuery] = useState('')
  const [accountDeleted, setAccountDeleted] = useState(false)
  const [isPending, startTransition] = useTransition()

  if (accountDeleted) {
    return (
      <main style={{ minHeight: '100vh', background: '#FAFAF8', color: '#1F2937', fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif" }}>
        <div style={{ maxWidth: 760, margin: '0 auto', padding: '48px 20px 64px' }}>
          <div style={{ border: '1px solid #DCEAE7', borderRadius: 16, background: '#FFFFFF', padding: 20 }}>
            <div style={{ display: 'grid', gap: 10 }}>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#134E4A' }}>Cuenta eliminada</div>
              <p role="status" aria-live="polite" style={{ margin: 0, fontSize: 14, color: '#166534', lineHeight: 1.5 }}>
                Tu cuenta de Nartalis se ha eliminado.
              </p>
              <p style={{ margin: 0, fontSize: 13, color: '#526160', lineHeight: 1.6 }}>
                La sesión de este dispositivo se ha cerrado. Los avisos de Nartalis Vigila se gestionan por separado.
              </p>
              <div>
                <Link href="/" style={{ display: 'inline-block', border: '1px solid #0F766E', background: '#0F766E', color: '#fff', borderRadius: 10, padding: '10px 14px', fontSize: 14, fontWeight: 600, textDecoration: 'none' }}>Aceptar</Link>
              </div>
            </div>
          </div>
          <footer style={{ marginTop: 32, fontSize: 12, color: '#64748B' }}>
            <p>Nartalis no sustituye la consulta con tu médico o farmacéutico. La información mostrada procede de fuentes oficiales (CIMA/AEMPS).</p>
          </footer>
        </div>
      </main>
    )
  }

  const onSearch = (e: React.FormEvent) => {
    e.preventDefault()
    const q = query.trim()
    if (!q) return
    router.push(`/?q=${encodeURIComponent(q)}`)
  }

  const toggleFavorite = (nregistro: string, current: boolean) => {
    startTransition(async () => {
      const res = await fetch('/api/espacio/medicamentos', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nregistro, is_favorite: !current }),
      })
      if (!res.ok) return
      setMedicamentos((prev) => prev.map((m) => m.nregistro === nregistro ? { ...m, is_favorite: !current } : m))
    })
  }

  const favoritos = medicamentos.filter((m) => m.is_favorite)

  return (
    <main style={{ minHeight: '100vh', background: '#FAFAF8', color: '#1F2937', fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif" }}>
      <div style={{ maxWidth: 760, margin: '0 auto', padding: '48px 20px 64px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
          <div>
            <p style={{ fontSize: 13, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#0F766E', marginBottom: 8 }}>Nartalis</p>
            <h1 style={{ fontSize: 30, lineHeight: 1.2, color: '#134E4A', margin: 0 }}>Mi espacio</h1>
            <p style={{ marginTop: 10, color: '#526160', fontSize: 15 }}>Hola{name ? `, ${name}` : ''}. Este es tu espacio personal de Nartalis.</p>
          </div>
          <Link href="/buscar" style={{ color: '#0F766E', fontSize: 14, textDecoration: 'underline', textUnderlineOffset: 3 }}>Ir a buscar medicamentos</Link>
        </div>

        <section style={{ marginTop: 28, background: '#FFFFFF', border: '1px solid #DCEAE7', borderRadius: 16, padding: 20 }}>
          <h2 style={{ margin: 0, fontSize: 17, color: '#134E4A' }}>Buscar medicamento</h2>
          <p style={{ marginTop: 8, marginBottom: 14, fontSize: 14, color: '#526160' }}>Busca en Nartalis y guarda aquí los medicamentos que quieras tener a mano.</p>
          <form onSubmit={onSearch} style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Nombre o número de registro"
              aria-label="Buscar medicamento"
              style={{ flex: '1 1 260px', border: '1px solid #CFE0DC', borderRadius: 10, padding: '11px 12px', fontSize: 15, color: '#1F2937', background: '#fff' }}
            />
            <button type="submit" style={{ border: 'none', background: '#0F766E', color: '#fff', borderRadius: 10, padding: '11px 16px', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>Buscar</button>
          </form>
        </section>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16, marginTop: 16 }}>
          <section style={{ background: '#FFFFFF', border: '1px solid #DCEAE7', borderRadius: 16, padding: 20 }}>
            <h2 style={{ margin: 0, fontSize: 17, color: '#134E4A' }}>Mis medicamentos</h2>
            <p style={{ marginTop: 8, marginBottom: 14, fontSize: 14, color: '#526160' }}>Medicamentos que has guardado en tu espacio.</p>
            {medicamentos.length === 0 ? (
              <p style={{ fontSize: 14, color: '#64748B', margin: 0 }}>Todavía no has guardado medicamentos.</p>
            ) : (
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 10 }}>
                {medicamentos.map((m) => (
                  <li key={m.nregistro} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start', borderTop: '1px solid #EDF4F2', paddingTop: 10 }}>
                    <div>
                      <Link href={`/medicamento/${encodeURIComponent(m.nregistro)}`} style={{ color: '#134E4A', fontSize: 14, fontWeight: 600, textDecoration: 'none' }}>{m.nombre}</Link>
                      <div style={{ fontSize: 12, color: '#64748B', marginTop: 2 }}>N. registro {m.nregistro}</div>
                    </div>
                    <button type="button" onClick={() => toggleFavorite(m.nregistro, m.is_favorite)} disabled={isPending} aria-label={m.is_favorite ? `Quitar ${m.nombre} de favoritos` : `Marcar ${m.nombre} como favorito`} style={{ border: '1px solid #CFE0DC', background: m.is_favorite ? '#ECFDF5' : '#fff', color: '#0F766E', borderRadius: 999, padding: '6px 10px', fontSize: 12, cursor: 'pointer', whiteSpace: 'nowrap' }}>
                      {m.is_favorite ? 'Favorito' : 'Marcar favorito'}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section style={{ background: '#FFFFFF', border: '1px solid #DCEAE7', borderRadius: 16, padding: 20 }}>
            <h2 style={{ margin: 0, fontSize: 17, color: '#134E4A' }}>Favoritos</h2>
            <p style={{ marginTop: 8, marginBottom: 14, fontSize: 14, color: '#526160' }}>Acceso rápido a los medicamentos que más usas.</p>
            {favoritos.length === 0 ? (
              <p style={{ fontSize: 14, color: '#64748B', margin: 0 }}>Marca un medicamento como favorito para verlo aquí.</p>
            ) : (
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 10 }}>
                {favoritos.map((m) => (
                  <li key={m.nregistro} style={{ borderTop: '1px solid #EDF4F2', paddingTop: 10 }}>
                    <Link href={`/medicamento/${encodeURIComponent(m.nregistro)}`} style={{ color: '#134E4A', fontSize: 14, fontWeight: 600, textDecoration: 'none' }}>{m.nombre}</Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <section style={{ marginTop: 16, background: '#FFFFFF', border: '1px solid #DCEAE7', borderRadius: 16, padding: 20 }}>
          <h2 style={{ margin: 0, fontSize: 17, color: '#134E4A' }}>Últimas consultas</h2>
          <p style={{ marginTop: 8, marginBottom: 14, fontSize: 14, color: '#526160' }}>Medicamentos que has consultado recientemente.</p>
          {consultas.length === 0 ? (
            <p style={{ fontSize: 14, color: '#64748B', margin: 0 }}>Todavía no hay consultas registradas.</p>
          ) : (
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 10 }}>
              {consultas.map((c) => (
                <li key={`${c.nregistro}-${c.consulted_at}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start', borderTop: '1px solid #EDF4F2', paddingTop: 10, flexWrap: 'wrap' }}>
                  <div>
                    <Link href={`/medicamento/${encodeURIComponent(c.nregistro)}`} style={{ color: '#134E4A', fontSize: 14, fontWeight: 600, textDecoration: 'none' }}>{c.nombre}</Link>
                    <div style={{ fontSize: 12, color: '#64748B', marginTop: 2 }}>N. registro {c.nregistro}</div>
                  </div>
                  <div style={{ fontSize: 12, color: '#64748B' }}>{formatDate(c.consulted_at)}</div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section style={{ marginTop: 16 }}>
          {email && <EspacioAccountActions email={email} primaryProvider={primaryProvider} onDeleted={() => setAccountDeleted(true)} />}
        </section>

        <footer style={{ marginTop: 32, fontSize: 12, color: '#64748B' }}>
          <p>Nartalis no sustituye la consulta con tu médico o farmacéutico. La información mostrada procede de fuentes oficiales (CIMA/AEMPS).</p>
        </footer>
      </div>
    </main>
  )
}
