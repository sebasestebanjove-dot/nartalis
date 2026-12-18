import { NextRequest, NextResponse } from "next/server";
import { loadFreshSupplyDataset } from "../../../../../lib/suministro";
import {
  applyRealScanForTrackedCns,
  buildDatasetHash,
  computeDryRunDiff,
  createScanRun,
  expireStaleRunningRuns,
  getActiveSubscriptionsByCns,
  getAllActiveTrackedCns,
  getCnStates,
  getLatestCompletedRealRun,
  markScanRunCompleted,
  markScanRunFailed,
} from "../../../../../lib/vigila-scan-db";
import {
  buildProblemState,
  getCurrentMadridSlotKey,
  isRealScanMode,
  type VigilaScanMode,
} from "../../../../../lib/vigila-scan";
import { isVigilaRealProduction, timingSafeEqualString } from "../../../../../lib/vigila-subscription";

const NO_STORE = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
function json(body: unknown, status = 200) { return NextResponse.json(body, { status, headers: NO_STORE }); }

function getBearerToken(request: NextRequest): string | null {
  const h = request.headers.get("authorization") || "";
  const m = h.match(/^Bearer\s+(.+)$/i);
  return m?.[1] ?? null;
}

function hasQuerySecret(request: NextRequest): boolean {
  return request.nextUrl.searchParams.has("secret");
}

function safeEqualSecret(provided: string | null, expected: string | undefined): boolean {
  const exp = (expected || "").trim();
  if (!provided || !exp) return false;
  return timingSafeEqualString(provided, exp);
}

function parseMode(value: unknown): VigilaScanMode | null {
  return value === "simulate" || value === "scan_no_send" || value === "scan_and_drain" || value === "drain_only" || value === "fixture" ? value : null;
}

