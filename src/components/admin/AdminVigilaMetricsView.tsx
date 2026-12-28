"use client";

import { useEffect, useState } from "react";
import { adminS, A } from "./adminStyles";

type OriginTotal = { origin_code: string; total: number };
type MetricCount = { total: number };
type VisitCount = { total: number; home: number; vigila: number; label: string };
type SearchCount = { total: number; label: string };
type FunnelRates = {
  searches_from_visits_pct: number | null;
  cn_from_searches_pct: number | null;
  subscribe_from_cn_pct: number | null;
  confirmed_from_subscribe_pct: number | null;
  confirmed_from_visits_pct: number | null;
};
type Block = {
  range: "today" | "7d" | "30d" | "total";
  visits: VisitCount;
  searches: SearchCount;
  cn_selected: MetricCount;
  subscribe_started: MetricCount;
  confirmed: MetricCount;
  unsubscribes: { events: number; subscriptions: number };
  funnel: {
    visits: number;
    searches: number;
    cn_selected: number;
    subscribe_started: number;
    confirmed: number;
    rates: FunnelRates;
  };
  origins: {
    visits: OriginTotal[];
    searches: OriginTotal[];
    cn_selected: OriginTotal[];
    subscribe_started: OriginTotal[];
    confirmed: OriginTotal[];
    unsubscribes: OriginTotal[];
  };
};
type RankingCnRow = { cn: string; med_name: string; presentation_name: string; active_subscriptions: number };
type MetricsPayload = {
  ok: boolean;
  meta: { timezone: string; retention_days: number; total_window: string; notes: string[] };
  blocks: { today: Block; d7: Block; d30: Block; total: Block };
  subscriptions: { active: number; pending: number; unsubscribed: number };
  alerts: { sent: number; failed: number; suppressed: number; pending: number; sending: number; bounced: { available: boolean; reason: string } };
  ranking_cn: RankingCnRow[];
};

function n(v: unknown) { const x = Number(v); return Number.isFinite(x) ? x : 0; }

export default function AdminVigilaMetricsView() {
  const [data, setData] = useState<MetricsPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch("/api/admin/vigila-metrics", { cache: "no-store" });
        const json = (await res.json().catch(() => null)) as MetricsPayload | { error?: string } | null;
        if (!res.ok) throw new Error((json && "error" in json && typeof json.error === "string" ? json.error : "Error"));
        if (!cancelled) setData(json as MetricsPayload);
      } catch {
        if (!cancelled) setError("No se pudieron cargar las métricas de Vigila.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  if (loading) return <div style={adminS.empty}>Cargando métricas de Vigila...</div>;
  if (error) return <div style={adminS.error}>{error}</div>;
  if (!data) return <div style={adminS.empty}>Sin datos.</div>;

  const b = data.blocks;
  const blocks: Array<[string, Block]> = [
    ["Hoy (Madrid)", b.today],
    ["7 días", b.d7],
    ["30 días", b.d30],
    ["Total (400 días)", b.total],
  ];

  return (
    <div>
      <div style={adminS.section}>
        <h2 style={adminS.sectionTitle}>Vigila</h2>
        <p style={{ color: A.muted, fontSize: 13, margin: "0 0 1rem" }}>
          Contadores agregados sin PII. Visitas/búsquedas son aproximadas (eventos cliente), no personas únicas. Rebotados: no disponible.
        </p>
        <div style={adminS.grid}>
          <div style={adminS.card}><div style={adminS.kpiLabel}>Suscripciones activas</div><div style={adminS.kpiValue}>{n(data.subscriptions?.active)}</div></div>
          <div style={adminS.card}><div style={adminS.kpiLabel}>Pendientes confirmación</div><div style={adminS.kpiValue}>{n(data.subscriptions?.pending)}</div></div>
          <div style={adminS.card}><div style={adminS.kpiLabel}>Bajas (suscripciones)</div><div style={adminS.kpiValue}>{n(data.subscriptions?.unsubscribed)}</div></div>
          <div style={adminS.card}><div style={adminS.kpiLabel}>Avisos enviados</div><div style={adminS.kpiValue}>{n(data.alerts?.sent)}</div><div style={adminS.kpiSub}>Fallidos: {n(data.alerts?.failed)} ? Rebotados: N/D</div></div>
        </div>
      </div>

      {blocks.map(([label, block]) => (
        <div key={label} style={adminS.section}>
          <h3 style={adminS.sectionTitle}>{label}</h3>
          <div style={adminS.grid}>
            <div style={adminS.card}><div style={adminS.kpiLabel}>Entradas/cargas</div><div style={adminS.kpiValue}>{n(block?.visits?.total)}</div><div style={adminS.kpiSub}>/ {n(block?.visits?.home)} ? /vigila {n(block?.visits?.vigila)}</div></div>
            <div style={adminS.card}><div style={adminS.kpiLabel}>Búsquedas ejecutadas</div><div style={adminS.kpiValue}>{n(block?.searches?.total)}</div></div>
            <div style={adminS.card}><div style={adminS.kpiLabel}>CN elegido</div><div style={adminS.kpiValue}>{n(block?.cn_selected?.total)}</div></div>
            <div style={adminS.card}><div style={adminS.kpiLabel}>Altas iniciadas</div><div style={adminS.kpiValue}>{n(block?.subscribe_started?.total)}</div></div>
            <div style={adminS.card}><div style={adminS.kpiLabel}>Confirmados</div><div style={adminS.kpiValue}>{n(block?.confirmed?.total)}</div></div>
            <div style={adminS.card}><div style={adminS.kpiLabel}>Bajas</div><div style={adminS.kpiValue}>{n(block?.unsubscribes?.subscriptions)}</div><div style={adminS.kpiSub}>Eventos baja: {n(block?.unsubscribes?.events)}</div></div>
          </div>
        </div>
      ))}

      <div style={adminS.section}>
        <h3 style={adminS.sectionTitle}>Ranking CN activos</h3>
        <div style={adminS.tableWrap}>
          <table style={adminS.table}>
            <thead><tr><th style={adminS.th}>CN</th><th style={adminS.th}>Medicamento</th><th style={adminS.th}>Presentación</th><th style={adminS.th}>Activas</th></tr></thead>
            <tbody>
              {(data.ranking_cn || []).length === 0 ? (
                <tr><td style={adminS.td} colSpan={4}>Sin datos.</td></tr>
              ) : (data.ranking_cn || []).map((r: RankingCnRow) => (
                <tr key={r.cn}><td style={adminS.td}>{r.cn}</td><td style={adminS.td}>{r.med_name || ""}</td><td style={adminS.td}>{r.presentation_name || ""}</td><td style={adminS.td}>{n(r.active_subscriptions)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
