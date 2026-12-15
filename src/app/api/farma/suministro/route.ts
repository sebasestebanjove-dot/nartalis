import { NextRequest, NextResponse } from 'next/server'
import { getProblemsForCns, normalizeCns } from '../../../../lib/suministro'

const MAX_CNS = 30

export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get('cns')
  if (!raw) {
    return NextResponse.json({ ok: false, error: 'cns requerido' }, { status: 400, headers: noStore() })
  }

  const requested = raw.split(',').map((s) => s.trim()).filter(Boolean)
  const cns = normalizeCns(requested)
  if (cns.length === 0) {
    return NextResponse.json({ ok: false, error: 'cns requerido' }, { status: 400, headers: noStore() })
  }
  if (cns.length > MAX_CNS) {
    return NextResponse.json({ ok: false, error: 'máximo 30 cns' }, { status: 400, headers: noStore() })
  }

  const { status, results } = await getProblemsForCns(cns)

  if (!status.ok) {
    return NextResponse.json(
      { ok: false, reason: 'unavailable', syncedAt: null, stale: false, results: {} },
      { status: 200, headers: noStore() },
    )
  }

  const filtered: Record<string, unknown[]> = {}
  for (const cn of cns) {
    filtered[cn] = results[cn] || []
  }

  return NextResponse.json(
    {
      ok: true,
      syncedAt: status.syncedAt,
      stale: status.stale,
      countActiveTotal: status.snapshot.activeItems.length,
      results: filtered,
    },
    { status: 200, headers: noStore() },
  )
}

function noStore(): HeadersInit {
  return {
    'Cache-Control': 'private, max-age=0, no-store',
    'Content-Type': 'application/json; charset=utf-8',
  }
}
