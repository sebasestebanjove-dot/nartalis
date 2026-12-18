import { describe, expect, it, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("../../../../../../lib/vigila-scan-db", () => ({
  createScanRun: vi.fn(),
  markScanRunFailed: vi.fn(),
  markScanRunCompleted: vi.fn(),
  expireStaleRunningRuns: vi.fn(),
  getActiveSubscriptionsByCns: vi.fn(),
  getAllActiveTrackedCns: vi.fn(),
  getCnStates: vi.fn(),
  getLatestCompletedRealRun: vi.fn(),
  applyRealScanForTrackedCns: vi.fn(),
  computeDryRunDiff: vi.fn(),
  buildDatasetHash: vi.fn(() => "hash"),
}));

vi.mock("../../../../../../lib/suministro", () => ({
  loadFreshSupplyDataset: vi.fn(),
}));

import { GET, POST } from "../route";
import { getAllActiveTrackedCns, getActiveSubscriptionsByCns, getCnStates, computeDryRunDiff, expireStaleRunningRuns, createScanRun, getLatestCompletedRealRun, applyRealScanForTrackedCns, markScanRunCompleted } from "../../../../../../lib/vigila-scan-db";
import { loadFreshSupplyDataset } from "../../../../../../lib/suministro";

const mockGetTracked = vi.mocked(getAllActiveTrackedCns);
const mockGetSubs = vi.mocked(getActiveSubscriptionsByCns);
const mockGetStates = vi.mocked(getCnStates);
const mockDryRun = vi.mocked(computeDryRunDiff);
const mockExpire = vi.mocked(expireStaleRunningRuns);
const mockCreateRun = vi.mocked(createScanRun);
const mockLatest = vi.mocked(getLatestCompletedRealRun);
const mockApply = vi.mocked(applyRealScanForTrackedCns);
const mockComplete = vi.mocked(markScanRunCompleted);
const mockLoad = vi.mocked(loadFreshSupplyDataset);

function req(method: "GET"|"POST", url: string, headers?: Record<string,string>, body?: unknown) {
  return new NextRequest(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
}

describe("/api/vigila/cron/scan", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
    process.env.CRON_SECRET = "cron-secret";
    process.env.VIGILA_CRON_SECRET = "manual-secret";
    delete process.env.VIGILA_ALERT_TEST_MODE;
    mockExpire.mockResolvedValue(0);
    mockGetTracked.mockResolvedValue(["111111"]);
    mockGetSubs.mockResolvedValue([]);
    mockGetStates.mockResolvedValue(new Map());
    mockDryRun.mockReturnValue({ events: [], notifications: 0 });
    mockLoad.mockResolvedValue({ snapshot: { itemsByCn: new Map([["111111", []]]), activeItems: [], totalFilas: 100, syncedAt: "", syncedAtMs: 0 }, totalFilas: 100, activeRows: 0, pagesFetched: 1 } as never);
  });

  it("GET rechaza sin bearer", async () => {
    const r = await GET(req("GET", "http://localhost/api/vigila/cron/scan"));
    expect(r.status).toBe(401);
  });

  it("GET rechaza query secret", async () => {
    const r = await GET(req("GET", "http://localhost/api/vigila/cron/scan?secret=cron-secret", { authorization: "Bearer cron-secret" }));
    expect(r.status).toBe(401);
  });

  it("GET acepta bearer correcto y responde (skip por ventana o scan_no_send)", async () => {
    const r = await GET(req("GET", "http://localhost/api/vigila/cron/scan", { authorization: "Bearer cron-secret" }));
    expect([200,202,409,500,503]).toContain(r.status);
    const body = await r.json();
    expect(body).toBeTruthy();
  });

  it("POST rechaza sin VIGILA_CRON_SECRET valido", async () => {
    const r = await POST(req("POST", "http://localhost/api/vigila/cron/scan", { authorization: "Bearer cron-secret", "content-type":"application/json" }, { mode: "simulate" }));
    expect(r.status).toBe(401);
  });

  it("POST simulate con secreto manual devuelve dry-run sin persistir", async () => {
    const r = await POST(req("POST", "http://localhost/api/vigila/cron/scan", { authorization: "Bearer manual-secret", "content-type":"application/json" }, { mode: "simulate" }));
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body.mode).toBe("simulate");
    expect(body.persisted).toBe(false);
    expect(body.dryRun).toBe(true);
    expect(mockExpire).not.toHaveBeenCalled();
    expect(mockCreateRun).not.toHaveBeenCalled();
    expect(mockApply).not.toHaveBeenCalled();
    expect(mockLoad).toHaveBeenCalledTimes(1);
  });

  it("POST drain_only en 4A responde not implemented sin BD/Resend", async () => {
    const r = await POST(req("POST", "http://localhost/api/vigila/cron/scan", { authorization: "Bearer manual-secret", "content-type":"application/json" }, { mode: "drain_only" }));
    expect(r.status).toBe(501);
    expect(mockExpire).not.toHaveBeenCalled();
    expect(mockGetTracked).not.toHaveBeenCalled();
    expect(mockLoad).not.toHaveBeenCalled();
    expect(mockCreateRun).not.toHaveBeenCalled();
  });

  it("POST scan_and_drain en 4A responde not implemented antes de CIMA/BD", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-17T07:40:00Z")); // 08:40 Europe/Madrid (dentro ventana)
    const r = await POST(req("POST", "http://localhost/api/vigila/cron/scan", { authorization: "Bearer manual-secret", "content-type":"application/json" }, { mode: "scan_and_drain", slot: "08:30" }));
    expect(r.status).toBe(501);
    expect(mockExpire).not.toHaveBeenCalled();
    expect(mockGetTracked).not.toHaveBeenCalled();
    expect(mockLoad).not.toHaveBeenCalled();
    expect(mockCreateRun).not.toHaveBeenCalled();
  });

  it("POST scan_no_send dentro de ventana crea run y no envia", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-17T07:40:00Z")); // 08:40 Europe/Madrid
    mockLatest.mockResolvedValue({ id: "prev", cima_total_filas: 100 });
    mockCreateRun.mockResolvedValue({ kind: "created", run: { id: "run1", slot_key: "2026-03-17|08:30|Europe/Madrid", status: "running", is_real_scan: true, lease_owner: "l", lease_expires_at: null } } as never);
    mockApply.mockResolvedValue({ eventsCreated: 0, notificationsCreated: 1, cnsProcessed: 1, suppressed: 0 });
    mockComplete.mockResolvedValue(undefined);
    const r = await POST(req("POST", "http://localhost/api/vigila/cron/scan", { authorization: "Bearer manual-secret", "content-type":"application/json" }, { mode: "scan_no_send", slot: "08:30" }));
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body.persisted).toBe(true);
    expect(body.drain.reason).toBe("mode_without_drain");
    expect(body.result.notificationsCreated).toBe(1);
    expect(mockExpire).toHaveBeenCalledTimes(1);
  });

  it("POST scan_no_send con slot explicito fuera de ventana responde 400 sin CIMA/BD", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-17T10:00:00Z")); // 11:00 Europe/Madrid
    const r = await POST(req("POST", "http://localhost/api/vigila/cron/scan", { authorization: "Bearer manual-secret", "content-type":"application/json" }, { mode: "scan_no_send", slot: "08:30" }));
    expect(r.status).toBe(400);
    const body = await r.json();
    expect(body.error).toBe("outside_slot_window");
    expect(mockExpire).not.toHaveBeenCalled();
    expect(mockLoad).not.toHaveBeenCalled();
    expect(mockCreateRun).not.toHaveBeenCalled();
    expect(mockApply).not.toHaveBeenCalled();
  });

  it("POST fixture problem_appeared devuelve dry-run sin persistir ni expirar runs", async () => {
    process.env.VIGILA_ALERT_TEST_MODE = "1";
    mockGetTracked.mockResolvedValue(["712729"]);
    mockGetStates.mockResolvedValue(new Map());
    mockGetSubs.mockResolvedValue([{ id: "sub1", cn: "712729", nregistro: "51347", med_name: "Med", presentation_name: "Pres", lab_name: "Lab", last_known_status: "no_problem_known", last_known_signature: null, baseline_status: "no_problem_known", baseline_signature: null, last_notified_state: null, last_notified_signature: null }] as never);
    mockDryRun.mockReturnValue({ events: [{ cn: "712729", eventType: "problem_appeared" }], notifications: 1 });
    const r = await POST(req("POST", "http://localhost/api/vigila/cron/scan", { authorization: "Bearer manual-secret", "content-type":"application/json" }, { mode: "fixture", fixtureByCn: { "712729": [{ tipoProblemaSuministro: 1, fini: null, ffin: null, observ: "PRUEBA FIXTURE 4A - SIN PERSISTIR" }] } }));
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body.mode).toBe("fixture");
    expect(body.persisted).toBe(false);
    expect(body.diff.events).toEqual([{ cn: "712729", eventType: "problem_appeared" }]);
    expect(body.diff.notifications).toBe(1);
    expect(mockExpire).not.toHaveBeenCalled();
    expect(mockCreateRun).not.toHaveBeenCalled();
    expect(mockApply).not.toHaveBeenCalled();
  });
});







