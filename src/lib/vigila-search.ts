export type VigilaSearchItem = {
  nregistro: string;
  nombre: string;
  laboratorio?: string;
  cn?: string;
};

const CIMA = "https://cima.aemps.es/cima/rest/medicamentos";
const TIMEOUT_MS = 9000;

function clean(v: unknown): string {
  return typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "";
}

export function normalizeVigilaSearchQuery(value: unknown): string {
  return clean(value);
}

export function isNumericCnQuery(q: string): boolean {
  return /^\d{4,10}$/.test(q.trim());
}

export function mapCimaResultados(data: any, cn?: string): VigilaSearchItem[] {
  const rows = Array.isArray(data?.resultados) ? data.resultados : [];
  const out: VigilaSearchItem[] = [];
  const seen = new Set<string>();
  for (const r of rows) {
    const nregistro = clean(r?.nregistro);
    const nombre = clean(r?.nombre);
    if (!nregistro || !nombre || seen.has(nregistro)) continue;
    seen.add(nregistro);
    const laboratorio = clean(r?.labtitular) || undefined;
    out.push(cn ? { nregistro, nombre, laboratorio, cn } : { nregistro, nombre, laboratorio });
  }
  return out;
}

async function fetchCima(url: string, fetcher: typeof fetch): Promise<any> {
  const res = await fetcher(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`cima_http_${res.status}`);
  return res.json();
}

export async function searchVigilaByName(q: string, fetcher: typeof fetch = fetch): Promise<VigilaSearchItem[]> {
  const data = await fetchCima(`${CIMA}?nombre=${encodeURIComponent(q)}`, fetcher);
  return mapCimaResultados(data).slice(0, 10);
}

export async function searchVigilaByCn(cn: string, fetcher: typeof fetch = fetch): Promise<VigilaSearchItem[]> {
  const data = await fetchCima(`${CIMA}?cn=${encodeURIComponent(cn)}`, fetcher);
  return mapCimaResultados(data, cn).slice(0, 10);
}

export async function searchVigila(qRaw: unknown, fetcher: typeof fetch = fetch): Promise<{ ok: true; q: string; mode: "name" | "cn"; results: VigilaSearchItem[] } | { ok: false; status: number; error: string }> {
  const q = normalizeVigilaSearchQuery(qRaw);
  if (q.length < 3) return { ok: false, status: 400, error: "Introduce al menos 3 caracteres" };
  try {
    if (isNumericCnQuery(q)) {
      const results = await searchVigilaByCn(q, fetcher);
      return { ok: true, q, mode: "cn", results };
    }
    const results = await searchVigilaByName(q, fetcher);
    return { ok: true, q, mode: "name", results };
  } catch {
    return { ok: false, status: 502, error: "No se pudo consultar CIMA en este momento. Inténtalo de nuevo." };
  }
}