async function runScanCore(input: {
  request: NextRequest;
  mode: VigilaScanMode;
  triggerType: "vercel_cron" | "manual_post" | "manual_get";
  slot: { slotKey: string; slotLocalDate: string; slotLocalTime: "08:30" | "18:30" } | null;
  acceptTotalDrop: boolean;
  reason?: string;
  fixtureProblemsByCn?: Map<string, Array<{ tipoProblemaSuministro?: number; fini: number | null; ffin: number | null; observ: string }>>;
  now?: Date;
}) {
  const { mode, triggerType } = input;
  const realScan = isRealScanMode(mode);

  if (mode === "drain_only") {
    // 4A: drain/send not implemented.
    return json({ ok: false, error: "not_implemented", message: "drain_only no implementado en 4A (sin envio de correo)." }, 501);
  }

  if (mode === "scan_and_drain") {
    // 4A: no scan/drain/send.
    return json({ ok: false, error: "not_implemented", message: "scan_and_drain no implementado en 4A (sin envio de correo)." }, 501);
  }

  if (mode === "fixture") {
    if (isVigilaRealProduction()) return json({ ok: false, error: "forbidden", message: "fixture no permitido en produccion real." }, 403);
    if ((process.env.VIGILA_ALERT_TEST_MODE || "").trim() !== "1") {
      return json({ ok: false, error: "forbidden", message: "fixture requiere VIGILA_ALERT_TEST_MODE=1." }, 403);
    }
  }

  const trackedCns = await getAllActiveTrackedCns();
  if (trackedCns.length === 0) {
    return json({ ok: true, skipped: true, reason: "no_active_tracked_cns", mode, triggerType }, 200);
  }

  let datasetByCn: Map<string, Array<{ tipoProblemaSuministro?: number; fini: number | null; ffin: number | null; observ: string; cn?: string; nombre?: string; finiFmt?: string; ffinFmt?: string }>>;
  let totalFilas: number | null = null;
  let activeRows: number | null = null;
  let pagesFetched: number | null = null;
  let datasetHash: string | null = null;
  try {
    if (mode === "fixture") {
      datasetByCn = input.fixtureProblemsByCn ?? new Map();
      activeRows = Array.from(datasetByCn.values()).reduce((a, arr) => a + arr.length, 0);
    } else {
      const ds = await loadFreshSupplyDataset();
      datasetByCn = ds.snapshot.itemsByCn;
      totalFilas = ds.totalFilas;
      activeRows = ds.activeRows;
      pagesFetched = ds.pagesFetched;
    }
    const sigs = Array.from(trackedCns).map((cn) => {
      const st = buildProblemState((datasetByCn.get(cn) || []) as never);
      return { cn, signature: st.signature };
    });
    datasetHash = buildDatasetHash(sigs);
  } catch (e) {
    const scanErr = { ok: false, error: "cima_dataset_invalid", message: e instanceof Error ? e.message : "dataset_error" };
    return json(scanErr, 503);
  }

  if (mode === "simulate" || mode === "fixture") {
    const prevStates = await getCnStates(trackedCns);
    const subs = await getActiveSubscriptionsByCns(trackedCns);
    const diff = computeDryRunDiff({ trackedCns, datasetByCn: datasetByCn as never, prevStates, subs });
    return json({
      ok: true, mode, dryRun: true, persisted: false, triggerType,
      trackedCns: trackedCns.length, totalFilas, activeRows, pagesFetched, datasetHash, diff,
    }, 200);
  }

  if (!input.slot) return json({ ok: false, error: "slot_required" }, 400);
  const slot = input.slot;

  await expireStaleRunningRuns().catch(() => 0);

  if (totalFilas != null) {
    const prev = await getLatestCompletedRealRun().catch(() => null);
    const previousComparableTotal = prev?.cima_total_filas ?? null;
    const suspicious = !input.acceptTotalDrop && (totalFilas < 100 || (previousComparableTotal != null && previousComparableTotal > 0 && totalFilas < previousComparableTotal * 0.5));
    if (suspicious) {
      const leaseOwner = crypto.randomUUID();
      const created = await createScanRun({ slotKey: slot.slotKey, slotLocalDate: slot.slotLocalDate, slotLocalTime: slot.slotLocalTime, triggerType, mode, leaseOwner, isRealScan: false });
      if (created.kind === "created") {
        await markScanRunFailed(created.run.id, { code: "suspicious_total_drop", detail: `totalFilas=${totalFilas} prev=${previousComparableTotal ?? "none"}`, summary: { totalFilas, previousComparableTotal, acceptTotalDrop: input.acceptTotalDrop, reason: input.reason ?? null } });
      }
      return json({ ok: false, error: "suspicious_total_drop", slot, totalFilas, previousComparableTotal, accepted: false }, 409);
    }
  }

  const leaseOwner = crypto.randomUUID();
  const created = await createScanRun({
    slotKey: slot.slotKey, slotLocalDate: slot.slotLocalDate, slotLocalTime: slot.slotLocalTime,
    triggerType, mode, leaseOwner, isRealScan: realScan,
  });
  if (created.kind !== "created") {
    if (created.kind === "duplicate_completed") return json({ ok: true, skipped: true, reason: "slot_already_completed", slot }, 200);
    return json({ ok: true, skipped: true, reason: "slot_running", slot }, 202);
  }

  const runId = created.run.id;
  try {
    const applied = await applyRealScanForTrackedCns({ runId, slotKey: slot.slotKey, datasetByCn: datasetByCn as never, trackedCns });
    await markScanRunCompleted({
      runId, isRealScan: realScan, cimaTotalFilas: totalFilas, cimaActiveRows: activeRows, cimaPages: pagesFetched, datasetHash,
      summary: { mode, triggerType, trackedCns: trackedCns.length, totalFilas, activeRows, pagesFetched, acceptTotalDrop: input.acceptTotalDrop || false, reason: input.reason ?? null, ...applied, send: { attempted: false, reason: "not_implemented_4a" } },
    });
    const drain = { ok: true, skipped: true, reason: "mode_without_drain" };
    return json({ ok: true, mode, triggerType, slot, persisted: true, runId, trackedCns: trackedCns.length, totalFilas, activeRows, pagesFetched, datasetHash, result: applied, drain }, 200);
  } catch (e) {
    await markScanRunFailed(runId, { code: "scan_failed", detail: e instanceof Error ? e.message : "scan_failed" }).catch(() => undefined);
    return json({ ok: false, error: "scan_failed", runId, slot, drain: { ok: false, skipped: true, reason: "not_implemented_4a" } }, 500);
  }
}

