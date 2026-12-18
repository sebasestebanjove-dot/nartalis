import { describe, expect, it, vi, beforeEach } from "vitest";

vi.mock("../db", () => {
  const fn = vi.fn();
  return { sql: Object.assign(fn, { query: vi.fn(), unsafe: vi.fn(), transaction: vi.fn() }) };
});

import { sql } from "../db";
import { createScanRun, markScanRunFailed, markScanRunCompleted, applyRealScanForTrackedCns } from "../vigila-scan-db";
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
    q.mockResolvedValueOnce([]); // insert returned nothing
    q.mockResolvedValueOnce([{ id: "run-old" }]); // existing completed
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
      // getCnStates: CN already active with same signature => no global event
      q.mockResolvedValueOnce([{ cn: "111111", problem_active: true, problem_signature: sig, problem_payload: { kind: "problem_active", count: 1, items: [{ t: 1, ini: 1, fin: 2, obs: "obs" }] }, absent_streak: 0, last_seen_active_run_id: "prev", last_seen_active_at: "2026-03-17", last_completed_run_id: "prev", last_completed_at: "2026-03-17" }]);
      // getActiveSubscriptionsByCns: sub is clear => catch-up notify
      q.mockResolvedValueOnce([{ id: "sub1", cn: "111111", nregistro: "1", med_name: "Med", presentation_name: "Pres", lab_name: null, last_known_status: "no_problem_known", last_known_signature: null, baseline_status: "no_problem_known", baseline_signature: null, last_notified_state: null, last_notified_signature: null }]);
      // upsert cn_state
      q.mockResolvedValueOnce([]);
      // update last_known_*
      q.mockResolvedValueOnce([]);
      // supersede old pending
      q.mockResolvedValueOnce([]);
      // insert notification (row or empty on conflict)
      q.mockResolvedValueOnce(notificationInsertRow);
      const res = await applyRealScanForTrackedCns({
        runId,
        slotKey,
        datasetByCn: new Map([["111111", [problem]]]),
        trackedCns: ["111111"],
      });
      const calls = q.mock.calls.map((c) => ({ sql: String(c[0]), values: c.slice(1) }));
      const insertNotif = calls.find((c) => c.sql.includes("INSERT INTO vigila_alert_notifications"));
      const dedupe = insertNotif?.values.find((v) => typeof v === "string" && String(v).startsWith("catchup:"));
      return { res, dedupe: String(dedupe) };
    };

    const first = await runOnce("run-a", "2026-03-17|08:30|Europe/Madrid", [{ id: "n1" }]);
    expect(first.res.notificationsCreated).toBe(1);
    expect(first.dedupe).toBe(`catchup:111111:baseline_catchup:clear:${sig}`);
    expect(first.dedupe).not.toContain("run-a");
    expect(first.dedupe).not.toContain("sub1");

    const second = await runOnce("run-b", "2026-03-17|18:30|Europe/Madrid", []); // ON CONFLICT DO NOTHING
    expect(second.res.notificationsCreated).toBe(0);
    expect(second.dedupe).toBe(first.dedupe);
    expect(second.dedupe).not.toContain("run-b");
  });
});
