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
  recoverExpiredSendingAlertNotifications: vi.fn(),
  claimPendingAlertNotifications: vi.fn(),
  countEligiblePendingAlertNotifications: vi.fn(),
  getAlertNotificationStateForSend: vi.fn(),
  setAlertNotificationUnsubscribeToken: vi.fn(),
  markAlertNotificationSent: vi.fn(),
  markAlertNotificationFailed: vi.fn(),
  suppressAlertNotification: vi.fn(),
}));

vi.mock("../../../../../../lib/vigila-subscription-db", () => ({
  createUnsubscribeTokenForSubscription: vi.fn(),
}));

vi.mock("../../../../../../lib/vigila-mailer", () => ({
  sendVigilaEmail: vi.fn(),
}));

vi.mock("../../../../../../lib/suministro", () => ({
  loadFreshSupplyDataset: vi.fn(),
}));

import { GET, POST } from "../route";
import { getAllActiveTrackedCns, getActiveSubscriptionsByCns, getCnStates, computeDryRunDiff, expireStaleRunningRuns, createScanRun, getLatestCompletedRealRun, applyRealScanForTrackedCns, markScanRunCompleted, recoverExpiredSendingAlertNotifications, claimPendingAlertNotifications, countEligiblePendingAlertNotifications, getAlertNotificationStateForSend, setAlertNotificationUnsubscribeToken, markAlertNotificationSent, markAlertNotificationFailed, suppressAlertNotification } from "../../../../../../lib/vigila-scan-db";
import { loadFreshSupplyDataset } from "../../../../../../lib/suministro";
import { createUnsubscribeTokenForSubscription } from "../../../../../../lib/vigila-subscription-db";
import { sendVigilaEmail } from "../../../../../../lib/vigila-mailer";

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
const mockRecoverSending = vi.mocked(recoverExpiredSendingAlertNotifications);
const mockClaim = vi.mocked(claimPendingAlertNotifications);
const mockCountEligible = vi.mocked(countEligiblePendingAlertNotifications);
const mockGetNotifState = vi.mocked(getAlertNotificationStateForSend);
const mockSetToken = vi.mocked(setAlertNotificationUnsubscribeToken);
const mockMarkSent = vi.mocked(markAlertNotificationSent);
const mockMarkFailed = vi.mocked(markAlertNotificationFailed);
const mockSuppress = vi.mocked(suppressAlertNotification);
const mockCreateUnsubToken = vi.mocked(createUnsubscribeTokenForSubscription);
const mockSend = vi.mocked(sendVigilaEmail);

