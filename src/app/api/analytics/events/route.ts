import { NextRequest } from 'next/server'
import { sql } from '../../../../lib/db'
import { getNartalisSession } from '../../../../lib/auth'
import { getTrackingIdsIfAllowed } from '../../../../lib/search-tracking'
import { hasAnalyticsConsentFromRequest, isSensitiveAnalyticsPath } from '../../../../lib/consent'

const EVENT_NAMES = new Set([
  'page_view',
  'medicine_view',
  'medicine_second_view',
  'cta_view',
  'cta_click',
  'registration_started',
])

const SOURCES = new Set(['organic', 'direct', 'contextual', 'internal'])
const NPAGE_RE = /^\/[^?#]{0,200}$/

export async function POST(req: NextRequest) {
  if (!hasAnalyticsConsentFromRequest(req)) {
    return new Response(null, { status: 204 })
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return new Response(null, { status: 204 })
  }
  if (typeof body !== 'object' || body === null) {
    return new Response(null, { status: 204 })
  }
  const payload = body as Record<string, unknown>

  const eventName = typeof payload.event_name === 'string' ? payload.event_name : ''
  if (!EVENT_NAMES.has(eventName)) {
    return new Response(null, { status: 204 })
  }

  const page = typeof payload.page === 'string' && NPAGE_RE.test(payload.page) ? payload.page : null
  if (!page || isSensitiveAnalyticsPath(page)) {
    return new Response(null, { status: 204 })
  }
  let nregistro: string | null = null
  if (typeof payload.nregistro === 'string') {
    const nr = payload.nregistro.trim().slice(0, 10)
    if (/^[A-Za-z0-9]{1,10}$/.test(nr)) nregistro = nr
  }
  const source = typeof payload.source === 'string' && SOURCES.has(payload.source) ? payload.source : null

  let userId: string | null = null
  try {
    const session = await getNartalisSession()
    userId = session?.id ?? null
  } catch { /* sin sesión */ }

  let anonymousId: string | null = null
  let sessionId: string | null = null
  try {
    const tracking = await getTrackingIdsIfAllowed({ source, sourcePage: page })
    anonymousId = tracking?.anonymousId ?? null
    sessionId = tracking?.sessionId ?? null
  } catch { /* sin tracking */ }

  if (!anonymousId && !sessionId) {
    return new Response(null, { status: 204 })
  }

  try {
    await sql`
      INSERT INTO nartalis_events (
        event_name, visitor_id, user_id, page, nregistro, source,
        anonymous_id, session_id
      )
      VALUES (
        ${eventName}, ${null}, ${userId},
        ${page}, ${nregistro}, ${source},
        ${anonymousId}, ${sessionId}
      )
    `
  } catch (err) {
    console.error('analytics events insert error:', err)
  }
  return new Response(null, { status: 204 })
}
