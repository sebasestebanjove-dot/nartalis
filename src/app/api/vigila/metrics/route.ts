import { NextRequest, NextResponse } from "next/server";
import { parseMetricPayload, VIGILA_METRICS_MAX_BODY_BYTES, isSameOriginMetricRequest } from "../../../../lib/vigila-metrics";
import { incrementVigilaMetric } from "../../../../lib/vigila-metrics";
import { checkRateLimit } from "../../../../lib/vigila-subscription";

const NO_STORE = { "Cache-Control": "no-store" };

export async function POST(request: NextRequest) {
  if (!isSameOriginMetricRequest(request)) {
    return new NextResponse(null, { status: 204, headers: NO_STORE });
  }

  const len = Number(request.headers.get("content-length") || "0");
  if (Number.isFinite(len) && len > VIGILA_METRICS_MAX_BODY_BYTES) {
    return new NextResponse(null, { status: 204, headers: NO_STORE });
  }

  let body: unknown;
  try {
    const raw = await request.text();
    if (raw.length > VIGILA_METRICS_MAX_BODY_BYTES) return new NextResponse(null, { status: 204, headers: NO_STORE });
    body = raw ? JSON.parse(raw) : null;
  } catch {
    return new NextResponse(null, { status: 204, headers: NO_STORE });
  }

  const parsed = parseMetricPayload(body, process.env);
  if (!parsed.ok) return new NextResponse(null, { status: 204, headers: NO_STORE });

  const rl = checkRateLimit(`vigila-metrics:${parsed.data.eventName}`, 120, 60_000);
  if (!rl.allowed) return new NextResponse(null, { status: 204, headers: NO_STORE });

  try {
    await incrementVigilaMetric({
      eventName: parsed.data.eventName,
      page: parsed.data.page,
      originCode: parsed.data.originCode,
      cn: parsed.data.cn,
    });
  } catch {
    // no romper UX por métricas
  }

  return new NextResponse(null, { status: 204, headers: NO_STORE });
}
