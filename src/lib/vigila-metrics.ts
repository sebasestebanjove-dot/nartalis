import { normalizeCnValue } from "./vigila-cn";

export const VIGILA_METRIC_EVENTS = [
  "page_view",
  "search_executed",
  "cn_selected",
  "subscribe_pending_started",
  "confirm_success",
  "unsubscribe_success",
  "unsubscribe_all_success",
  "unsubscribe_subscription_total",
] as const;

export type VigilaMetricEvent = (typeof VIGILA_METRIC_EVENTS)[number];
export type VigilaMetricPage = "" | "/" | "/vigila";

const EVENT_SET = new Set<string>(VIGILA_METRIC_EVENTS);
const PAGE_SET = new Set<string>(["", "/", "/vigila"]);
const ORIGIN_RE = /^[a-z0-9_-]{1,32}$/;
const MAX_BODY_BYTES = 512;

export const VIGILA_METRICS_MAX_BODY_BYTES = MAX_BODY_BYTES;
export const VIGILA_METRICS_RETENTION_DAYS = 400;

export type MetricIncrementInput = {
  eventName: VigilaMetricEvent;
  page?: string | null;
  originCode?: string | null;
  cn?: string | null;
  amount?: number;
  at?: Date;
};

export function normalizeMetricEvent(value: unknown): VigilaMetricEvent | null {
  if (typeof value !== "string") return null;
  return EVENT_SET.has(value) ? (value as VigilaMetricEvent) : null;
}

export function normalizeMetricPage(value: unknown): VigilaMetricPage | null {
  if (value == null || value === "") return "";
  if (typeof value !== "string") return null;
  return PAGE_SET.has(value) ? (value as VigilaMetricPage) : null;
}

export function getAllowedMetricOrigins(env: NodeJS.ProcessEnv = process.env): Set<string> {
  // ?nica fuente compartida cliente/servidor para c?digos de socio no secretos.
  const raw = (env.NEXT_PUBLIC_VIGILA_METRICS_ORIGIN_ALLOWLIST || "").trim();
  const out = new Set<string>();
  if (!raw) return out;
  for (const part of raw.split(",")) {
    const n = normalizeOriginCodeFormat(part);
    if (n && n !== "directo" && n !== "invalido") out.add(n);
  }
  return out;
}

function normalizeOriginCodeFormat(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim().toLowerCase();
  if (!v) return null;
  if (v.length > 32) return null;
  if (!ORIGIN_RE.test(v)) return null;
  return v;
}

export function normalizeMetricOriginFormat(value: unknown): "directo" | "invalido" | string {
  if (value == null) return "directo";
  if (typeof value !== "string") return "invalido";
  const raw = value.trim();
  if (!raw) return "directo";
  const formatted = normalizeOriginCodeFormat(raw);
  if (!formatted) return "invalido";
  return formatted;
}

export function normalizeMetricOrigin(
  value: unknown,
  env: NodeJS.ProcessEnv = process.env,
): "directo" | "invalido" | string {
  const formatted = normalizeMetricOriginFormat(value);
  if (formatted === "directo" || formatted === "invalido") return formatted;
  const allowed = getAllowedMetricOrigins(env);
  if (allowed.size === 0) return "invalido";
  return allowed.has(formatted) ? formatted : "invalido";
}

export function readMetricOriginFromUrl(rawUrl: string | null | undefined, env: NodeJS.ProcessEnv = process.env): {
  provided: boolean;
  originCode: string;
  rawInvalid: boolean;
} {
  if (!rawUrl) return { provided: false, originCode: "directo", rawInvalid: false };
  try {
    const u = new URL(rawUrl, "https://local.invalid");
    const origen = u.searchParams.get("origen");
    const utm = u.searchParams.get("utm_source");
    const picked = origen ?? utm;
    if (picked == null || picked.trim() === "") return { provided: false, originCode: "directo", rawInvalid: false };
    const format = normalizeMetricOriginFormat(picked);
    const originCode = normalizeMetricOrigin(picked, env);
    const rawInvalid = format === "invalido" || originCode === "invalido";
    return { provided: true, originCode, rawInvalid };
  } catch {
    return { provided: false, originCode: "directo", rawInvalid: false };
  }
}

export function normalizeMetricCn(value: unknown): string | null {
  if (value == null || value === "") return "";
  return normalizeCnValue(value) ?? null;
}

