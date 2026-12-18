import type { Medicamento } from './types';

export interface FarmaSearchResult {
  resultados: Medicamento[];
  total: number;
  suggestedCorrection?: string;
  message?: string;
  // Campos adicionales (no rompen el contrato previo): indican que la
  // respuesta se sirvió desde la caché local ante un fallo de CIMA.
  fallback?: boolean;
  fallbackReason?: 'cima_http_5xx' | 'timeout' | 'cima_unreachable' | null;
}

// Origen de la búsqueda: misma métrica global, trazabilidad del punto de entrada.
export type FarmaSearchSource = 'home' | 'medicine_page';

export async function buscarMedicamento(
  q: string,
  type: 'text' | 'voice' = 'text',
  opts: { source?: FarmaSearchSource; sourcePage?: string } = {},
): Promise<FarmaSearchResult> {
  const params = new URLSearchParams({ q, type });
  if (opts.source) params.set('source', opts.source);
  if (opts.sourcePage) params.set('source_page', opts.sourcePage);
  const res = await fetch(`/api/farma/search?${params.toString()}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Error de conexión' }));
    throw new Error(err.error || 'Error al buscar');
  }
  return res.json();
}

export async function getSupplyStatusByCns(cns: string[]): Promise<{ ok: boolean; syncedAt: string | null; stale: boolean; results: Record<string, Array<{ cn: string; nombre: string; fini: number | null; ffin: number | null; finiFmt: string; ffinFmt: string; observ: string }>>; reason?: string }> {
  const clean = Array.from(new Set((cns || []).map((c) => String(c || '').trim().replace(/\s+/g, '')).filter((c) => /^\d{4,10}$/.test(c)))).slice(0, 30);
  if (clean.length === 0) return { ok: false, syncedAt: null, stale: false, results: {}, reason: 'missing_cns' };
  const res = await fetch(`/api/farma/suministro?cns=${encodeURIComponent(clean.join(','))}`, {
    headers: { accept: 'application/json' },
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`supply_status_http_${res.status}`);
  return res.json();
}

export async function getMedicamentoDetail(nregistro: string): Promise<Medicamento> {
  const res = await fetch(`/api/farma/medicamento?nregistro=${encodeURIComponent(nregistro)}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Error de conexión' }));
    throw new Error(err.error || 'Error al cargar detalle');
  }
  return res.json();
}
