import { describe, expect, it } from "vitest";
import {
  buildProblemState,
  canonicalizeSupplyProblems,
  compareSubscriptionAgainstCurrent,
  computeGlobalCnTransition,
  getCurrentMadridSlotKey,
  isSuspiciousTotalDrop,
  classifyAlertSendFailure,
  computeNextAlertAttempt,
  normalizeDrainLimit,
} from "../vigila-scan";

describe("vigila-scan", () => {
  it("canonicaliza problemas: orden, normaliza observ, colapsa duplicados, ignora nombre", () => {
    const a = canonicalizeSupplyProblems([
      { tipoProblemaSuministro: 5, fini: 100, ffin: 200, observ: "  Obs  A  " },
      { tipoProblemaSuministro: 5, fini: 100, ffin: 200, observ: "obs a" },
      { tipoProblemaSuministro: 1, fini: null, ffin: null, observ: "B" },
    ] as never);
    expect(a).toHaveLength(2);
    expect(a[0]).toEqual({ t: 1, ini: null, fin: null, obs: "b" });
    expect(a[1]).toEqual({ t: 5, ini: 100, fin: 200, obs: "obs a" });
  });

  it("buildProblemState distingue clear/problem y firma estable", () => {
    const clear = buildProblemState([]);
    expect(clear.status).toBe("no_problem_known");
    expect(clear.signature).toBeNull();
    const p1 = buildProblemState([{ tipoProblemaSuministro: 2, fini: 1, ffin: 2, observ: "X" }]);
    const p2 = buildProblemState([{ tipoProblemaSuministro: 2, fini: 1, ffin: 2, observ: "x" }]);
    expect(p1.status).toBe("problem_active");
    expect(p1.signature).toBe(p2.signature);
  });

  it("slot Madrid ventana cerrada y rechaza fuera", () => {
    const inside = getCurrentMadridSlotKey(new Date("2026-03-17T07:40:00Z"));
    expect(inside?.slotLocalTime).toBe("08:30");
    expect(inside?.slotKey).toBe("2026-03-17|08:30|Europe/Madrid");
    const summer = getCurrentMadridSlotKey(new Date("2026-07-01T06:40:00Z"));
    expect(summer?.slotLocalTime).toBe("08:30");
    const outside = getCurrentMadridSlotKey(new Date("2026-03-17T08:20:00Z"));
    expect(outside).toBeNull();
  });

  it("transicion global: absent 1 no resuelve, absent 2 resuelve, reaparece igual/distinto", () => {
    const active = { status: "problem_active" as const, signature: "s1", payload: { kind: "problem_active" as const, count: 1, items: [{ t: 1, ini: 1, fin: 2, obs: "a" }] } };
    const clear = { status: "no_problem_known" as const, signature: null, payload: { kind: "no_problem_known" as const, count: 0 as const, items: [] as [] } };
    const changed = { status: "problem_active" as const, signature: "s2", payload: { kind: "problem_active" as const, count: 1, items: [{ t: 2, ini: 1, fin: 2, obs: "b" }] } };

    const t1 = computeGlobalCnTransition({ previous: { problem_active: true, problem_signature: "s1", absent_streak: 0 }, current: clear });
    expect(t1.eventType).toBeNull();
    expect(t1.next.absent_streak).toBe(1);
    expect(t1.next.problem_active).toBe(true);

    const t2 = computeGlobalCnTransition({ previous: { problem_active: true, problem_signature: "s1", absent_streak: 1 }, current: clear });
    expect(t2.eventType).toBe("problem_resolved");
    expect(t2.next.problem_active).toBe(false);

    const reappearSame = computeGlobalCnTransition({ previous: { problem_active: true, problem_signature: "s1", absent_streak: 1 }, current: active });
    expect(reappearSame.eventType).toBeNull();
    expect(reappearSame.next.absent_streak).toBe(0);

    const reappearDiff = computeGlobalCnTransition({ previous: { problem_active: true, problem_signature: "s1", absent_streak: 1 }, current: changed });
    expect(reappearDiff.eventType).toBe("problem_changed");
    expect(reappearDiff.next.problem_signature).toBe("s2");
  });

  it("comparacion por suscripcion: baseline clear catchup, misma firma no dup, firma cambiada changed, resolved solo global resolved", () => {
    const catchup = compareSubscriptionAgainstCurrent({
      sub: { lastKnownStatus: "no_problem_known", lastKnownSignature: null, baselineStatus: "no_problem_known", baselineSignature: null },
      current: { status: "problem_active", signature: "s1" },
      globalEventType: null,
      isFirstKnownObservation: false,
    });
    expect(catchup.kind).toBe("notify");
    if (catchup.kind === "notify") expect(catchup.eventType).toBe("baseline_catchup");

    const noDup = compareSubscriptionAgainstCurrent({
      sub: { lastKnownStatus: "problem_active", lastKnownSignature: "s1", baselineStatus: "problem_active", baselineSignature: "s1" },
      current: { status: "problem_active", signature: "s1" },
      globalEventType: null,
      isFirstKnownObservation: false,
    });
    expect(noDup.kind).toBe("no_change");

    const changed = compareSubscriptionAgainstCurrent({
      sub: { lastKnownStatus: "problem_active", lastKnownSignature: "s1", baselineStatus: "problem_active", baselineSignature: "s1" },
      current: { status: "problem_active", signature: "s2" },
      globalEventType: "problem_changed",
      isFirstKnownObservation: false,
    });
    expect(changed.kind).toBe("notify");
    if (changed.kind === "notify") expect(changed.eventType).toBe("problem_changed");

    const noResolveOnAbsent1 = compareSubscriptionAgainstCurrent({
      sub: { lastKnownStatus: "problem_active", lastKnownSignature: "s1", baselineStatus: "problem_active", baselineSignature: "s1" },
      current: { status: "no_problem_known", signature: null },
      globalEventType: null,
      isFirstKnownObservation: false,
    });
    expect(noResolveOnAbsent1.kind).toBe("no_change");

    const resolved = compareSubscriptionAgainstCurrent({
      sub: { lastKnownStatus: "problem_active", lastKnownSignature: "s1", baselineStatus: "problem_active", baselineSignature: "s1" },
      current: { status: "no_problem_known", signature: null },
      globalEventType: "problem_resolved",
      isFirstKnownObservation: false,
    });
    expect(resolved.kind).toBe("notify");
    if (resolved.kind === "notify") expect(resolved.eventType).toBe("problem_resolved");
  });

  it("sub antigua sin baseline ni known no genera falsa alerta en primera observacion", () => {
    const r = compareSubscriptionAgainstCurrent({
      sub: { lastKnownStatus: null, lastKnownSignature: null, baselineStatus: null, baselineSignature: null },
      current: { status: "problem_active", signature: "s1" },
      globalEventType: "problem_appeared",
      isFirstKnownObservation: true,
    });
    expect(r.kind).toBe("no_change");
  });

  it("caida sospechosa de totalFilas", () => {
    expect(isSuspiciousTotalDrop({ totalFilas: 99, previousComparableTotal: 1000, acceptTotalDrop: false })).toBe(true);
    expect(isSuspiciousTotalDrop({ totalFilas: 400, previousComparableTotal: 1000, acceptTotalDrop: false })).toBe(true);
    expect(isSuspiciousTotalDrop({ totalFilas: 600, previousComparableTotal: 1000, acceptTotalDrop: false })).toBe(false);
    expect(isSuspiciousTotalDrop({ totalFilas: 50, previousComparableTotal: 1000, acceptTotalDrop: true })).toBe(false);
    expect(isSuspiciousTotalDrop({ totalFilas: 150, previousComparableTotal: null, acceptTotalDrop: false })).toBe(false);
  });

  it("slot Madrid dentro/fuera de ventana cerrada", () => {
    expect(getCurrentMadridSlotKey(new Date("2026-03-17T07:31:00Z"))?.slotLocalTime).toBe("08:30");
    expect(getCurrentMadridSlotKey(new Date("2026-03-17T17:45:00Z"))?.slotLocalTime).toBe("18:30");
    expect(getCurrentMadridSlotKey(new Date("2026-03-17T08:16:00Z"))).toBeNull();
  });
});