function req(method: "GET"|"POST", url: string, headers?: Record<string,string>, body?: unknown) {
  return new NextRequest(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
}

describe("/api/vigila/cron/scan", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
    process.env.CRON_SECRET = "cron-secret";
    process.env.VIGILA_CRON_SECRET = "manual-secret";
    process.env.NODE_ENV = "development";
    delete process.env.VERCEL_ENV;
    delete process.env.CI;
    delete process.env.VIGILA_ALERT_TEST_MODE;
    delete process.env.VIGILA_ALERT_SEND_ENABLED;
    delete process.env.VIGILA_ALERT_TEST_TO;
    delete process.env.VIGILA_PUBLIC_BASE_URL;
    delete process.env.RESEND_API_KEY;
    delete process.env.EMAIL_FROM_VIGILA;
    mockExpire.mockResolvedValue(0);
    mockGetTracked.mockResolvedValue(["111111"]);
    mockGetSubs.mockResolvedValue([]);
    mockGetStates.mockResolvedValue(new Map());
    mockDryRun.mockReturnValue({ events: [], notifications: 0 });
    mockLoad.mockResolvedValue({ snapshot: { itemsByCn: new Map([["111111", []]]), activeItems: [], totalFilas: 100, syncedAt: "", syncedAtMs: 0 }, totalFilas: 100, activeRows: 0, pagesFetched: 1 } as never);
    mockRecoverSending.mockResolvedValue(0);
    mockClaim.mockResolvedValue([]);
    mockCountEligible.mockResolvedValue(0);
    mockLatest.mockResolvedValue({ id: "prev", cima_total_filas: 100 });
    mockCreateRun.mockResolvedValue({ kind: "created", run: { id: "run1", slot_key: "2026-03-17|08:30|Europe/Madrid", status: "running", is_real_scan: true, lease_owner: "l", lease_expires_at: null } } as never);
    mockApply.mockResolvedValue({ eventsCreated: 0, notificationsCreated: 0, cnsProcessed: 1, suppressed: 0 });
    mockComplete.mockResolvedValue(undefined);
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

  it("POST drain_only con gate OFF devuelve skipped sin claim/token/correo", async () => {
    const r = await POST(req("POST", "http://localhost/api/vigila/cron/scan", { authorization: "Bearer manual-secret", "content-type":"application/json" }, { mode: "drain_only" }));
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body.reason).toBe("alert_send_disabled");
    expect(body.drain.attempted).toBe(false);
    expect(mockRecoverSending).not.toHaveBeenCalled();
    expect(mockClaim).not.toHaveBeenCalled();
    expect(mockCreateUnsubToken).not.toHaveBeenCalled();
    expect(mockSend).not.toHaveBeenCalled();
  });

  it("POST drain_only fuera de local bloquea antes de drain", async () => {
    process.env.VERCEL_ENV = "preview";
    process.env.VIGILA_ALERT_SEND_ENABLED = "1";
    process.env.VIGILA_ALERT_TEST_MODE = "1";
    process.env.VIGILA_ALERT_TEST_TO = "test-alert@example.com";
    const r = await POST(req("POST", "http://localhost/api/vigila/cron/scan", { authorization: "Bearer manual-secret", "content-type":"application/json" }, { mode: "drain_only" }));
    expect(r.status).toBe(403);
    const body = await r.json();
    expect(body.error).toBe("alert_send_environment_blocked");
    expect(mockRecoverSending).not.toHaveBeenCalled();
    expect(mockClaim).not.toHaveBeenCalled();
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







  it("scan_and_drain gate OFF ejecuta scan válido y omite drain", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-17T07:40:00Z")); // dentro ventana 08:30
    mockLatest.mockResolvedValue({ id: "prev", cima_total_filas: 100 });
    mockCreateRun.mockResolvedValue({ kind: "created", run: { id: "run1", slot_key: "2026-03-17|08:30|Europe/Madrid", status: "running", is_real_scan: true, lease_owner: "l", lease_expires_at: null } } as never);
    mockApply.mockResolvedValue({ eventsCreated: 0, notificationsCreated: 1, cnsProcessed: 1, suppressed: 0 });
    mockComplete.mockResolvedValue(undefined);
    const r = await POST(req("POST", "http://localhost/api/vigila/cron/scan", { authorization: "Bearer manual-secret", "content-type":"application/json" }, { mode: "scan_and_drain", slot: "08:30" }));
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body.mode).toBe("scan_and_drain");
    expect(body.scan.persisted).toBe(true);
    expect(body.drain.reason).toBe("alert_send_disabled");
    expect(body.drain.attempted).toBe(false);
    expect(mockRecoverSending).not.toHaveBeenCalled();
    expect(mockClaim).not.toHaveBeenCalled();
  });

  it("scan_and_drain fuera de ventana responde 400 antes de scan y drain", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-17T10:00:00Z"));
    process.env.VIGILA_ALERT_SEND_ENABLED = "1";
    process.env.VIGILA_ALERT_TEST_MODE = "1";
    process.env.VIGILA_ALERT_TEST_TO = "a@b.com";
    process.env.VIGILA_PUBLIC_BASE_URL = "http://localhost:3011";
    process.env.RESEND_API_KEY = "rk";
    process.env.EMAIL_FROM_VIGILA = "Nartalis <avisos@example.com>";
    const r = await POST(req("POST", "http://localhost/api/vigila/cron/scan", { authorization: "Bearer manual-secret", "content-type":"application/json" }, { mode: "scan_and_drain", slot: "08:30" }));
    expect(r.status).toBe(400);
    const body = await r.json();
    expect(body.error).toBe("outside_slot_window");
    expect(mockLoad).not.toHaveBeenCalled();
    expect(mockRecoverSending).not.toHaveBeenCalled();
    expect(mockClaim).not.toHaveBeenCalled();
  });
  it("drain_only no llama CIMA ni crea run/eventos/notificaciones", async () => {
    process.env.VIGILA_ALERT_SEND_ENABLED = "1";
    process.env.VIGILA_ALERT_TEST_MODE = "1";
    process.env.VIGILA_ALERT_TEST_TO = "a@b.com";
    process.env.VIGILA_PUBLIC_BASE_URL = "http://localhost:3011";
    process.env.RESEND_API_KEY = "rk";
    process.env.EMAIL_FROM_VIGILA = "Nartalis <avisos@example.com>";
    mockClaim.mockResolvedValue([]);
    mockCountEligible.mockResolvedValue(0);
    const r = await POST(req("POST", "http://localhost/api/vigila/cron/scan", { authorization: "Bearer manual-secret", "content-type":"application/json" }, { mode: "drain_only", limit: 10 }));
    expect(r.status).toBe(200);
    expect(mockLoad).not.toHaveBeenCalled();
    expect(mockGetTracked).not.toHaveBeenCalled();
    expect(mockCreateRun).not.toHaveBeenCalled();
    expect(mockApply).not.toHaveBeenCalled();
    expect(mockRecoverSending).toHaveBeenCalledTimes(1);
    expect(mockClaim).toHaveBeenCalledTimes(1);
  });

  it("POST drain_only allowlist vacía => 403 antes de claim", async () => {
    process.env.VIGILA_ALERT_SEND_ENABLED = "1";
    process.env.VIGILA_ALERT_TEST_MODE = "1";
    process.env.VIGILA_ALERT_TEST_TO = "  , ; ";
    process.env.VIGILA_PUBLIC_BASE_URL = "http://localhost:3011";
    process.env.RESEND_API_KEY = "rk";
    process.env.EMAIL_FROM_VIGILA = "Nartalis <avisos@example.com>";
    const r = await POST(req("POST", "http://localhost/api/vigila/cron/scan", { authorization: "Bearer manual-secret", "content-type":"application/json" }, { mode: "drain_only" }));
    expect(r.status).toBe(403);
    const body = await r.json();
    expect(body.error).toBe("alert_test_allowlist_required");
    expect(mockRecoverSending).not.toHaveBeenCalled();
    expect(mockClaim).not.toHaveBeenCalled();
  });

  it("POST drain_only config incompleta => 503 antes de claim", async () => {
    process.env.VIGILA_ALERT_SEND_ENABLED = "1";
    process.env.VIGILA_ALERT_TEST_MODE = "1";
    process.env.VIGILA_ALERT_TEST_TO = "a@b.com";
    process.env.VIGILA_PUBLIC_BASE_URL = "http://localhost:3011";
    delete process.env.RESEND_API_KEY;
    delete process.env.EMAIL_FROM_VIGILA;
    const r = await POST(req("POST", "http://localhost/api/vigila/cron/scan", { authorization: "Bearer manual-secret", "content-type":"application/json" }, { mode: "drain_only" }));
    expect(r.status).toBe(503);
    const body = await r.json();
    expect(body.error).toBe("alert_send_config_missing");
    expect(mockRecoverSending).not.toHaveBeenCalled();
    expect(mockClaim).not.toHaveBeenCalled();
  });

  it("scan_and_drain: scan falla pero drena cola anterior best-effort y devuelve error scan + resumen drain", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-17T07:40:00Z"));
    process.env.VIGILA_ALERT_SEND_ENABLED = "1";
    process.env.VIGILA_ALERT_TEST_MODE = "1";
    process.env.VIGILA_ALERT_TEST_TO = "a@b.com";
    process.env.VIGILA_PUBLIC_BASE_URL = "http://localhost:3011";
    process.env.RESEND_API_KEY = "rk";
    process.env.EMAIL_FROM_VIGILA = "Nartalis <avisos@example.com>";
    mockLoad.mockRejectedValueOnce(new Error("cima_down"));
    mockClaim.mockResolvedValueOnce([]);
    mockCountEligible.mockResolvedValueOnce(0);

    const r = await POST(req("POST", "http://localhost/api/vigila/cron/scan", { authorization: "Bearer manual-secret", "content-type":"application/json" }, { mode: "scan_and_drain", slot: "08:30" }));
    expect(r.status).toBe(503);
    const body = await r.json();
    expect(body.ok).toBe(false);
    expect(body.error).toBe("cima_dataset_invalid");
    expect(body.scan.error).toBe("cima_dataset_invalid");
    expect(body.drain.attempted).toBe(true);
    expect(body.drain.claimed).toBe(0);
    expect(mockCreateRun).not.toHaveBeenCalled();
    expect(mockApply).not.toHaveBeenCalled();
    expect(mockRecoverSending).toHaveBeenCalledTimes(1);
    expect(mockClaim).toHaveBeenCalledTimes(1);
  });

  it("drain_only: fallo al insertar token unsubscribe => no Resend y marca failed temporal", async () => {
    process.env.VIGILA_ALERT_SEND_ENABLED = "1";
    process.env.VIGILA_ALERT_TEST_MODE = "1";
    process.env.VIGILA_ALERT_TEST_TO = "a@b.com";
    process.env.VIGILA_PUBLIC_BASE_URL = "http://localhost:3011";
    process.env.RESEND_API_KEY = "rk";
    process.env.EMAIL_FROM_VIGILA = "Nartalis <avisos@example.com>";
    mockClaim.mockResolvedValueOnce([{
      id:"n1", subscription_id:"s1", run_id:"r1", cn:"712729", dedupe_key:"d", event_type:"problem_appeared", old_signature:null, new_signature:"sig", payload:{eventType:"problem_appeared", current:{status:"problem_active", payload:{kind:"problem_active",count:1,items:[{t:1,ini:null,fin:null,obs:"x"}]}}}, status:"sending", attempt_count:1, max_attempts:3, idempotency_key:"k1", subscription_status:"active", email_normalized:"a@b.com", med_name:"Med", presentation_name:"Pres", lab_name:null, nregistro:"1"
    }] as never);
    mockGetNotifState.mockResolvedValueOnce({ subscription_status:"active", email_normalized:"a@b.com", attempt_count:1, max_attempts:3, run_id:"r1", subscription_id:"s1", event_type:"problem_appeared", new_signature:"sig" } as never);
    mockCreateUnsubToken.mockRejectedValueOnce(new Error("db down"));
    mockCountEligible.mockResolvedValueOnce(0);

    const r = await POST(req("POST", "http://localhost/api/vigila/cron/scan", { authorization: "Bearer manual-secret", "content-type":"application/json" }, { mode: "drain_only" }));
    expect(r.status).toBe(200);
    expect(mockSend).not.toHaveBeenCalled();
    expect(mockSetToken).not.toHaveBeenCalled();
    expect(mockMarkFailed).toHaveBeenCalledTimes(1);
    const failedArg = (mockMarkFailed.mock.calls[0] as unknown[])[0] as { reason: string; terminal: boolean; nextAttemptAtIso: string | null };
    expect(failedArg.reason).toBe("unsubscribe_token_create_failed");
    expect(failedArg.terminal).toBe(false);
    expect(failedArg.nextAttemptAtIso).toContain("T");
  });

  it("drain_only: revalidación post-claim fuera de allowlist => suppressed sin token ni Resend ni last_notified_*", async () => {
    process.env.VIGILA_ALERT_SEND_ENABLED = "1";
    process.env.VIGILA_ALERT_TEST_MODE = "1";
    process.env.VIGILA_ALERT_TEST_TO = "a@b.com";
    process.env.VIGILA_PUBLIC_BASE_URL = "http://localhost:3011";
    process.env.RESEND_API_KEY = "rk";
    process.env.EMAIL_FROM_VIGILA = "Nartalis <avisos@example.com>";
    mockClaim.mockResolvedValueOnce([{
      id:"n2", subscription_id:"s2", run_id:"r1", cn:"712729", dedupe_key:"d2", event_type:"problem_appeared", old_signature:null, new_signature:"sig", payload:{}, status:"sending", attempt_count:1, max_attempts:3, idempotency_key:"k2", subscription_status:"active", email_normalized:"other@b.com", med_name:"Med", presentation_name:"Pres", lab_name:null, nregistro:"1"
    }] as never);
    mockGetNotifState.mockResolvedValueOnce({ subscription_status:"active", email_normalized:"other@b.com", attempt_count:1, max_attempts:3, run_id:"r1", subscription_id:"s2", event_type:"problem_appeared", new_signature:"sig" } as never);
    mockCountEligible.mockResolvedValueOnce(0);

    const r = await POST(req("POST", "http://localhost/api/vigila/cron/scan", { authorization: "Bearer manual-secret", "content-type":"application/json" }, { mode: "drain_only" }));
    expect(r.status).toBe(200);
    expect(mockCreateUnsubToken).not.toHaveBeenCalled();
    expect(mockSend).not.toHaveBeenCalled();
    expect(mockMarkSent).not.toHaveBeenCalled();
    expect(mockSuppress).toHaveBeenCalledTimes(1);
    const suppressArg = (mockSuppress.mock.calls[0] as unknown[])[0] as { reason: string };
    expect(suppressArg.reason).toBe("allowlist_blocked");
  });

  it("drain_only: revalidación post-claim suscripción no activa => suppressed sin token ni Resend ni last_notified_*", async () => {
    process.env.VIGILA_ALERT_SEND_ENABLED = "1";
    process.env.VIGILA_ALERT_TEST_MODE = "1";
    process.env.VIGILA_ALERT_TEST_TO = "a@b.com";
    process.env.VIGILA_PUBLIC_BASE_URL = "http://localhost:3011";
    process.env.RESEND_API_KEY = "rk";
    process.env.EMAIL_FROM_VIGILA = "Nartalis <avisos@example.com>";
    mockClaim.mockResolvedValueOnce([{
      id:"n3", subscription_id:"s3", run_id:"r1", cn:"712729", dedupe_key:"d3", event_type:"problem_appeared", old_signature:null, new_signature:"sig", payload:{}, status:"sending", attempt_count:1, max_attempts:3, idempotency_key:"k3", subscription_status:"active", email_normalized:"a@b.com", med_name:"Med", presentation_name:"Pres", lab_name:null, nregistro:"1"
    }] as never);
    mockGetNotifState.mockResolvedValueOnce({ subscription_status:"unsubscribed", email_normalized:"a@b.com", attempt_count:1, max_attempts:3, run_id:"r1", subscription_id:"s3", event_type:"problem_appeared", new_signature:"sig" } as never);
    mockCountEligible.mockResolvedValueOnce(0);

    const r = await POST(req("POST", "http://localhost/api/vigila/cron/scan", { authorization: "Bearer manual-secret", "content-type":"application/json" }, { mode: "drain_only" }));
    expect(r.status).toBe(200);
    expect(mockCreateUnsubToken).not.toHaveBeenCalled();
    expect(mockSend).not.toHaveBeenCalled();
    expect(mockMarkSent).not.toHaveBeenCalled();
    expect(mockSuppress).toHaveBeenCalledTimes(1);
    const suppressArg = (mockSuppress.mock.calls[0] as unknown[])[0] as { reason: string };
    expect(suppressArg.reason).toBe("subscription_not_active");
  });
