export const CN_RE = /^\d{4,10}$/;

export function normalizeCnValue(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const cn = String(value).trim().replace(/\s+/g, "");
  if (!CN_RE.test(cn)) return null;
  return cn;
}

export function normalizeNregistroValue(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const nregistro = String(value).trim();
  if (!/^\d+$/.test(nregistro)) return null;
  return nregistro;
}

export function parseVigilaSelection(searchParams: { cn?: string | string[]; nregistro?: string | string[] }): {
  cn: string | null;
  nregistro: string | null;
} {
  const rawCn = Array.isArray(searchParams.cn) ? searchParams.cn[0] : searchParams.cn;
  const rawNregistro = Array.isArray(searchParams.nregistro) ? searchParams.nregistro[0] : searchParams.nregistro;
  return {
    cn: normalizeCnValue(rawCn),
    nregistro: normalizeNregistroValue(rawNregistro),
  };
}

export function buildVigilaHref(selection: { cn: string; nregistro: string }): string {
  const params = new URLSearchParams({ cn: selection.cn, nregistro: selection.nregistro });
  return `/vigila?${params.toString()}`;
}

export function presentationBelongsToNregistro(
  presentations: Array<{ cn?: unknown }> | undefined,
  cn: string,
): boolean {
  const normalizedCn = normalizeCnValue(cn);
  if (!normalizedCn) return false;
  return (presentations || []).some((p) => normalizeCnValue(p.cn) === normalizedCn);
}

export type VigilaSupplyState =
  | { kind: "loading"; label: string; tone: "neutral" }
  | { kind: "problem"; label: string; tone: "danger" }
  | { kind: "clear"; label: string; tone: "ok" }
  | { kind: "stale"; label: string; tone: "warn" }
  | { kind: "unknown"; label: string; tone: "warn" };

export function getVigilaSupplyState(input: {
  ok: boolean;
  stale: boolean;
  syncedAt: string | null;
  problems: unknown[];
} | null): VigilaSupplyState {
  if (!input) return { kind: "unknown", label: "Estado no comprobable ahora", tone: "warn" };
  if (!input.ok) return { kind: "unknown", label: "Estado no comprobable ahora", tone: "warn" };
  if (Array.isArray(input.problems) && input.problems.length > 0) {
    return { kind: "problem", label: "Problema de suministro activo", tone: "danger" };
  }
  if (input.stale) return { kind: "stale", label: "Actualización pendiente", tone: "warn" };
  return { kind: "clear", label: "Sin incidencia activa conocida", tone: "ok" };
}
