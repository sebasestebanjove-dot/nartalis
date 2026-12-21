import { NextRequest, NextResponse } from 'next/server'
import { destroyNartalisSession, getNartalisSession } from '../../../../../lib/auth'
import {
  checkAccountPrivacyRateLimit,
  deleteNartalisAccount,
  getSafeAccountLogMeta,
  parseDeleteBody,
  reauthenticateUserById,
  validatePrivacyRequestSecurity,
} from '../../../../../lib/account-privacy'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const NO_STORE = { 'Cache-Control': 'no-store, private', 'Pragma': 'no-cache', 'X-Robots-Tag': 'noindex, nofollow' }

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE })
}

export async function POST(request: NextRequest) {
  const security = validatePrivacyRequestSecurity(request)
  if (!security.ok) {
    return json({ ok: false, error: security.error, message: security.message }, security.status)
  }

  const session = await getNartalisSession()
  if (!session) {
    return json({ ok: false, error: 'unauthorized', message: 'No autorizado.' }, 401)
  }

  const rate = checkAccountPrivacyRateLimit('delete', session.id, request)
  if (!rate.allowed) {
    return json({ ok: false, error: 'rate_limited', message: 'Espera un momento antes de volver a intentarlo.' }, 429)
  }

  let rawBody: unknown
  try {
    rawBody = await request.json()
  } catch {
    return json({ ok: false, error: 'invalid_request', message: 'Body inválido.' }, 400)
  }

  const parsed = parseDeleteBody(rawBody)
  if (!parsed.ok) {
    return json({ ok: false, error: parsed.error, message: parsed.message }, parsed.status)
  }

  const reauth = await reauthenticateUserById(session.id, parsed.password)
  if (!reauth.ok) {
    return json({ ok: false, error: reauth.code, message: reauth.message }, reauth.status)
  }

  try {
    const result = await deleteNartalisAccount(session.id)
    if (!result.ok) {
      if (result.reason === 'last_admin') {
        return json({ ok: false, error: 'last_admin', message: 'No puedes eliminar la última cuenta administradora activa.' }, 409)
      }
      if (result.reason === 'not_found') {
        return json({ ok: false, error: 'unauthorized', message: 'No autorizado.' }, 401)
      }
      return json({ ok: false, error: 'internal_error', message: 'No se pudo eliminar la cuenta en este momento.' }, 500)
    }

    await destroyNartalisSession()
    console.info(getSafeAccountLogMeta('delete', 'ok'))
    return json({ ok: true, message: 'Tu cuenta de Nartalis se ha eliminado.' }, 200)
  } catch {
    return json({ ok: false, error: 'internal_error', message: 'No se pudo eliminar la cuenta en este momento.' }, 500)
  }
}