describe("vigila-scan 4B helpers", () => {
  it("normalizeDrainLimit default/cap/invalid", () => {
    expect(normalizeDrainLimit(undefined)).toEqual({ ok: true, limit: 10 });
    expect(normalizeDrainLimit(10)).toEqual({ ok: true, limit: 10 });
    expect(normalizeDrainLimit(25)).toEqual({ ok: true, limit: 25 });
    expect(normalizeDrainLimit(0)).toEqual({ ok: false });
    expect(normalizeDrainLimit(26)).toEqual({ ok: false });
    expect(normalizeDrainLimit("10")).toEqual({ ok: false });
  });

  it("classifyAlertSendFailure temporary/permanent", () => {
    expect(classifyAlertSendFailure({ reason: "send_failed", statusCode: 429 })).toBe("temporary");
    expect(classifyAlertSendFailure({ reason: "send_failed", statusCode: 503 })).toBe("temporary");
    expect(classifyAlertSendFailure({ reason: "send_failed", errorName: "TimeoutError" })).toBe("temporary");
    expect(classifyAlertSendFailure({ reason: "send_failed", statusCode: 400 })).toBe("permanent");
    expect(classifyAlertSendFailure({ reason: "config_missing" })).toBe("permanent");
  });

  it("computeNextAlertAttempt backoff 5m/30m/2h then terminal", () => {
    const now = Date.parse("2026-03-17T10:00:00Z");
    expect(computeNextAlertAttempt({ attemptCount: 1, maxAttempts: 3, errorClass: "temporary", nowMs: now })).toEqual({ terminal: false, nextAttemptAtIso: "2026-03-17T10:05:00.000Z", reason: "temporary_failure" });
    expect(computeNextAlertAttempt({ attemptCount: 2, maxAttempts: 3, errorClass: "temporary", nowMs: now })).toEqual({ terminal: false, nextAttemptAtIso: "2026-03-17T10:30:00.000Z", reason: "temporary_failure" });
    expect(computeNextAlertAttempt({ attemptCount: 3, maxAttempts: 3, errorClass: "temporary", nowMs: now })).toEqual({ terminal: true, nextAttemptAtIso: null, reason: "max_attempts_exceeded" });
    expect(computeNextAlertAttempt({ attemptCount: 1, maxAttempts: 3, errorClass: "permanent", nowMs: now })).toEqual({ terminal: true, nextAttemptAtIso: null, reason: "permanent_failure" });
  });
});
