import { NextRequest, NextResponse } from 'next/server'
import { getNartalisSession } from '../../../../../lib/auth'
import {
  assertExportSize,
  buildAccountExportPayload,
  checkAccountPrivacyRateLimit,
  fetchAccountExportData,
  getSafeAccountLogMeta,
  parsePasswordBody,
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

  const rate = checkAccountPrivacyRateLimit('export', session.id, request)
  if (!rate.allowed) {
    return json({ ok: false, error: 'rate_limited', message: 'Espera un momento antes de volver a intentarlo.' }, 429)
  }

  let rawBody: unknown
  try {
    rawBody = await request.json()
  } catch {
    return json({ ok: false, error: 'invalid_request', message: 'Body inválido.' }, 400)
  }

  const parsed = parsePasswordBody(rawBody)
  if (!parsed.ok) {
    return json({ ok: false, error: parsed.error, message: parsed.message }, parsed.status)
  }

  const reauth = await reauthenticateUserById(session.id, parsed.password)
  if (!reauth.ok) {
    return json({ ok: false, error: reauth.code, message: reauth.message }, reauth.status)
  }

  try {
    const data = await fetchAccountExportData(session.id)
    const payload = buildAccountExportPayload({ user: session, medicines: data.medicines, consultations: data.consultations })
    const sized = assertExportSize(payload)
    if (!sized.ok) {
      return json({ ok: false, error: sized.error, message: sized.message }, sized.status)
    }

    const filename = `nartalis-datos-${new Date().toISOString().slice(0, 10)}.json`
    console.info(getSafeAccountLogMeta('export', 'ok'))
    return new NextResponse(sized.json, {
      status: 200,
      headers: {
        ...NO_STORE,
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
      },
    })
  } catch {
    return json({ ok: false, error: 'internal_error', message: 'No se pudo exportar tus datos en este momento.' }, 500)
  }
}
