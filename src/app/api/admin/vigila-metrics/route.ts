import { NextResponse } from "next/server";
import { sql } from "../../../../lib/db";
import { requireAdminOrVigilaPreview, adminUnauthorized } from "../../../../lib/admin";
import { VIGILA_METRICS_RETENTION_DAYS } from "../../../../lib/vigila-metrics";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function toInt(v: unknown): number {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : 0;
  return Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : 0;
}

type MetricRow = { event_name: string; page: string; origin_code: string; cn: string; total: string | number };

async function getMetricRows(fromDateExpr: string | null) {
  if (fromDateExpr) {
    return (await sql.query(
      `SELECT event_name, page, COALESCE(origin_code, 'directo') AS origin_code, COALESCE(cn, '') AS cn, SUM(total)::bigint AS total
       FROM vigila_metrics_daily
       WHERE metric_date >= (${fromDateExpr})::date
       GROUP BY event_name, page, COALESCE(origin_code, 'directo'), COALESCE(cn, '')`,
    )) as MetricRow[];
  }
  return (await sql.query(
    `SELECT event_name, page, COALESCE(origin_code, 'directo') AS origin_code, COALESCE(cn, '') AS cn, SUM(total)::bigint AS total
     FROM vigila_metrics_daily
     WHERE metric_date >= (((now() AT TIME ZONE 'Europe/Madrid')::date - $1::int))
     GROUP BY event_name, page, COALESCE(origin_code, 'directo'), COALESCE(cn, '')`,
    [VIGILA_METRICS_RETENTION_DAYS - 1],
  )) as MetricRow[];
}

function sum(rows: MetricRow[], eventName: string, pred?: (r: MetricRow) => boolean): number {
  return rows.reduce((acc, r) => acc + (r.event_name === eventName && (!pred || pred(r)) ? toInt(r.total) : 0), 0);
}

function byOrigin(rows: MetricRow[], eventNames: string[]) {
  const map = new Map<string, number>();
  for (const r of rows) {
    if (!eventNames.includes(r.event_name)) continue;
    map.set(r.origin_code || "directo", (map.get(r.origin_code || "directo") || 0) + toInt(r.total));
  }
  return Array.from(map.entries())
    .map(([origin_code, total]) => ({ origin_code, total }))
    .sort((a, b) => b.total - a.total || a.origin_code.localeCompare(b.origin_code));
}

function pct(num: number, den: number): number | null {
  if (!den) return null;
  return Math.round((num / den) * 10000) / 100;
}

async function getBlock(range: "today" | "7d" | "30d" | "total") {
  const fromExpr =
    range === "today" ? `(now() AT TIME ZONE 'Europe/Madrid')::date`
      : range === "7d" ? `((now() AT TIME ZONE 'Europe/Madrid')::date - 6)`
      : range === "30d" ? `((now() AT TIME ZONE 'Europe/Madrid')::date - 29)`
      : null;
  const rows = await getMetricRows(fromExpr);
  const visits = sum(rows, "page_view", (r) => r.page === "/" || r.page === "/vigila");
  const visitsHome = sum(rows, "page_view", (r) => r.page === "/");
  const visitsVigila = sum(rows, "page_view", (r) => r.page === "/vigila");
  const searches = sum(rows, "search_executed");
  const cnSelected = sum(rows, "cn_selected");
  const subscribeStarted = sum(rows, "subscribe_pending_started");
  const confirmed = sum(rows, "confirm_success");
  const unsubscribeEvents = sum(rows, "unsubscribe_success") + sum(rows, "unsubscribe_all_success");
  const unsubscribedSubscriptions = sum(rows, "unsubscribe_subscription_total");

  return {
    range,
    visits: { total: visits, home: visitsHome, vigila: visitsVigila, label: "Entradas/cargas (aprox.)" },
    searches: { total: searches, label: "Búsquedas ejecutadas (aprox.)" },
    cn_selected: { total: cnSelected },
    subscribe_started: { total: subscribeStarted },
    confirmed: { total: confirmed },
    unsubscribes: { events: unsubscribeEvents, subscriptions: unsubscribedSubscriptions },
    funnel: {
      visits,
      searches,
      cn_selected: cnSelected,
      subscribe_started: subscribeStarted,
      confirmed,
      rates: {
        searches_from_visits_pct: pct(searches, visits),
        cn_from_searches_pct: pct(cnSelected, searches),
        subscribe_from_cn_pct: pct(subscribeStarted, cnSelected),
        confirmed_from_subscribe_pct: pct(confirmed, subscribeStarted),
        confirmed_from_visits_pct: pct(confirmed, visits),
      },
    },
    origins: {
      visits: byOrigin(rows, ["page_view"]),
      searches: byOrigin(rows, ["search_executed"]),
      cn_selected: byOrigin(rows, ["cn_selected"]),
      subscribe_started: byOrigin(rows, ["subscribe_pending_started"]),
      confirmed: byOrigin(rows, ["confirm_success"]),
      unsubscribes: byOrigin(rows, ["unsubscribe_success", "unsubscribe_all_success"]),
    },
  };
}

