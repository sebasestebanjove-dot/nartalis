import type { Medicamento } from "@/components/farma/types";

export type VigilaSelection = {
  cn: string;
  nregistro: string;
  nombre: string;
  presentacionNombre: string;
  receta: boolean | null;
  comercializado: boolean | null;
};

export type SuggestionItem = { nombre: string; registro: string; cn?: string };

export function selectionFromMedicamento(med: Medicamento, cn: string): VigilaSelection | null {
  const match = (med.presentaciones || []).find((p) => (p.cn || "").trim() === cn);
  if (!match) return null;
  return {
    cn,
    nregistro: med.registro,
    nombre: med.nombre,
    presentacionNombre: match.nombre || med.nombre,
    receta: med.receta ?? null,
    comercializado: typeof match.comerc === "boolean" ? match.comerc : null,
  };
}
