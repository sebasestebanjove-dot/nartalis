"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Info } from "lucide-react";
import { CookiePreferencesButton } from "@/components/analytics/ConsentProvider";

const linkStyle: React.CSSProperties = {
  color: "#A1A1AA", textDecoration: "none", fontSize: 13, fontWeight: 500,
  padding: "0.75rem 0", display: "inline-block", minHeight: 44,
  lineHeight: "44px",
};

const buttonLinkStyle: React.CSSProperties = {
  ...linkStyle,
  background: "none",
  border: "none",
  cursor: "pointer",
  font: "inherit",
};

export default function FarmaFooter() {
  const pathname = usePathname();
  if (pathname === "/" || pathname.startsWith("/buscar")) return null;

  return (
    <footer style={{
      background: "#18181B", borderTop: "1px solid rgba(255,255,255,0.06)",
      padding: "1.5rem 1rem",
    }}>
      <div style={{
        maxWidth: 1024, margin: "0 auto", width: "100%",
        display: "flex", flexDirection: "column", alignItems: "center",
        textAlign: "center",
      }}>
        <div style={{
          width: "100%", display: "flex", alignItems: "flex-start",
          justifyContent: "center", gap: "0.4rem",
          padding: "0.6rem 0.75rem", borderRadius: 10,
          background: "rgba(255,255,255,0.03)",
          border: "1px solid rgba(255,255,255,0.05)",
          marginBottom: "1.25rem",
        }}>
          <Info size={14} style={{ flexShrink: 0, marginTop: 2, color: "#71717A" }} />
          <p style={{
            margin: 0, fontSize: 12, color: "#71717A", lineHeight: 1.5,
          }}>
            Esta plataforma es un buscador informativo basado en datos oficiales de la{" "}
            <strong style={{ color: "#A1A1AA", fontWeight: 600 }}>AEMPS</strong> (CIMA)
            y <strong style={{ color: "#A1A1AA", fontWeight: 600 }}>no sustituye</strong> el
            consejo, diagn��stico o tratamiento mǸdico profesional.
          </p>
        </div>

        <nav style={{
          display: "flex", flexWrap: "wrap", gap: "1.5rem",
          justifyContent: "center", marginBottom: "1rem",
        }}>
          <Link href="/politica-de-privacidad" style={linkStyle}>Pol��tica de Privacidad</Link>
          <Link href="/politica-de-cookies" style={linkStyle}>Pol��tica de cookies</Link>
          <CookiePreferencesButton style={buttonLinkStyle} />
          <Link href="/privacidad/derechos" style={linkStyle}>Privacidad y derechos</Link>
          <Link href="/terminos-y-condiciones" style={linkStyle}>TǸrminos y Condiciones</Link>
          <Link href="/aviso-legal" style={linkStyle}>Aviso Legal</Link>
          <Link href="/buscar" style={linkStyle}>Buscar medicamentos</Link>
          <Link href="/medicamentos" style={linkStyle}>Medicamentos</Link>
          <Link href="/principios-activos" style={linkStyle}>Principios activos</Link>
          <Link href="/atc" style={linkStyle}>Clasificaci��n ATC</Link>
          <Link href="/suministro" style={linkStyle}>Problemas de suministro</Link>
          <Link href="/vigila" style={linkStyle}>Vigila</Link>
          <Link href="/preguntas-frecuentes" style={linkStyle}>Preguntas Frecuentes</Link>
          <Link href="/metodologia" style={linkStyle}>Metodolog��a</Link>
        </nav>

        <p style={{
          margin: 0, textAlign: "center", fontSize: 11, color: "#52525B",
        }}>
&copy; 2026 Nartalis. Datos procedentes de la{" "}
           <a href="https://cima.aemps.es" target="_blank" rel="noopener noreferrer"
              style={{ color: "#71717A", textDecoration: "underline" }}>
             AEMPS
           </a>.
        </p>
      </div>
    </footer>
  );
}
