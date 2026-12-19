import { createHash } from "node:crypto";
import { normalizeCn } from "./suministro";

export type VigilaProblemStatus = "problem_active" | "no_problem_known";
export type VigilaScanMode = "simulate" | "scan_no_send" | "scan_and_drain" | "drain_only" | "fixture";
export type VigilaScanTrigger = "vercel_cron" | "manual_post" | "manual_get";

export type CanonicalProblemItem = {
  t: number | null;
  ini: number | null;
  fin: number | null;
  obs: string;
};

export type VigilaProblemPayload =
  | { kind: "no_problem_known"; count: 0; items: [] }
  | { kind: "problem_active"; count: number; items: CanonicalProblemItem[] };

export type SupplyLikeProblem = {
  tipoProblemaSuministro?: number;
  fini: number | null;
  ffin: number | null;
  observ: string;
};

function normalizeObs(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().toLowerCase() : "";
}

export function canonicalizeSupplyProblems(problems: SupplyLikeProblem[]): CanonicalProblemItem[] {
  const seen = new Set<string>();
  const items: CanonicalProblemItem[] = [];
  for (const p of problems || []) {
    const item: CanonicalProblemItem = {
      t: typeof p.tipoProblemaSuministro === "number" && Number.isFinite(p.tipoProblemaSuministro) ? p.tipoProblemaSuministro : null,
      ini: typeof p.fini === "number" && Number.isFinite(p.fini) ? p.fini : null,
      fin: typeof p.ffin === "number" && Number.isFinite(p.ffin) ? p.ffin : null,
      obs: normalizeObs(p.observ),
    };
    const key = JSON.stringify(item);
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(item);
  }
  items.sort((a, b) => {
    const ta = a.t ?? Number.MAX_SAFE_INTEGER;
    const tb = b.t ?? Number.MAX_SAFE_INTEGER;
    if (ta !== tb) return ta - tb;
    const ia = a.ini ?? Number.MAX_SAFE_INTEGER;
    const ib = b.ini ?? Number.MAX_SAFE_INTEGER;
    if (ia !== ib) return ia - ib;
    const fa = a.fin ?? Number.MAX_SAFE_INTEGER;
    const fb = b.fin ?? Number.MAX_SAFE_INTEGER;
    if (fa !== fb) return fa - fb;
    return a.obs.localeCompare(b.obs);
  });
  return items;
}

export function buildProblemSignature(items: CanonicalProblemItem[]): string {
  const json = JSON.stringify(items);
  return createHash("sha256").update(json, "utf8").digest("hex");
}

export function buildProblemState(problems: SupplyLikeProblem[]): { status: VigilaProblemStatus; signature: string | null; payload: VigilaProblemPayload } {
  const items = canonicalizeSupplyProblems(problems);
  if (items.length === 0) {
    return { status: "no_problem_known", signature: null, payload: { kind: "no_problem_known", count: 0, items: [] } };
  }
  return {
    status: "problem_active",
    signature: buildProblemSignature(items),
    payload: { kind: "problem_active", count: items.length, items },
  };
}

export const VIGILA_SLOTS_MADRID = ["08:30", "18:30"] as const;
export type VigilaSlotLocalTime = (typeof VIGILA_SLOTS_MADRID)[number];
export const VIGILA_SLOT_WINDOW_MINUTES = 45;

export const VIGILA_DRAIN_LIMIT_DEFAULT = 10;
export const VIGILA_DRAIN_LIMIT_HARD_CAP = 25;
export const VIGILA_DRAIN_LEASE_MINUTES = 5;
export const VIGILA_ALERT_BACKOFF_MS = [5 * 60_000, 30 * 60_000, 2 * 60 * 60_000] as const;
export const VIGILA_ALERT_MAX_ATTEMPTS_DEFAULT = 3;

export type AlertSendErrorClass = "temporary" | "permanent";

export function normalizeDrainLimit(value: unknown): { ok: true; limit: number } | { ok: false } {
  if (value === undefined || value === null || value === "") return { ok: true, limit: VIGILA_DRAIN_LIMIT_DEFAULT };
  if (typeof value !== "number" || !Number.isInteger(value)) return { ok: false };
  if (value < 1 || value > VIGILA_DRAIN_LIMIT_HARD_CAP) return { ok: false };
  return { ok: true, limit: value };
}

export function classifyAlertSendFailure(input: {
  reason: string;
  statusCode?: number | null;
  errorName?: string | null;
  errorMessage?: string | null;
}): AlertSendErrorClass {
  if (input.reason === "config_missing") return "permanent";
  const code = input.statusCode;
  if (code === 429) return "temporary";
  if (typeof code === "number" && code >= 500) return "temporary";
  if (typeof code === "number" && [400, 401, 403, 404, 422].includes(code)) return "permanent";
  const name = (input.errorName || "").toLowerCase();
  const msg = (input.errorMessage || "").toLowerCase();
  if (name.includes("validation") || msg.includes("invalid") || msg.includes("required") || msg.includes("missing")) return "permanent";
  return "temporary";
}

