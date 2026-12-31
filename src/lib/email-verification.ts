import { randomBytes, createHash } from 'node:crypto'
import { Resend } from 'resend'
import { sql } from '@/lib/db'
export async function sendEmailVerification(user:{id:string;email:string}, origin:string){
 const recent=await sql`SELECT count(*)::int AS n FROM nartalis_email_verification_tokens WHERE user_id=${user.id} AND created_at>NOW()-interval '1 hour'`
 if(Number(recent[0].n)>=3)return false
 const token=randomBytes(32).toString('base64url')
 const hash=createHash('sha256').update(token).digest('hex')
 await sql`INSERT INTO nartalis_email_verification_tokens(user_id,token_hash,expires_at) VALUES(${user.id},${hash},NOW()+interval '24 hours')`
 const base=(process.env.VIGILA_PUBLIC_BASE_URL||process.env.NEXTAUTH_URL||origin).replace(/\/$/,'')
 const link=base+'/verificar?token='+encodeURIComponent(token)
 const key=(process.env.RESEND_API_KEY||'').trim(); if(!key)return false
 const from=(process.env.EMAIL_FROM_VIGILA||'Nartalis <avisos@nartalis.com>').trim()
 await new Resend(key).emails.send({from,to:[user.email],subject:'Verifica tu correo de Nartalis',html:'<p>Confirma tu correo para usar Nartalis-Protege y guardar medicamentos.</p><p><a href="'+link+'">Verificar mi correo</a></p><p>El enlace caduca en 24 horas y solo puede usarse una vez. Si no has creado esta cuenta, ignora este correo.</p>',text:'Verifica tu correo de Nartalis-Protege: '+link+'\nCaduca en 24 horas y solo puede usarse una vez.'})
 return true
}
