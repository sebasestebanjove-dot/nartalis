'use client'
import { useState } from 'react'
import Link from 'next/link'
import { styles } from './styles'
export default function PasswordReset({mode,token=''}:{mode:'forgot'|'reset';token?:string}){
 const [email,setEmail]=useState('')
 const [password,setPassword]=useState('')
 const [password2,setPassword2]=useState('')
 const [msg,setMsg]=useState('')
 const [error,setError]=useState('')
 const [loading,setLoading]=useState(false)
 async function submit(e:React.FormEvent){
  e.preventDefault();setMsg('');setError('')
  if(mode==='reset'&&password!==password2){setError('Las contraseñas no coinciden.');return}
  setLoading(true)
  try{
   const r=await fetch(mode==='forgot'?'/api/auth/forgot-password':'/api/auth/reset-password',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(mode==='forgot'?{email}:{token,password})})
   const d=await r.json().catch(()=>({}))
   if(!r.ok){setError(d.message||'No se pudo completar. Inténtalo de nuevo.');return}
   setMsg(d.message||'Hecho.')
  }catch{setError('No se pudo completar. Inténtalo de nuevo.')}
  finally{setLoading(false)}
 }
 return <div style={styles.pageWrap}><div style={styles.brand}>Nartalis</div><div style={styles.card}>
  <h1 style={styles.title}>{mode==='forgot'?'Recuperar contraseña':'Nueva contraseña'}</h1>
  <p style={styles.subtitle}>{mode==='forgot'?'Te enviaremos un enlace seguro a tu correo.':'Crea una contraseña nueva para Nartalis-Protege.'}</p>
  <form onSubmit={submit}>
   {mode==='forgot'?<div style={styles.field}><label style={styles.label} htmlFor="reset-email">Correo electrónico</label><input id="reset-email" style={styles.input} type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="tu@correo.com" autoComplete="email" required/></div>:
   <><div style={styles.field}><label style={styles.label} htmlFor="reset-password">Contraseña nueva</label><input id="reset-password" style={styles.input} type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Mínimo 10: mayúscula, minúscula y número" autoComplete="new-password" required/></div>
   <div style={styles.field}><label style={styles.label} htmlFor="reset-password2">Repite la contraseña</label><input id="reset-password2" style={styles.input} type="password" value={password2} onChange={e=>setPassword2(e.target.value)} placeholder="Repite la contraseña" autoComplete="new-password" required/></div></>}
   <button type="submit" style={{...styles.submitBtn,...(loading?styles.submitBtnDisabled:{})}} disabled={loading}>{loading?'Enviando…':mode==='forgot'?'Enviar enlace seguro':'Guardar contraseña nueva'}</button>
  </form>
  {msg&&<p style={{...styles.notice,color:'#065f46'}}>{msg}</p>}
  {error&&<p style={styles.error}>{error}</p>}
  <div style={styles.switchRow}><Link href="/login" style={styles.switchLink}>Volver a iniciar sesión</Link></div>
 </div></div>
}
