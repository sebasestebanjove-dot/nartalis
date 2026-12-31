import { NextResponse } from 'next/server'
import { createHash } from 'node:crypto'
import { sql } from '@/lib/db'
import { hashPassword, validatePasswordStrength } from '@/lib/auth'
export const dynamic='force-dynamic'
const bad=(m:string,s=400)=>NextResponse.json({ok:false,message:m},{status:s,headers:{'Cache-Control':'no-store'}})
export async function POST(req:Request){
 let body:any;try{body=await req.json()}catch{return bad('Solicitud no válida.')}
 const token=String(body?.token||'')
 const password=String(body?.password||'')
 if(token.length<20)return bad('El enlace no es válido o ha caducado.')
 const passwordError=validatePasswordStrength(password)
 if(passwordError)return bad(passwordError)
 const hash=createHash('sha256').update(token).digest('hex')
 const rows=await sql`SELECT id,user_id FROM nartalis_password_reset_tokens WHERE token_hash=${hash} AND used_at IS NULL AND expires_at>NOW() LIMIT 1`
 if(!rows.length)return bad('El enlace no es válido o ha caducado.')
 const row=rows[0]
 await sql`UPDATE nartalis_users SET password_hash=${hashPassword(password)},email_verified=TRUE,password_changed_at=NOW(),updated_at=NOW() WHERE id=${row.user_id} AND status='ACTIVE'`
 await sql`UPDATE nartalis_password_reset_tokens SET used_at=NOW() WHERE user_id=${row.user_id} AND used_at IS NULL`
 return NextResponse.json({ok:true,message:'Contraseña actualizada. Ya puedes iniciar sesión.'},{headers:{'Cache-Control':'no-store'}})
}
