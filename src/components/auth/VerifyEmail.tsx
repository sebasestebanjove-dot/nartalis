'use client'
import { useState } from 'react'
import Link from 'next/link'
import { styles } from './styles'
export default function VerifyEmail({token}:{token:string}){
 const [msg,setMsg]=useState('');const [ok,setOk]=useState(false);const [busy,setBusy]=useState(false)
 async function verify(){setBusy(true);setMsg('');try{const r=await fetch('/api/auth/verify-email',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token})});const d=await r.json().catch(()=>null);setOk(r.ok);setMsg(d?.message||d?.error||'No se pudo verificar.')}catch{setMsg('No se pudo verificar. Inténtalo de nuevo.')}finally{setBusy(false)}}
 return <main style={styles.pageWrap}><div style={styles.card}><div style={styles.brand}>Nartalis</div><h1 style={styles.title}>Verifica tu correo</h1><p style={styles.subtitle}>Confirma tu correo para guardar medicamentos en Nartalis-Protege.</p>{msg&&<p style={ok?styles.notice:styles.error}>{msg}</p>}{!ok&&<button style={styles.submitBtn} onClick={verify} disabled={busy||!token}>{busy?'Verificando...':'Verificar mi correo'}</button>}{ok&&<Link href="/espacio" style={{...styles.submitBtn,display:'block',textAlign:'center',textDecoration:'none'}}>Ir a Mi botiquín</Link>}<p style={styles.legal}><Link href="/login" style={styles.legalLink}>Volver a iniciar sesión</Link></p></div></main>
}
