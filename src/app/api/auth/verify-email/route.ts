import { NextResponse } from 'next/server'
import { createHash } from 'node:crypto'
import { sql } from '@/lib/db'
export const dynamic='force-dynamic'
export async function POST(req:Request){
 let body:any;try{body=await req.json()}catch{return NextResponse.json({error:'Enlace no válido.'},{status:400})}
 const token=String(body?.token||''); if(token.length<20)return NextResponse.json({error:'Enlace no válido.'},{status:400})
 const hash=createHash('sha256').update(token).digest('hex')
 const rows=await sql`SELECT user_id FROM nartalis_email_verification_tokens WHERE token_hash=${hash} AND used_at IS NULL AND expires_at>NOW() LIMIT 1`
 if(!rows.length)return NextResponse.json({error:'El enlace ha caducado o ya se ha usado.'},{status:400})
 await sql`UPDATE nartalis_users SET email_verified=TRUE,updated_at=NOW() WHERE id=${rows[0].user_id}`
 await sql`UPDATE nartalis_email_verification_tokens SET used_at=NOW() WHERE user_id=${rows[0].user_id} AND used_at IS NULL`
 return NextResponse.json({ok:true,message:'Correo verificado. Ya puedes guardar medicamentos en Nartalis-Protege.'},{headers:{'Cache-Control':'no-store'}})
}
