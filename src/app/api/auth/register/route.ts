import { NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { hashPassword, createNartalisSession, validatePasswordStrength } from '@/lib/auth'
import { sendEmailVerification } from '@/lib/email-verification'


const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    const email = typeof body.email === 'string' ? body.email.toLowerCase().trim() : ''
    const password = typeof body.password === 'string' ? body.password : ''

    if (!name) {
      return NextResponse.json({ error: 'Introduce tu nombre' }, { status: 400 })
    }
    if (!email) {
      return NextResponse.json({ error: 'Introduce tu correo electrónico' }, { status: 400 })
    }
    if (!EMAIL_RE.test(email)) {
      return NextResponse.json({ error: 'El correo electrónico no es válido' }, { status: 400 })
    }
    if (!password) {
      return NextResponse.json({ error: 'Introduce una contraseña' }, { status: 400 })
    }
    const passwordError = validatePasswordStrength(password, email, name)
    if (passwordError) {
      return NextResponse.json({ error: passwordError }, { status: 400 })
    }

    const existing = await sql`SELECT id FROM nartalis_users WHERE email = ${email}`
    if (existing.length > 0) {
      return NextResponse.json(
        { error: 'Ya existe una cuenta con este correo.' },
        { status: 409 },
      )
    }

    const [user] = await sql`
      INSERT INTO nartalis_users (name, email, password_hash, primary_provider)
      VALUES (${name}, ${email}, ${hashPassword(password)}, 'email')
      RETURNING id, name, email, avatar_url, primary_provider, google_id, apple_sub,
                status, plan, role, email_verified, created_at::text, last_login_at::text
    `

    await sql`UPDATE nartalis_users SET last_login_at = NOW() WHERE id = ${user.id}`

    try { await sendEmailVerification(user, new URL(req.url).origin) } catch {}
    await createNartalisSession(user)

    return NextResponse.json({ ok: true, needsVerification: true })
  } catch (err) {
    console.error('nartalis register error:', err)
    return NextResponse.json(
      { error: 'No se pudo completar el registro. Inténtalo de nuevo.' },
      { status: 500 },
    )
  }
}