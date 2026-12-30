"use client";

import { ShieldCheck, Ban, Mail, Search, ListChecks, Bell } from "lucide-react";

type Props = { onOpenManage?: () => void };

export default function VigilaEmptyState({ onOpenManage }: Props) {
  const card = { background: "#fff", border: "1px solid #D8E3DD", borderRadius: 24, padding: 22, boxShadow: "0 10px 28px rgba(6,78,59,.08)" } as const;
  const icon = { width: 44, height: 44, borderRadius: 999, background: "#E6F4F1", color: "#0F766E", display: "grid", placeItems: "center", marginBottom: 14 } as const;
  const stepIcon = { width: 46, height: 46, borderRadius: 14, background: "#ECFDF5", color: "#065F46", display: "grid", placeItems: "center", flex: "0 0 auto" } as const;
  return (
    <div style={{ display: "grid", gap: 20 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 16 }} className="vigila-empty-cards">
        <article style={card}>
          <div style={icon}><ShieldCheck size={22} /></div>
          <h3 style={{ margin: "0 0 8px", color: "#064e3b", fontSize: 22, lineHeight: 1.2 }}>Datos oficiales AEMPS/CIMA</h3>
          <p style={{ margin: 0, color: "#4B5F5D", lineHeight: 1.6 }}>Consultamos el estado oficial comunicado para la presentación exacta.</p>
        </article>
        <article style={card}>
          <div style={icon}><Ban size={22} /></div>
          <h3 style={{ margin: "0 0 8px", color: "#064e3b", fontSize: 22, lineHeight: 1.2 }}>No prometemos stock</h3>
          <p style={{ margin: 0, color: "#4B5F5D", lineHeight: 1.6 }}>El aviso informa de cambios oficiales. No garantiza disponibilidad en farmacia.</p>
        </article>
        <article style={card}>
          <div style={icon}><Mail size={22} /></div>
          <h3 style={{ margin: "0 0 8px", color: "#064e3b", fontSize: 22, lineHeight: 1.2 }}>Sin cuenta, solo correo</h3>
          <p style={{ margin: 0, color: "#4B5F5D", lineHeight: 1.6 }}>Dejas tu correo, confirmas y te das de baja en un clic cuando quieras.</p>
        </article>
      </div>

            <div className="vigila-how-grid" style={{ display: "grid", gridTemplateColumns: "minmax(0,1.5fr) minmax(0,1fr)", gap: 16, alignItems: "stretch" }}>
        <div style={{ ...card, padding: 24 }}>
          <h3 style={{ margin: "0 0 18px", color: "#064e3b", fontSize: 28, lineHeight: 1.2 }}>¿Cómo funciona?</h3>
          <div style={{ display: "grid", gap: 18 }}>
            <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
              <div style={stepIcon}><Search size={22} /></div>
              <div><div style={{ color: "#065F46", fontWeight: 800, fontSize: 13, marginBottom: 4 }}>1</div><div style={{ color: "#064e3b", fontWeight: 800, fontSize: 20 }}>Busca</div><div style={{ color: "#4B5F5D", lineHeight: 1.6 }}>Escribe el nombre del medicamento o su CN.</div></div>
            </div>
            <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
              <div style={stepIcon}><ListChecks size={22} /></div>
              <div><div style={{ color: "#065F46", fontWeight: 800, fontSize: 13, marginBottom: 4 }}>2</div><div style={{ color: "#064e3b", fontWeight: 800, fontSize: 20 }}>Elige la presentación</div><div style={{ color: "#4B5F5D", lineHeight: 1.6 }}>Selecciona la presentación exacta (CN) que usas.</div></div>
            </div>
            <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
              <div style={stepIcon}><Bell size={22} /></div>
              <div><div style={{ color: "#065F46", fontWeight: 800, fontSize: 13, marginBottom: 4 }}>3</div><div style={{ color: "#064e3b", fontWeight: 800, fontSize: 20 }}>Activa tu aviso</div><div style={{ color: "#4B5F5D", lineHeight: 1.6 }}>Te avisamos solo si cambia el estado oficial de suministro.</div></div>
            </div>
          </div>
        </div>

        <aside style={{ ...card, padding: 24, background: "#F7FBFA", display: "flex", flexDirection: "column", justifyContent: "center" }}>
          <div style={{ ...icon, marginBottom: 16 }}><Mail size={22} /></div>
          <h3 style={{ margin: "0 0 10px", color: "#064e3b", fontSize: 28, lineHeight: 1.2 }}>¿Ya tienes avisos?</h3>
          <p style={{ margin: "0 0 18px", color: "#4B5F5D", lineHeight: 1.7, fontSize: 16 }}>
            Gestiona tus avisos en Nartalis-Vigila. Te enviaremos un enlace seguro a tu correo.
          </p>
          {onOpenManage ? (
            <button
              type="button"
              onClick={onOpenManage}
              style={{ background: "#1f6f63", color: "#FFFFFF", border: "none", borderRadius: 999, minHeight: 48, padding: "12px 22px", fontSize: 16, fontWeight: 700, cursor: "pointer", alignSelf: "flex-start" }}
            >
              Mis avisos
            </button>
          ) : null}
        </aside>
      </div>
      <style>{`@media(max-width:900px){.vigila-empty-cards{grid-template-columns:1fr!important}.vigila-how-grid{grid-template-columns:1fr!important}}`}</style>
    </div>
  );
}
