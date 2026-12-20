import { NextRequest, NextResponse } from "next/server";
import { parseRetentionRequest, VIGILA_RETENTION_MAX_BODY_BYTES } from "../../../../../lib/vigila-retention";
import { runVigilaRetention } from "../../../../../lib/vigila-retention-db";
import { timingSafeEqualString } from "../../../../../lib/vigila-subscription";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "no-store" };

type ErrorCode =
  | "invalid_request"
  | "unauthorized"
  | "disabled_in_environment"
  | "execute_disabled"
  | "already_running"
  | "payload_too_large"
  | "internal_error"
  | "config_missing";

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

function errorJson(status: number, error: ErrorCode, message: string, extra?: Record<string, unknown>) {
  return json({ ok: false, error, message, ...(extra || {}) }, status);
}

function hasAuthorizationSecret(request: NextRequest): boolean {
  const auth = request.headers.get("authorization") || "";
  const expected = process.env.VIGILA_RETENTION_SECRET || "";
  if (!expected) return false;
  return timingSafeEqualString(auth, `Bearer ${expected}`);
}

function isRetentionExecuteEnabled(): boolean {
  return process.env.VIGILA_RETENTION_EXECUTE_ENABLED === "1";
}

function isPreviewEnvironment(): boolean {
  return process.env.VERCEL_ENV === "preview";
}

async function readJsonBody(request: NextRequest): Promise<{ ok: true; body: unknown } | { ok: false; response: NextResponse }> {
  const raw = await request.text();
  const bytes = new TextEncoder().encode(raw).byteLength;
  if (bytes > VIGILA_RETENTION_MAX_BODY_BYTES) {
    return { ok: false, response: errorJson(413, "payload_too_large", "El body supera el tamaño máximo permitido.") };
  }
  if (!raw.trim()) return { ok: true, body: {} };
  try {
    return { ok: true, body: JSON.parse(raw) as unknown };
  } catch {
    return { ok: false, response: errorJson(400, "invalid_request", "Body JSON inválido.") };
  }
}

export async function POST(request: NextRequest) {
  const startedAt = Date.now();
  const hasSecret = Boolean(process.env.VIGILA_RETENTION_SECRET);
  const authorized = hasAuthorizationSecret(request);

  if (request.nextUrl.searchParams.has("secret")) {
    return errorJson(401, "unauthorized", "No autorizado.");
  }
  if (!hasSecret) {
    return errorJson(503, "config_missing", "Servicio no configurado.");
  }
  if (!authorized) {
    return errorJson(401, "unauthorized", "No autorizado.");
  }
  if (isPreviewEnvironment()) {
    return errorJson(403, "disabled_in_environment", "Operación no permitida en preview.");
  }

  const parsedBody = await readJsonBody(request);
  if (!parsedBody.ok) return parsedBody.response;

  const parsed = parseRetentionRequest(parsedBody.body);
  if (!parsed.ok) {
    return json({ ok: false, error: parsed.error, message: parsed.message }, parsed.status);
  }

  if (parsed.data.mode === "execute" && !isRetentionExecuteEnabled()) {
    return errorJson(403, "execute_disabled", "Ejecución deshabilitada.");
  }

  try {
    const result = await runVigilaRetention({
      mode: parsed.data.mode,
      categories: parsed.data.categories,
      batchSize: parsed.data.batchSize,
      maxBatches: parsed.data.maxBatches,
      protectedCns: parsed.data.protectedCns,
    });

    const durationMs = Date.now() - startedAt;

    if (!result.ok) {
      if (result.error === "already_running") {
        return json({
          ok: false,
          error: "already_running",
          message: "Ya hay una ejecución en curso.",
          results: result.results,
          totals: result.totals,
        }, 409);
      }
      return json({
        ok: false,
        error: "internal_error",
        message: "No se pudo completar la retención.",
        results: result.results,
        totals: result.totals,
      }, 500);
    }

    return json({
      ok: true,
      mode: parsed.data.mode,
      dryRun: parsed.data.mode === "dry_run",
      batchSize: parsed.data.batchSize,
      maxBatches: parsed.data.maxBatches,
      protectedCnCount: parsed.data.protectedCns.length,
      durationMs,
      results: result.results,
      totals: result.totals,
    });
  } catch {
    return json({
      ok: false,
      error: "internal_error",
      message: "No se pudo completar la retención.",
      results: [],
      totals: { eligible: 0, affected: 0, protectedSkipped: 0 },
    }, 500);
  }
}
