'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState, useTransition } from 'react'
import EspacioAccountActions from './EspacioAccountActions'
import HeaderAuthActions from '@/components/auth/HeaderAuthActions'

type Medicamento = {
  nregistro: string
  nombre: string
  is_favorite: boolean
  in_vigila?: boolean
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
  hasPassword?: boolean
  emailVerified?: boolean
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

export default function EspacioDashboard({ name, welcome: _welcome, role: _role, plan: _plan, email, primaryProvider, hasPassword, emailVerified, medicamentos: initialMeds = [], consultas: initialConsultas = [] }: EspacioDashboardProps) {
  const router = useRouter()
  const [medicamentos, setMedicamentos] = useState(initialMeds)
  const [consultas, setConsultas] = useState(initialConsultas)
  const [query, setQuery] = useState('')
  const [suggestions, setSuggestions] = useState<Array<{ nombre: string; registro: string }>>([])
  const [searchMsg, setSearchMsg] = useState('')
  const [accountDeleted, setAccountDeleted] = useState(false)
  const [showAllMeds, setShowAllMeds] = useState(false)
  const [isPending, startTransition] = useTransition()

  useEffect(() => {
    const q = query.trim()
    if (q.length < 2) { setSuggestions([]); return }
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const r = await fetch('/api/farma/suggest?q=' + encodeURIComponent(q), { signal: controller.signal })
        const data = await r.json()
        let list = (data.resultados || []).slice(0, 8)
        if (list.length === 0) {
          const r2 = await fetch('/api/farma/search?q=' + encodeURIComponent(q) + '&type=text&source=espacio&source_page=/espacio', { signal: controller.signal })
          const data2 = await r2.json()
          list = (data2.resultados || []).map((item: any) => ({ nombre: item.nombre, registro: item.registro })).filter((item: any) => item.nombre && item.registro).slice(0, 8)
        }
        setSuggestions(list)
      } catch { setSuggestions([]) }
    }, 250)
    return () => { clearTimeout(timer); controller.abort() }
  }, [query])

  const saveMed = (item: { nombre: string; registro: string }) => {
    startTransition(async () => {
      const res = await fetch('/api/espacio/medicamentos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nregistro: item.registro, nombre: item.nombre }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) { setSearchMsg(data.error || 'No se pudo guardar el medicamento.'); return }
      if (data.alreadySaved) { setSearchMsg('Este medicamento ya est\u00e1 en tu botiqu\u00edn.'); return }
      setMedicamentos((prev) => [{ nregistro: item.registro, nombre: item.nombre, is_favorite: false }, ...prev])
      setSearchMsg('Guardado en Mi botiqu\u00edn.')
      setSuggestions([])
      setQuery('')
    })
  }

  const onSearch = (e: React.FormEvent) => {
    e.preventDefault()
    if (suggestions.length > 0) saveMed(suggestions[0])
  }

  const toggleFavorite = (nregistro: string, current: boolean) => {
    startTransition(async () => {
      const res = await fetch('/api/espacio/medicamentos/'+encodeURIComponent(nregistro), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_favorite: !current }),
      })
      if (!res.ok) return
      setMedicamentos((prev) => prev.map((m) => m.nregistro === nregistro ? { ...m, is_favorite: !current } : m))
    })
  }

  if (accountDeleted) {
    return (
      <main style={{ minHeight: '100vh', background: 'linear-gradient(180deg,#f7fbf7,#eef7f1)', color: '#1F2937', fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif" }}>
        <div style={{ maxWidth: 1120, margin: '0 auto', padding: '0 20px 64px' }}>
          <div style={{ border: '1px solid #DCEAE7', borderRadius: 16, background: '#FFFFFF', padding: 20 }}>
            <div style={{ display: 'grid', gap: 10 }}>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#134E4A' }}>Cuenta eliminada</div>
              <p role="status" aria-live="polite" style={{ margin: 0, fontSize: 14, color: '#166534', lineHeight: 1.5 }}>
                Tu cuenta de Nartalis se ha eliminado.
              </p>
              <p style={{ margin: 0, fontSize: 13, color: '#526160', lineHeight: 1.6 }}>
                La sesión de este dispositivo se ha cerrado. Los avisos de Nartalis-Vigila se gestionan por separado.
              </p>
              <div>
                <Link href="/" style={{ display: 'inline-block', border: '1px solid #0F766E', background: '#0F766E', color: '#fff', borderRadius: 10, padding: '10px 14px', fontSize: 14, fontWeight: 600, textDecoration: 'none' }}>Aceptar</Link>
              </div>
            </div>
          </div>
          <footer style={{ marginTop: 32, fontSize: 12, color: '#64748B' }}>
            <p>Nartalis no sustituye la consulta a ningún médico o farmacéutico. La información mostrada procede de fuentes oficiales (CIMA/AEMPS).</p>
          </footer>
        </div>
      </main>
    )
  }

  const removeMed = (m: Medicamento) => {
    if (!window.confirm('Quitar '+m.nombre+' de Mi botiqu\u00edn?')) return
    startTransition(async () => {
      const res = await fetch('/api/espacio/medicamentos/'+encodeURIComponent(m.nregistro), { method: 'DELETE' })
      if (!res.ok) { setSearchMsg('No se pudo quitar el medicamento.'); return }
      setMedicamentos((prev) => prev.filter((x) => x.nregistro !== m.nregistro))
      setSearchMsg('Medicamento quitado de Mi botiqu\u00edn.')
    })
  }

  const favoritos = medicamentos.filter((m) => m.is_favorite)
  const orderedMeds = [...medicamentos].sort((a,b)=>Number(b.is_favorite)-Number(a.is_favorite))
  const visibleMeds = showAllMeds ? orderedMeds : orderedMeds.slice(0,6)

  return (
    <main style={{ minHeight: '100vh', background: '#FAFAF8', color: '#1F2937', fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif" }}>
      <div style={{ maxWidth: 760, margin: '0 auto', padding: '48px 20px 64px' }}>
        <header style={{minHeight:76,display:'flex',alignItems:'center',justifyContent:'space-between',gap:20,flexWrap:'wrap',borderBottom:'1px solid #dbe9df',marginBottom:42}}><Link href="/" style={{color:'#064e3b',fontSize:28,fontWeight:800,textDecoration:'none'}}>Nartalis</Link><nav style={{display:'flex',alignItems:'center',gap:26,flexWrap:'wrap',fontWeight:650}}><Link href="/" style={{color:'#173f35',textDecoration:'none'}}>Inicio</Link><Link href="/buscar" style={{color:'#173f35',textDecoration:'none'}}>Busca</Link><Link href="/vigila" style={{color:'#173f35',textDecoration:'none'}}>Vigila</Link><Link href="/espacio" style={{color:'#047857',textDecoration:'none',borderBottom:'3px solid #10b981',padding:'26px 0 23px'}}>Protege</Link><Link href="/politica-de-privacidad" style={{color:'#173f35',textDecoration:'none'}}>Privacidad</Link><HeaderAuthActions /></nav></header><div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
          <div>
            <p style={{ fontSize: 13, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#0F766E', marginBottom: 8 }}>Nartalis</p>
            <h1 style={{ fontSize: 30, lineHeight: 1.2, color: '#134E4A', margin: 0 }}>{'Mi botiqu\u00edn'}</h1>
            <p style={{ marginTop: 10, color: '#526160', fontSize: 15 }}>Hola{name ? `, ${name}` : ''}. Este es tu {'botiqu\u00edn'} personal en Nartalis-Protege.</p>
          </div>
          <Link href="/buscar" style={{background:'#047857',color:'#fff',borderRadius:999,padding:'13px 20px',fontWeight:800,textDecoration:'none'}}>Buscar medicamentos</Link>
        </div>

        {!emailVerified && <section style={{marginTop:24,background:'#fff7ed',border:'1px solid #fed7aa',borderRadius:22,padding:22}}><strong style={{color:'#9a3412'}}>Verifica tu correo</strong><p style={{color:'#7c2d12',lineHeight:1.5}}>Te hemos enviado un enlace. Hasta verificarlo no podrás guardar medicamentos en Nartalis-Protege.</p><button type="button" onClick={async()=>{await fetch('/api/auth/resend-verification',{method:'POST'});setSearchMsg('Si tu correo aún no está verificado, te hemos enviado un enlace nuevo.')}} style={{border:'none',background:'#9a3412',color:'#fff',borderRadius:999,padding:'11px 16px',fontWeight:800,cursor:'pointer'}}>Reenviar enlace</button></section>}
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(220px,1fr))',gap:16,marginTop:28}}><Link href="/buscar" style={{background:'#e7f6ec',border:'1px solid #cde9d6',borderRadius:22,padding:22,color:'#064e3b',textDecoration:'none'}}><strong>Nartalis-Busca</strong><p style={{color:'#527067'}}>Prospectos y fichas oficiales.</p></Link><Link href="/vigila" style={{background:'#e7f6ec',border:'1px solid #cde9d6',borderRadius:22,padding:22,color:'#064e3b',textDecoration:'none'}}><strong>Nartalis-Vigila</strong><p style={{color:'#527067'}}>Avisos de suministro.</p></Link><div style={{background:'#064e3b',borderRadius:22,padding:22,color:'#fff'}}><strong>Nartalis-Protege</strong><p>{medicamentos.length} medicamentos guardados · {favoritos.length} favoritos</p></div></div><section style={{ marginTop: 16, background: '#FFFFFF', border: '1px solid #DCEAE7', borderRadius: 16, padding: 20 }}>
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
          {suggestions.length > 0 && (
            <ul style={{ listStyle: 'none', padding: 0, margin: '12px 0 0', display: 'grid', gap: 8 }}>
              {suggestions.map((item) => (
                <li key={item.registro} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', border: '1px solid #DCEAE7', borderRadius: 12, padding: '10px 12px' }}>
                  <span style={{ fontSize: 14, color: '#134E4A', fontWeight: 600 }}>{item.nombre}</span>
                  <span style={{display:'flex',gap:8,flexWrap:'wrap'}}><Link href={'/buscar/documento?nregistro='+encodeURIComponent(item.registro)+'&tipo=prospecto'} style={{border:'1px solid #047857',color:'#047857',borderRadius:999,padding:'8px 12px',fontSize:13,fontWeight:700,textDecoration:'none',whiteSpace:'nowrap'}}>Ver ficha</Link><button type="button" onClick={() => saveMed(item)} disabled={isPending} style={{ border: 'none', background: '#0F766E', color: '#fff', borderRadius: 999, padding: '8px 12px', fontSize: 13, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>Guardar</button></span>
                </li>
              ))}
            </ul>
          )}
          {searchMsg && <p role="status" aria-live="polite" style={{ marginTop: 12, fontSize: 14, color: '#166534', fontWeight: 700 }}>{searchMsg}</p>}
        </section>

        ﻿<section style={{marginTop:16,background:'#fff',border:'1px solid #DCEAE7',borderRadius:22,padding:22}}>
<h2 style={{margin:0,fontSize:20,color:'#064e3b'}}>Mis medicamentos</h2>
<p style={{color:'#527067',margin:'10px 0 20px',lineHeight:1.5}}>Favoritos primero. Estrella amarilla: favorito. Campana azul: en Nartalis-Vigila.</p>
{medicamentos.length===0?<p style={{color:'#64748B'}}>Todavía no has guardado medicamentos.</p>:<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(240px,1fr))',gap:16,marginTop:4}}>
{visibleMeds.map(m=><article key={m.nregistro} style={{position:'relative',background:'#e7f6ec',border:'1px solid #cde9d6',borderRadius:22,padding:22,minHeight:150}}>
<button type="button" onClick={()=>toggleFavorite(m.nregistro,m.is_favorite)} disabled={isPending} aria-label="Favorito" style={{position:'absolute',top:14,right:14,border:'none',background:'transparent',fontSize:26,cursor:'pointer',color:m.is_favorite?'#f59e0b':'#9fb8ad'}}>{m.is_favorite?'★':'☆'}</button>
{m.in_vigila&&<span title="En Nartalis-Vigila" style={{position:'absolute',top:52,right:16,width:30,height:30,borderRadius:'50%',background:'#2563eb',color:'#fff',display:'grid',placeItems:'center'}}>🔔</span>}
<Link href={'/buscar/documento?nregistro='+encodeURIComponent(m.nregistro)+'&tipo=prospecto'} style={{color:'#064e3b',fontWeight:800,textDecoration:'none',display:'block',paddingRight:42,lineHeight:1.35}}>{m.nombre}</Link>
<div style={{color:'#527067',fontSize:13,marginTop:12}}>N. registro {m.nregistro}</div>
{m.in_vigila&&<div style={{color:'#2563eb',fontWeight:750,fontSize:13,marginTop:8}}>En Nartalis-Vigila</div>}
<button type="button" onClick={()=>removeMed(m)} disabled={isPending} style={{marginTop:16,border:'1px solid #dc2626',background:'#fff',color:'#dc2626',borderRadius:999,padding:'8px 13px',fontWeight:750,cursor:'pointer'}}>Quitar del botiquín</button></article>)}
</div>}
{medicamentos.length>6&&<button type="button" onClick={()=>setShowAllMeds(!showAllMeds)} style={{marginTop:18,border:'1px solid #047857',background:'#fff',color:'#047857',borderRadius:999,padding:'11px 18px',fontWeight:800,cursor:'pointer'}}>{showAllMeds?'Ver menos':'Ver todos ('+medicamentos.length+')'}</button>}
</section>
<section style={{ marginTop: 16, background: '#FFFFFF', border: '1px solid #DCEAE7', borderRadius: 16, padding: 20 }}>
          <h2 style={{ margin: 0, fontSize: 17, color: '#134E4A' }}>Últimas consultas</h2>
          <p style={{ marginTop: 8, marginBottom: 14, fontSize: 14, color: '#526160' }}>Medicamentos que has consultado recientemente.</p>{consultas.length>0&&<button type="button" onClick={async()=>{if(!window.confirm('Borrar tus últimas consultas?'))return;const r=await fetch('/api/espacio/historial',{method:'DELETE'});if(r.ok)setConsultas([])}} style={{marginBottom:14,border:'1px solid #dc2626',background:'#fff',color:'#dc2626',borderRadius:999,padding:'8px 13px',fontWeight:750,cursor:'pointer'}}>Borrar historial</button>}
          {consultas.length === 0 ? (
            <p style={{ fontSize: 14, color: '#64748B', margin: 0 }}>Todavía no hay consultas registradas.</p>
          ) : (
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 10 }}>
              {consultas.map((c) => (
                <li key={`${c.nregistro}-${c.consulted_at}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start', borderTop: '1px solid #EDF4F2', paddingTop: 10, flexWrap: 'wrap' }}>
                  <div>
                    <Link href={`/buscar/documento?nregistro=${encodeURIComponent(c.nregistro)}&tipo=prospecto`} style={{ color: '#134E4A', fontSize: 14, fontWeight: 600, textDecoration: 'none' }}>{c.nombre}</Link>
                    <div style={{ fontSize: 12, color: '#64748B', marginTop: 2 }}>N. registro {c.nregistro}</div>
                  </div>
                  <div style={{ fontSize: 12, color: '#64748B' }}>{formatDate(c.consulted_at)}</div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section style={{ marginTop: 16 }}>
          {email && <EspacioAccountActions email={email} primaryProvider={primaryProvider} hasPassword={hasPassword} onDeleted={() => setAccountDeleted(true)} />}
        </section>

        <footer style={{ marginTop: 32, fontSize: 12, color: '#64748B' }}>
          <p>Nartalis no sustituye la consulta a ningún médico o farmacéutico. La información mostrada procede de fuentes oficiales (CIMA/AEMPS).</p>
        </footer>
      </div>
    </main>
  )
}
