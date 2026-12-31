import { NextResponse } from 'next/server'
import { randomBytes, createHash } from 'node:crypto'
import { Resend } from 'resend'
import { sql } from '@/lib/db'
export const dynamic='force-dynamic'
const generic=()=>NextResponse.json({ok:true,message:'Si existe una cuenta con ese correo, te enviaremos un enlace para restablecer tu contraseña.'},{headers:{'Cache-Control':'no-store'}})
export async function POST(req:Request){
 let body:any;try{body=await req.json()}catch{return generic()}
 if(body?.website)return generic()
 const email=String(body?.email||'').trim().toLowerCase()
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return generic()
 try{
  const users=await sql`SELECT id,email FROM nartalis_users WHERE lower(email)=${email} AND status='ACTIVE' AND password_hash IS NOT NULL LIMIT 1`
  if(!users.length)return generic()
  const user=users[0]
  const recent=await sql`SELECT count(*)::int AS n FROM nartalis_password_reset_tokens WHERE user_id=${user.id} AND created_at>NOW()-interval '1 hour'`
  if(Number(recent[0].n)>=3)return generic()
  const token=randomBytes(32).toString('base64url')
  const hash=createHash('sha256').update(token).digest('hex')
  await sql`INSERT INTO nartalis_password_reset_tokens(user_id,token_hash,expires_at) VALUES(${user.id},${hash},NOW()+interval '60 minutes')`
  const base=(process.env.VIGILA_PUBLIC_BASE_URL||process.env.NEXTAUTH_URL||new URL(req.url).origin).replace(/\/$/,'')
  const link=base+'/restablecer?token='+encodeURIComponent(token)
  const key=(process.env.RESEND_API_KEY||'').trim()
  if(key){
   const from=(process.env.EMAIL_FROM_VIGILA||'Nartalis <avisos@nartalis.com>').trim()
   await new Resend(key).emails.send({from,to:[user.email],subject:'Restablece tu contraseña de Nartalis',html:'<p>Has pedido restablecer tu contraseña de Nartalis-Protege.</p><p><a href="'+link+'">Crear una contraseña nueva</a></p><p>El enlace caduca en 60 minutos y solo puede usarse una vez. Si no lo has pedido, ignora este correo.</p>',text:'Restablece tu contraseña de Nartalis-Protege: '+link+'\nCaduca en 60 minutos y solo puede usarse una vez.'})
  }
 }catch(e){console.error('forgot-password error')}
 return generic()
}
