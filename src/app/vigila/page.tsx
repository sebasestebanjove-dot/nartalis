import type { Metadata } from "next";
import VigilaShell from "@/components/vigila/VigilaShell";
import { parseVigilaSelection } from "@/lib/vigila-cn";

export const metadata: Metadata = {
  title: "Vigila tu medicamento | Nartalis",
  description: "Consulta el estado oficial de suministro de la AEMPS por presentación (CN) y revisa si hay avisos disponibles.",
  robots: { index: true, follow: true },
  alternates: { canonical: "https://nartalis.com/vigila" },
};

type Props = { searchParams: Promise<{ cn?: string | string[]; nregistro?: string | string[] }> };

export default async function VigilaPage({ searchParams }: Props) {
  const sp = await searchParams;
  const sel = parseVigilaSelection(sp);
  return <VigilaShell initialCn={sel.cn} initialNregistro={sel.nregistro} />;
}