export function computeNextAlertAttempt(input: {
  attemptCount: number;
  maxAttempts: number;
  errorClass: AlertSendErrorClass;
  nowMs: number;
}): { terminal: boolean; nextAttemptAtIso: string | null; reason: string } {
  if (input.errorClass === "permanent" || input.attemptCount >= input.maxAttempts) {
    return { terminal: true, nextAttemptAtIso: null, reason: input.errorClass === "permanent" ? "permanent_failure" : "max_attempts_exceeded" };
  }
  const idx = Math.min(Math.max(input.attemptCount - 1, 0), VIGILA_ALERT_BACKOFF_MS.length - 1);
  return { terminal: false, nextAttemptAtIso: new Date(input.nowMs + VIGILA_ALERT_BACKOFF_MS[idx]).toISOString(), reason: "temporary_failure" };
}

export function getMadridDateTimeParts(date: Date): { year: string; month: string; day: string; hour: string; minute: string } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return { year: get("year"), month: get("month"), day: get("day"), hour: get("hour"), minute: get("minute") };
}

export function getCurrentMadridSlotKey(now: Date): { slotKey: string; slotLocalDate: string; slotLocalTime: VigilaSlotLocalTime } | null {
  const p = getMadridDateTimeParts(now);
  const minutes = Number(p.hour) * 60 + Number(p.minute);
  const slot = VIGILA_SLOTS_MADRID.find((s) => {
    const [h, m] = s.split(":").map(Number);
    const start = h * 60 + m;
    return minutes >= start && minutes <= start + VIGILA_SLOT_WINDOW_MINUTES;
  });
  if (!slot) return null;
  const slotLocalDate = `${p.year}-${p.month}-${p.day}`;
  return { slotKey: `${slotLocalDate}|${slot}|Europe/Madrid`, slotLocalDate, slotLocalTime: slot };
}

export function buildManualSlotKey(slotLocalDate: string, slotLocalTime: VigilaSlotLocalTime): string {
  return `${slotLocalDate}|${slotLocalTime}|Europe/Madrid`;
}

export function isRealScanMode(mode: VigilaScanMode): boolean {
  return mode === "scan_no_send" || mode === "scan_and_drain";
}

export function normalizeCnList(values: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const v of values) {
    const cn = normalizeCn(v);
    if (!cn || seen.has(cn)) continue;
    seen.add(cn);
    out.push(cn);
  }
  return out;
}

export type GlobalTransitionEventType = "problem_appeared" | "problem_changed" | "problem_resolved";

export type GlobalCnTransition = {
  eventType: GlobalTransitionEventType | null;
  next: {
    problem_active: boolean;
    problem_signature: string | null;
    problem_payload: VigilaProblemPayload | null;
    absent_streak: number;
  };
};

export function computeGlobalCnTransition(input: {
  previous: { problem_active: boolean; problem_signature: string | null; absent_streak: number } | null;
  current: { status: VigilaProblemStatus; signature: string | null; payload: VigilaProblemPayload };
}): GlobalCnTransition {
  const prev = input.previous;
  const curActive = input.current.status === "problem_active";
  const curSig = input.current.signature;
  const curPayload = input.current.payload;

  if (!prev) {
    if (curActive) {
      return { eventType: "problem_appeared", next: { problem_active: true, problem_signature: curSig, problem_payload: curPayload, absent_streak: 0 } };
    }
    return { eventType: null, next: { problem_active: false, problem_signature: null, problem_payload: curPayload, absent_streak: 0 } };
  }

  if (!prev.problem_active) {
    if (curActive) {
      return { eventType: "problem_appeared", next: { problem_active: true, problem_signature: curSig, problem_payload: curPayload, absent_streak: 0 } };
    }
    return { eventType: null, next: { problem_active: false, problem_signature: null, problem_payload: curPayload, absent_streak: 0 } };
  }

  // previously active
  if (curActive) {
    if (prev.problem_signature && curSig && prev.problem_signature !== curSig) {
      return { eventType: "problem_changed", next: { problem_active: true, problem_signature: curSig, problem_payload: curPayload, absent_streak: 0 } };
    }
    // same signature (or both null edge) => no event, reset streak
    return { eventType: null, next: { problem_active: true, problem_signature: curSig ?? prev.problem_signature, problem_payload: curPayload, absent_streak: 0 } };
  }

  // previously active, now absent
  const nextStreak = (prev.absent_streak || 0) + 1;
  if (nextStreak >= 2) {
    return { eventType: "problem_resolved", next: { problem_active: false, problem_signature: null, problem_payload: curPayload, absent_streak: nextStreak } };
  }
  return { eventType: null, next: { problem_active: true, problem_signature: prev.problem_signature, problem_payload: null, absent_streak: nextStreak } };
}