export function getMadridMetricDate(at = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function isSameOriginMetricRequest(request: Request, env: NodeJS.ProcessEnv = process.env): boolean {
  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");
  const allowed = new Set<string>();
  const base = (env.VIGILA_PUBLIC_BASE_URL || "").trim();
  if (base) {
    try { allowed.add(new URL(base).origin); } catch { /* ignore */ }
  }
  try { allowed.add(new URL(request.url).origin); } catch { /* ignore */ }
  const candidate = origin || (referer ? safeOrigin(referer) : null);
  if (!candidate) return false;
  return allowed.has(candidate);
}

function safeOrigin(value: string): string | null {
  try { return new URL(value).origin; } catch { return null; }
}

export type ParsedMetricPayload =
  | { ok: true; data: { eventName: VigilaMetricEvent; page: VigilaMetricPage; originCode: string; cn: string } }
  | { ok: false };

export function parseMetricPayload(body: unknown, env: NodeJS.ProcessEnv = process.env): ParsedMetricPayload {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false };
  const rec = body as Record<string, unknown>;
  const allowedKeys = new Set(["eventName", "page", "origin", "cn"]);
  for (const k of Object.keys(rec)) if (!allowedKeys.has(k)) return { ok: false };
  const eventName = normalizeMetricEvent(rec.eventName);
  if (!eventName) return { ok: false };
  const page = normalizeMetricPage(rec.page ?? "");
  if (page === null) return { ok: false };
  const cn = normalizeMetricCn(rec.cn ?? "");
  if (cn === null) return { ok: false };
  const originCode = normalizeMetricOrigin(rec.origin, env);

  if (eventName === "page_view") {
    if (page !== "/" && page !== "/vigila") return { ok: false };
    if (cn !== "") return { ok: false };
  }
  if (eventName === "search_executed") {
    if (page !== "") return { ok: false };
    if (cn !== "") return { ok: false };
  }
  if (eventName === "cn_selected") {
    if (page !== "") return { ok: false };
    if (!cn) return { ok: false };
  }
  return { ok: true, data: { eventName, page, originCode, cn } };
}

export async function incrementVigilaMetric(
  input: MetricIncrementInput,
  deps?: { sqlClient?: { query: (text: string, params?: unknown[]) => Promise<unknown> } },
): Promise<void> {
  const eventName = normalizeMetricEvent(input.eventName);
  if (!eventName) return;
  const page = normalizeMetricPage(input.page ?? "");
  if (page === null) return;
  const originCode = normalizeMetricOrigin(input.originCode ?? "directo");
  const cn = normalizeMetricCn(input.cn ?? "");
  if (cn === null) return;
  const amount = Number.isInteger(input.amount) && (input.amount as number) > 0 ? (input.amount as number) : 1;
  const metricDate = getMadridMetricDate(input.at ?? new Date());

  const sqlClient = deps?.sqlClient;
  if (!sqlClient) {
    const { sql } = await import("./db");
    await sql.query(
      `INSERT INTO vigila_metrics_daily (metric_date, event_name, page, origin_code, cn, total, updated_at)
       VALUES ($1::date, $2, $3, $4, $5, $6, now())
       ON CONFLICT (metric_date, event_name, page, origin_code, cn)
       DO UPDATE SET total = vigila_metrics_daily.total + EXCLUDED.total, updated_at = now()`,
      [metricDate, eventName, page, originCode, cn, amount],
    );
    return;
  }

  await sqlClient.query(
    `INSERT INTO vigila_metrics_daily (metric_date, event_name, page, origin_code, cn, total, updated_at)
     VALUES ($1::date, $2, $3, $4, $5, $6, now())
     ON CONFLICT (metric_date, event_name, page, origin_code, cn)
     DO UPDATE SET total = vigila_metrics_daily.total + EXCLUDED.total, updated_at = now()`,
    [metricDate, eventName, page, originCode, cn, amount],
  );
}





export type SearchMetricGateState = { key: string; at: number } | null;
export const VIGILA_SEARCH_METRIC_WINDOW_MS = 2000;

export function normalizeSearchMetricKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

export function shouldEmitSearchExecutedMetric(input: {
  query: string;
  nowMs: number;
  previous: SearchMetricGateState;
  windowMs?: number;
}): { emit: boolean; next: SearchMetricGateState; normalizedKey: string } {
  const normalizedKey = normalizeSearchMetricKey(input.query);
  if (!normalizedKey) return { emit: false, next: input.previous, normalizedKey };
  const windowMs = input.windowMs ?? VIGILA_SEARCH_METRIC_WINDOW_MS;
  if (input.previous && input.previous.key === normalizedKey && (input.nowMs - input.previous.at) < windowMs) {
    return { emit: false, next: input.previous, normalizedKey };
  }
  return { emit: true, next: { key: normalizedKey, at: input.nowMs }, normalizedKey };
}
