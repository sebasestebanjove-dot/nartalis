import { NextRequest, NextResponse } from "next/server";
import { parseAnalyticsRetentionRequest, ANALYTICS_RETENTION_MAX_BODY_BYTES } from '../../../../../lib/analytics-retention';
import { runAnalyticsRetention } from '../../../../../lib/analytics-retention-db';

export const runtime = "nodejs";

function isPreviewRuntime(): boolean {
  return process.env.VERCEL_ENV === "preview";
}

function hasExecuteFlag(): boolean {
  return process.env.ANALYTICS_RETENTION_EXECUTE_ENABLED === "1";
}

function isAuthorized(request: NextRequest): { ok: boolean; reason?: "config_missing" | "bad_secret" } {
  const secret = process.env.ANALYTICS_RETENTION_SECRET;
  if (!secret) return { ok: false, reason: "config_missing" };
  const auth = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  if (auth.length !== expected.length) return { ok: false, reason: "bad_secret" };
  let mismatch = 0;
  for (let i = 0; i < expected.length; i += 1) mismatch |= auth.charCodeAt(i) ^ expected.charCodeAt(i);
  if (mismatch !== 0) return { ok: false, reason: "bad_secret" };
  return { ok: true };
}

async function readBody(request: NextRequest): Promise<{ ok: true; body: unknown } | { ok: false; status: number; error: string }> {
  const contentLength = request.headers.get("content-length");
  if (contentLength && Number(contentLength) > ANALYTICS_RETENTION_MAX_BODY_BYTES) {
    return { ok: false, status: 413, error: "Body too large" };
  }
  const raw = await request.text();
  if (Buffer.byteLength(raw, "utf8") > ANALYTICS_RETENTION_MAX_BODY_BYTES) {
    return { ok: false, status: 413, error: "Body too large" };
  }
  if (!raw.trim()) return { ok: true, body: undefined };
  try {
    return { ok: true, body: JSON.parse(raw) as unknown };
  } catch {
    return { ok: false, status: 400, error: "Invalid JSON body" };
  }
}

export async function POST(request: NextRequest) {
  const started = Date.now();
  if (request.nextUrl.searchParams.has("secret")) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const auth = isAuthorized(request);
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, error: auth.reason === "config_missing" ? "config_missing" : "Unauthorized" },
      { status: auth.reason === "config_missing" ? 503 : 401 },
    );
  }

  if (isPreviewRuntime()) {
    return NextResponse.json({ ok: false, error: "disabled_in_environment" }, { status: 403 });
  }

  const bodyResult = await readBody(request);
  if (!bodyResult.ok) {
    return NextResponse.json({ ok: false, error: bodyResult.error }, { status: bodyResult.status });
  }
  if (bodyResult.body && typeof bodyResult.body === "object" && !Array.isArray(bodyResult.body) && "secret" in (bodyResult.body as Record<string, unknown>)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const parsed = parseAnalyticsRetentionRequest(bodyResult.body);
  if (!parsed.ok) {
    return NextResponse.json({ ok: false, error: parsed.error }, { status: 400 });
  }

  if (parsed.value.mode === "execute" && !hasExecuteFlag()) {
    return NextResponse.json({ ok: false, error: "execute_disabled" }, { status: 403 });
  }

  try {
    const result = await runAnalyticsRetention(parsed.value);
    console.info("[analytics-retention]", {
      mode: result.mode,
      dryRun: result.dryRun,
      batchSize: result.batchSize,
      maxBatches: result.maxBatches,
      categories: Object.keys(result.results),
      totals: result.totals,
      durationMs: Date.now() - started,
      ok: result.ok,
      error: result.error ?? null,
    });

    if (result.error === "already_running") {
      return NextResponse.json({ ...result, error: "already_running" }, { status: 409 });
    }
    if (result.error === "partial_failure") {
      return NextResponse.json(result, { status: 500 });
    }
    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ ok: false, error: "Retention run failed" }, { status: 500 });
  }
}