export type SubscriptionComparisonInput = {
  lastKnownStatus: VigilaProblemStatus | null;
  lastKnownSignature: string | null;
  baselineStatus: VigilaProblemStatus | null;
  baselineSignature: string | null;
};

export type SubscriptionComparisonResult =
  | { kind: "no_change" }
  | { kind: "notify"; eventType: "problem_appeared" | "problem_changed" | "problem_resolved" | "baseline_catchup"; oldSignature: string | null; newSignature: string | null };

export function compareSubscriptionAgainstCurrent(input: {
  sub: SubscriptionComparisonInput;
  current: { status: VigilaProblemStatus; signature: string | null };
  globalEventType: GlobalTransitionEventType | null;
  isFirstKnownObservation: boolean;
}): SubscriptionComparisonResult {
  const cur = input.current;
  const sub = input.sub;
  const knownStatus = sub.lastKnownStatus ?? sub.baselineStatus;
  const knownSignature = sub.lastKnownSignature ?? sub.baselineSignature;
  const hasKnownSignature = !!(sub.lastKnownSignature || sub.baselineSignature);
  const hasAnyKnown = !!(knownStatus || hasKnownSignature);

  // Legacy active subs without any stored baseline/known state: initialize only, no false alert.
  if (!hasAnyKnown) {
    return { kind: "no_change" };
  }

  // Legacy subs with baseline_status but no signature (pre-031): cannot safely compare signatures.
  // Initialize conservatively to avoid false changed/resolved alerts.
  if (!hasKnownSignature) {
    if (knownStatus === "no_problem_known" && cur.status === "problem_active") {
      return { kind: "notify", eventType: input.globalEventType === "problem_appeared" ? "problem_appeared" : "baseline_catchup", oldSignature: null, newSignature: cur.signature };
    }
    return { kind: "no_change" };
  }

  if (cur.status === "problem_active") {
    if (knownStatus !== "problem_active") {
      return { kind: "notify", eventType: input.globalEventType === "problem_appeared" ? "problem_appeared" : "baseline_catchup", oldSignature: knownSignature ?? null, newSignature: cur.signature };
    }
    if ((knownSignature ?? null) !== (cur.signature ?? null)) {
      return { kind: "notify", eventType: "problem_changed", oldSignature: knownSignature ?? null, newSignature: cur.signature };
    }
    return { kind: "no_change" };
  }

  // current clear
  if (knownStatus === "problem_active") {
    // Only notify clear when global resolved (2 absences). Global event controls this.
    if (input.globalEventType === "problem_resolved") {
      return { kind: "notify", eventType: "problem_resolved", oldSignature: knownSignature ?? null, newSignature: null };
    }
    return { kind: "no_change" };
  }
  return { kind: "no_change" };
}

export function isSuspiciousTotalDrop(input: { totalFilas: number; previousComparableTotal: number | null; acceptTotalDrop: boolean }): boolean {
  if (input.acceptTotalDrop) return false;
  if (input.totalFilas < 100) return true;
  if (input.previousComparableTotal != null && input.previousComparableTotal > 0) {
    return input.totalFilas < input.previousComparableTotal * 0.5;
  }
  return false;
}

export type AlertEmailPayloadLike = {
  eventType?: string;
  current?: { status?: VigilaProblemStatus; payload?: VigilaProblemPayload | null } | null;
  oldSignature?: string | null;
  newSignature?: string | null;
};

export function getAlertEmailStatusLabels(eventType: string): { previous: string; current: string } {
  switch (eventType) {
    case "problem_appeared": return { previous: "Sin problema activo conocido", current: "Problema activo de suministro" };
    case "problem_changed": return { previous: "Problema activo (detalle anterior)", current: "Problema activo (detalle actualizado)" };
    case "problem_resolved": return { previous: "Problema activo de suministro", current: "Sin problema activo conocido" };
    case "baseline_catchup": return { previous: "Sin problema activo conocido", current: "Problema activo de suministro" };
    default: return { previous: "Estado anterior no disponible", current: "Estado actual no disponible" };
  }
}

function fmtEpochMs(value: unknown): string | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  try {
    return new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", dateStyle: "medium" }).format(new Date(value));
  } catch { return null; }
}

export function extractAlertEmailDetails(payload: unknown): { expectedStart: string | null; expectedEnd: string | null; observation: string | null } {
  const p = payload as AlertEmailPayloadLike | null;
  const items = (p?.current?.payload && p.current.payload.kind === "problem_active") ? p.current.payload.items : [];
  if (!items.length) return { expectedStart: null, expectedEnd: null, observation: null };
  const first = items[0];
  const obs = typeof first.obs === "string" && first.obs.trim() ? first.obs.trim() : null;
  return { expectedStart: fmtEpochMs(first.ini), expectedEnd: fmtEpochMs(first.fin), observation: obs };
}