export async function GET() {
  const guard = await requireAdminOrVigilaPreview();
  if (!guard.ok) {
    const err = adminUnauthorized(guard.reason);
    return json({ error: err.error }, err.status);
  }

  const [today, d7, d30, total, subs, alerts, ranking] = await Promise.all([
    getBlock("today"),
    getBlock("7d"),
    getBlock("30d"),
    getBlock("total"),
    sql.query(`SELECT
      COUNT(*) FILTER (WHERE status = 'active')::int AS active,
      COUNT(*) FILTER (WHERE status = 'pending_confirmation')::int AS pending,
      COUNT(*) FILTER (WHERE status = 'unsubscribed')::int AS unsubscribed
      FROM vigila_subscriptions`) as Promise<Array<{ active: number; pending: number; unsubscribed: number }>>,
    sql.query(`SELECT
      COUNT(*) FILTER (WHERE status = 'sent')::int AS sent,
      COUNT(*) FILTER (WHERE status = 'failed')::int AS failed,
      COUNT(*) FILTER (WHERE status = 'suppressed')::int AS suppressed,
      COUNT(*) FILTER (WHERE status = 'pending')::int AS pending,
      COUNT(*) FILTER (WHERE status = 'sending')::int AS sending
      FROM vigila_alert_notifications`) as Promise<Array<{ sent: number; failed: number; suppressed: number; pending: number; sending: number }>>,
    sql.query(`SELECT cn, MAX(med_name) AS med_name, MAX(presentation_name) AS presentation_name, COUNT(*)::int AS active_subscriptions
      FROM vigila_subscriptions
      WHERE status = 'active'
      GROUP BY cn
      ORDER BY active_subscriptions DESC, cn ASC
      LIMIT 20`) as Promise<Array<{ cn: string; med_name: string; presentation_name: string; active_subscriptions: number }>>,
  ]);

  return json({
    ok: true,
    meta: {
      timezone: "Europe/Madrid",
      retention_days: VIGILA_METRICS_RETENTION_DAYS,
      total_window: `ultimos_${VIGILA_METRICS_RETENTION_DAYS}_dias`,
      notes: [
        "Visitas y búsquedas son entradas/cargas o eventos cliente aproximados; no son personas únicas.",
        "No se guarda email, consulta, IP, huella ni identificador de visitante en contadores.",
        "Rebotados de correo no disponibles: no hay webhook de entrega/bounce/complaint para Vigila.",
      ],
    },
    blocks: { today, d7, d30, total },
    subscriptions: subs[0] || { active: 0, pending: 0, unsubscribed: 0 },
    alerts: {
      ...(alerts[0] || { sent: 0, failed: 0, suppressed: 0, pending: 0, sending: 0 }),
      bounced: { available: false, reason: "no_delivery_webhook" },
    },
    ranking_cn: ranking || [],
  });
}










