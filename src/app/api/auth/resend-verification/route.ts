import { NextResponse } from 'next/server'
import { getNartalisSession } from '@/lib/auth'
import { sendEmailVerification } from '@/lib/email-verification'
export const dynamic='force-dynamic'
export async function POST(req:Request){
 const user=await getNartalisSession(); if(!user)return NextResponse.json({error:'No autorizado'},{status:401})
 if(user.email_verified)return NextResponse.json({ok:true,message:'Tu correo ya está verificado.'})
 await sendEmailVerification(user,new URL(req.url).origin)
 return NextResponse.json({ok:true,message:'Si tu correo aún no está verificado, te hemos enviado un enlace nuevo.'},{headers:{'Cache-Control':'no-store'}})
}
