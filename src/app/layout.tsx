import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import FarmaFooter from "@/components/farma/FarmaFooter";
import AnalyticsGate from "@/components/analytics/AnalyticsGate";
import { ConsentProvider } from "@/components/analytics/ConsentProvider";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://nartalis.com"),
  title: "Nartalis - Información oficial de medicamentos | AEMPS",
  description: "Consulta información oficial de medicamentos basada en datos de la AEMPS. Busca medicamentos, consulta prospectos y encuentra información clara y fiable en Nartalis.",
  verification: {
    other: {
      "msvalidate.01": "0DEB555E1CED3C693A55801D0E572754",
    },
  },
  openGraph: {
    siteName: 'Nartalis',
    locale: 'es_ES',
    type: 'website',
    images: [
      {
        url: '/logos/logo_ok_2026.png',
        width: 1254,
        height: 1254,
        alt: 'Nartalis',
      },
    ],
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="es"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <ConsentProvider>
          <AnalyticsGate />
          {children}
          <FarmaFooter />
        </ConsentProvider>
      </body>
    </html>
  );
}
