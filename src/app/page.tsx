import type { Metadata } from "next";
import { getNartalisSession, toPublicUser } from "@/lib/auth";
import NartalisHome from "@/components/home/NartalisHome";

export const metadata: Metadata = {
  title: "Nartalis - Tus medicamentos, claros y vigilados",
  description:
    "Busca prospectos oficiales, vigila el suministro de tus medicamentos y guarda tu botiquín personal. Información basada en datos oficiales de la AEMPS (CIMA).",
  robots: { index: true, follow: true },
  alternates: { canonical: "https://nartalis.com/" },
  openGraph: {
    type: "website",
    siteName: "Nartalis",
    locale: "es_ES",
    url: "https://nartalis.com/",
    title: "Nartalis - Tus medicamentos, claros y vigilados",
    description:
      "Busca prospectos oficiales, vigila el suministro de tus medicamentos y guarda tu botiquín personal. Información basada en datos oficiales de la AEMPS (CIMA).",
    images: [{ url: "/logos/logo_ok_2026.png", width: 1254, height: 1254, alt: "Nartalis" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Nartalis - Tus medicamentos, claros y vigilados",
    description:
      "Busca prospectos oficiales, vigila el suministro de tus medicamentos y guarda tu botiquín personal.",
  },
};

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getNartalisSession();
  return <NartalisHome user={user ? toPublicUser(user) : null} />;
}
