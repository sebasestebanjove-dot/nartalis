import { describe, expect, it, vi, beforeEach } from "vitest";

vi.mock("../db", () => {
  const fn = vi.fn();
  return { sql: Object.assign(fn, { query: vi.fn(), unsafe: vi.fn(), transaction: vi.fn() }) };
});

import { sql } from "../db";
import { createScanRun, markScanRunFailed, markScanRunCompleted, applyRealScanForTrackedCns, claimPendingAlertNotifications, recoverExpiredSendingAlertNotifications, markAlertNotificationSent } from "../vigila-scan-db";
import { buildProblemState } from "../vigila-scan";

const q = sql as unknown as ReturnType<typeof vi.fn>;

describe("vigila-scan-db", () => {
  beforeEach(() => { q.mockReset(); });

  it("createScanRun inserta running con guardas de completed/running", async () => {
    q.mockResolvedValueOnce([{ id: "run1", slot_key: "2026-03-17|08:30|Europe/Madrid", status: "running", is_real_scan: true, lease_owner: "l", lease_expires_at: "x" }]);
    const res = await createScanRun({ slotKey: "2026-03-17|08:30|Europe/Madrid", slotLocalDate: "2026-03-17", slotLocalTime: "08:30", triggerType: "manual_post", mode: "scan_no_send", leaseOwner: "l", isRealScan: true });
    expect(res.kind).toBe("created");
    const sqlText = String((q.mock.calls[0] as unknown[] | undefined)?.[0]);
    expect(sqlText).toContain("existing_completed");
    expect(sqlText).toContain("existing_running");
  });

  it("createScanRun detecta duplicate_completed", async () => {
    q.mockResolvedValueOnce([]);
    q.mockResolvedValueOnce([{ id: "run-old" }]);
    const res = await createScanRun({ slotKey: "s", slotLocalDate: "2026-03-17", slotLocalTime: "08:30", triggerType: "manual_post", mode: "scan_no_send", leaseOwner: "l", isRealScan: true });
    expect(res).toEqual({ kind: "duplicate_completed" });
  });

  it("markScanRunFailed/completed actualizan estado", async () => {
    q.mockResolvedValueOnce([]);
    await markScanRunFailed("r1", { code: "x", detail: "d" });
    const failSql = String((q.mock.calls[0] as unknown[] | undefined)?.[0]);
    expect(failSql).toContain("status = 'failed'");
    q.mockResolvedValueOnce([]);
    await markScanRunCompleted({ runId: "r1", isRealScan: true, cimaTotalFilas: 1, cimaActiveRows: 1, cimaPages: 1, datasetHash: "h", summary: { ok: true } });
    const okSql = String((q.mock.calls[1] as unknown[] | undefined)?.[0]);
    expect(okSql).toContain("status = 'completed'");
  });

  it("catch-up dedupe_key es estable entre runs (sin run_id) y no duplica notificacion", async () => {
    const problem = { cn: "111111", nombre: "X", tipoProblemaSuministro: 1, fini: 1, ffin: 2, finiFmt: "a", ffinFmt: "b", observ: "Obs" } as never;
    const sig = buildProblemState([problem] as never).signature;

    const runOnce = async (runId: string, slotKey: string, notificationInsertRow: unknown[]) => {
      q.mockReset();
      q.mockImplementation(async () => []);
      q.mockResolvedValueOnce([{ cn: "111111", problem_active: true, problem_signature: sig, problem_payload: { kind: "problem_active", count: 1, items: [{ t: 1, ini: 1, fin: 2, obs: "obs" }] }, absent_streak: 0, last_seen_active_run_id: "prev", last_seen_active_at: "2026-03-17", last_completed_run_id: "prev", last_completed_at: "2026-03-17" }]);
      q.mockResolvedValueOnce([{ id: "sub1", cn: "111111", nregistro: "1", med_name: "Med", presentation_name: "Pres", lab_name: null, last_known_status: "no_problem_known", last_known_signature: null, baseline_status: "no_problem_known", baseline_signature: null, last_notified_state: null, last_notified_signature: null }]);
      q.mockResolvedValueOnce([]);
      q.mockResolvedValueOnce([]);
      q.mockResolvedValueOnce([]);
      q.mockResolvedValueOnce(notificationInsertRow);
      const res = await applyRealScanForTrackedCns({ runId, slotKey, datasetByCn: new Map([["111111", [problem]]]), trackedCns: ["111111"] });
      const calls = q.mock.calls.map((c) => ({ sql: String(c[0]), values: c.slice(1) }));
      const insertNotif = calls.find((c) => c.sql.includes("INSERT INTO vigila_alert_notifications"));
      const dedupe = insertNotif?.values.find((v) => typeof v === "string" && String(v).startsWith("catchup:"));
      return { res, dedupe: String(dedupe) };
    };

    const first = await runOnce("run-a", "2026-03-17|08:30|Europe/Madrid", [{ id: "n1" }]);
    expect(first.res.notificationsCreated).toBe(1);
    expect(first.dedupe).toBe(`catchup:111111:baseline_catchup:clear:${sig}`);
    const second = await runOnce("run-b", "2026-03-17|18:30|Europe/Madrid", []);
    expect(second.res.notificationsCreated).toBe(0);
    expect(second.dedupe).toBe(first.dedupe);
  });
});