export async function GET(request: NextRequest) {
  if (hasQuerySecret(request)) return json({ ok: false, error: "unauthorized" }, 401);
  if (!safeEqualSecret(getBearerToken(request), process.env.CRON_SECRET)) {
    return json({ ok: false, error: "unauthorized" }, 401);
  }
  const now = new Date();
  const slot = getCurrentMadridSlotKey(now);
  if (!slot) return json({ ok: true, skipped: true, reason: "outside_slot_window" }, 200);
  return runScanCore({ request, mode: "scan_no_send", triggerType: "vercel_cron", slot, acceptTotalDrop: false, now });
}

export async function POST(request: NextRequest) {
  if (hasQuerySecret(request)) return json({ ok: false, error: "unauthorized" }, 401);
  if (!safeEqualSecret(getBearerToken(request), process.env.VIGILA_CRON_SECRET)) {
    return json({ ok: false, error: "unauthorized" }, 401);
  }

  let body: unknown = null;
  try { body = await request.json(); } catch { body = {}; }
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const mode = parseMode(b.mode) ?? "simulate";
  const acceptTotalDrop = b.acceptTotalDrop === true;
  const reason = typeof b.reason === "string" ? b.reason.slice(0, 200) : undefined;
  if (acceptTotalDrop && !reason) return json({ ok: false, error: "reason_required_for_override" }, 400);

  if (mode === "drain_only") {
    return json({ ok: false, error: "not_implemented", message: "drain_only no implementado en 4A (sin envio de correo)." }, 501);
  }
  if (mode === "scan_and_drain") {
    return json({ ok: false, error: "not_implemented", message: "scan_and_drain no implementado en 4A (sin envio de correo)." }, 501);
  }

  const now = new Date();
  let slot: { slotKey: string; slotLocalDate: string; slotLocalTime: "08:30" | "18:30" } | null = null;
  if (isRealScanMode(mode)) {
    const slotReq = b.slot;
    if (slotReq === "08:30" || slotReq === "18:30") {
      const currentSlot = getCurrentMadridSlotKey(now);
      if (!currentSlot || currentSlot.slotLocalTime !== slotReq) {
        return json({ ok: false, error: "outside_slot_window", message: "Fuera de ventana para el slot indicado." }, 400);
      }
      slot = currentSlot;
    } else if (slotReq === "now" || slotReq == null) {
      const currentSlot = getCurrentMadridSlotKey(now);
      if (!currentSlot) return json({ ok: false, error: "outside_slot_window", message: "Fuera de ventana. Indica slot 08:30 o 18:30." }, 400);
      slot = currentSlot;
    } else {
      return json({ ok: false, error: "invalid_slot" }, 400);
    }
  }

  let fixtureProblemsByCn: Map<string, Array<{ tipoProblemaSuministro?: number; fini: number | null; ffin: number | null; observ: string }>> | undefined;
  if (mode === "fixture") {
    const raw = b.fixtureByCn;
    fixtureProblemsByCn = new Map();
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
      for (const [cn, arr] of Object.entries(raw as Record<string, unknown>)) {
        if (Array.isArray(arr)) fixtureProblemsByCn.set(cn, arr as never);
      }
    }
  }

  return runScanCore({ request, mode, triggerType: "manual_post", slot, acceptTotalDrop, reason, fixtureProblemsByCn, now });
}