describe("vigila-scan-db 4B", () => {
  beforeEach(() => { q.mockReset(); });

  it("claim filtra por allowlist en SQL y usa FOR UPDATE SKIP LOCKED + limit", async () => {
    q.mockResolvedValueOnce([{ id: "n1", subscription_id: "s1", run_id: "r1", cn: "111111", dedupe_key: "d", event_type: "problem_appeared", old_signature: null, new_signature: "s", payload: {}, status: "sending", attempt_count: 1, max_attempts: 3, idempotency_key: "k", subscription_status: "active", email_normalized: "a@b.com", med_name: "M", presentation_name: "P", lab_name: null, nregistro: "1" }]);
    const rows = await claimPendingAlertNotifications({ limit: 10, allowlistEmails: ["a@b.com"], leaseMinutes: 5, nowMs: Date.parse("2026-03-17T10:00:00Z") });
    expect(rows).toHaveLength(1);
    const sqlText = String((q.mock.calls[0] as unknown[] | undefined)?.[0]);
    expect(sqlText).toContain("FOR UPDATE SKIP LOCKED");
    expect(sqlText).toContain("lower(sub.email_normalized)");
    expect(sqlText).toContain("LIMIT");
  });

  it("recoverExpiredSendingAlertNotifications marca lease expirado", async () => {
    q.mockResolvedValueOnce([{ id: "n1" }]);
    const n = await recoverExpiredSendingAlertNotifications(Date.parse("2026-03-17T10:00:00Z"));
    expect(n).toBe(1);
    const sqlText = String((q.mock.calls[0] as unknown[] | undefined)?.[0]);
    expect(sqlText).toContain("lease_expires_at < now()");
    expect(sqlText).toContain("lease_expired");
  });

  it("markAlertNotificationSent solo actualiza sent y last_notified_*", async () => {
    q.mockResolvedValueOnce([]);
    q.mockResolvedValueOnce([]);
    await markAlertNotificationSent({ notificationId: "n1", subscriptionId: "s1", runId: "r1", eventType: "problem_appeared", newSignature: "sig" });
    const s1 = String((q.mock.calls[0] as unknown[] | undefined)?.[0]);
    const s2 = String((q.mock.calls[1] as unknown[] | undefined)?.[0]);
    expect(s1).toContain("status = 'sent'");
    expect(s2).toContain("last_notified_state");
    expect(s2).toContain("last_notified_run_id");
  });
});
