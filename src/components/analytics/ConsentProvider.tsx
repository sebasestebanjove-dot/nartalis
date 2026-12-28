"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  clearAnalyticsCookiesInBrowser,
  isSensitiveAnalyticsPath,
  readConsentCookieInBrowser,
  writeConsentCookieInBrowser,
  type ConsentChoice,
  type ConsentState,
} from "../../lib/consent";

type ConsentContextValue = {
  consent: ConsentState;
  isSensitivePath: boolean;
  accept: () => void;
  reject: () => void;
  openPreferences: () => void;
  closePreferences: () => void;
  preferencesOpen: boolean;
};

const ConsentContext = createContext<ConsentContextValue | null>(null);

export function useConsent(): ConsentContextValue {
  const ctx = useContext(ConsentContext);
  if (!ctx) throw new Error("useConsent must be used within ConsentProvider");
  return ctx;
}

const emptySubscribe = () => () => {};

const overlayStyle: React.CSSProperties = {
  position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", zIndex: 10000,
  display: "flex", alignItems: "flex-end", justifyContent: "center", padding: "1rem",
};
const panelStyle: React.CSSProperties = {
  width: "min(720px, 100%)", background: "#18181B", color: "#EDEDED",
  border: "1px solid rgba(255,255,255,0.08)", borderRadius: 16, padding: "1.25rem",
  boxShadow: "0 20px 60px rgba(0,0,0,0.35)",
};
const titleStyle: React.CSSProperties = { margin: 0, fontSize: 18, fontWeight: 700, color: "#EDEDED" };
const textStyle: React.CSSProperties = { margin: "0.75rem 0 0", fontSize: 14, lineHeight: 1.6, color: "#D4D4D8" };
const smallStyle: React.CSSProperties = { margin: "0.75rem 0 0", fontSize: 12, lineHeight: 1.6, color: "#A1A1AA" };
const linkStyle: React.CSSProperties = { color: "#93C5FD", textDecoration: "underline" };
const btnRowStyle: React.CSSProperties = { display: "flex", gap: "0.75rem", marginTop: "1rem", flexWrap: "wrap" };
const btnBase: React.CSSProperties = {
  minHeight: 44, padding: "0.75rem 1rem", borderRadius: 10, fontSize: 14, fontWeight: 600,
  cursor: "pointer", border: "1px solid transparent", flex: "1 1 180px",
};
const btnSecondary: React.CSSProperties = { ...btnBase, background: "transparent", color: "#EDEDED", borderColor: "rgba(255,255,255,0.22)" };
const btnPrimary: React.CSSProperties = { ...btnBase, background: "#EDEDED", color: "#18181B" };
const prefBackdrop: React.CSSProperties = {
  position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 10001,
  display: "flex", alignItems: "center", justifyContent: "center", padding: "1rem",
};
const prefPanel: React.CSSProperties = {
  width: "min(680px, 100%)", maxHeight: "calc(100vh - 2rem)", overflowY: "auto",
  background: "#18181B", color: "#EDEDED", border: "1px solid rgba(255,255,255,0.08)",
  borderRadius: 16, padding: "1.25rem", boxShadow: "0 20px 60px rgba(0,0,0,0.35)",
};
const sectionStyle: React.CSSProperties = { marginTop: "1rem", paddingTop: "1rem", borderTop: "1px solid rgba(255,255,255,0.08)" };

export function ConsentProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "";
  const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const [consent, setConsent] = useState<ConsentState>("unknown");
  const [preferencesOpen, setPreferencesOpen] = useState(false);

  useEffect(() => {
    if (!preferencesOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setPreferencesOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [preferencesOpen]);

  useEffect(() => {
    function onOpen() { setPreferencesOpen(true); }
    window.addEventListener("nartalis:open-cookie-preferences", onOpen as EventListener);
    return () => window.removeEventListener("nartalis:open-cookie-preferences", onOpen as EventListener);
  }, []);

  const applyChoice = useCallback((choice: ConsentChoice) => {
    writeConsentCookieInBrowser(choice);
    setConsent(choice);
    if (choice === "rejected") {
      clearAnalyticsCookiesInBrowser();
    }
  }, []);

  const accept = useCallback(() => { applyChoice("accepted"); setPreferencesOpen(false); }, [applyChoice]);
  const reject = useCallback(() => { applyChoice("rejected"); setPreferencesOpen(false); }, [applyChoice]);
  const openPreferences = useCallback(() => setPreferencesOpen(true), []);
  const closePreferences = useCallback(() => setPreferencesOpen(false), []);

  const storedConsent = useMemo<ConsentState>(() => (mounted ? readConsentCookieInBrowser() : "unknown"), [mounted]);
  const effectiveConsent: ConsentState = consent === "unknown" ? storedConsent : consent;
  const isSensitivePath = isSensitiveAnalyticsPath(pathname);
  const showBanner = mounted && effectiveConsent === "unknown" && !isSensitivePath;

  const value = useMemo<ConsentContextValue>(() => ({
    consent: effectiveConsent, isSensitivePath, accept, reject, openPreferences, closePreferences, preferencesOpen,
  }), [effectiveConsent, isSensitivePath, accept, reject, openPreferences, closePreferences, preferencesOpen]);

  return (
    <ConsentContext.Provider value={value}>
      {children}

      {showBanner && (
        <div style={overlayStyle} role="dialog" aria-modal="false" aria-label="Cookies y analítica">
          <div style={panelStyle}>
            <p style={titleStyle}>Cookies y analítica</p>
            <p style={textStyle}>
              Usamos cookies necesarias para que Nartalis funcione. También podemos usar analítica opcional
              (Google Analytics y Vercel Analytics) para entender el uso del sitio y mejorarlo. Solo se cargarán si aceptas.
              Puedes rechazar o cambiar tu elección cuando quieras.
            </p>
            <p style={smallStyle}>
              En /vigila, /login, /registro, /espacio y /admin no cargamos analítica.{" "}
              <button type="button" onClick={openPreferences} style={{ ...linkStyle, background: "none", border: 0, padding: 0, cursor: "pointer", font: "inherit" }}>
                Configurar preferencias
              </button>
              {" · "}
              <Link href="/politica-de-cookies" style={linkStyle}>Política de cookies</Link>
            </p>
            <div style={btnRowStyle}>
              <button type="button" onClick={reject} style={btnSecondary}>Rechazar</button>
              <button type="button" onClick={accept} style={btnPrimary}>Aceptar analítica</button>
            </div>
          </div>
        </div>
      )}

      {mounted && preferencesOpen && (
        <div style={prefBackdrop} role="dialog" aria-modal="true" aria-label="Preferencias de cookies" onClick={(e) => { if (e.target === e.currentTarget) closePreferences(); }}>
          <div style={prefPanel}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: "1rem", alignItems: "flex-start" }}>
              <p style={titleStyle}>Preferencias de cookies</p>
              <button type="button" onClick={closePreferences} aria-label="Cerrar preferencias" style={{ ...btnSecondary, flex: "0 0 auto", minHeight: 44, padding: "0.5rem 0.75rem" }}>Cerrar</button>
            </div>
            <p style={textStyle}>Puedes cambiar o retirar tu consentimiento en cualquier momento desde este panel.</p>

            <div style={sectionStyle}>
              <p style={{ margin: 0, fontSize: 15, fontWeight: 700, color: "#EDEDED" }}>Necesarias (siempre activas)</p>
              <p style={smallStyle}>Permiten funciones básicas como iniciar sesión y mantener la seguridad del servicio (por ejemplo, la cookie de sesión de Nartalis).</p>
            </div>

            <div style={sectionStyle}>
              <p style={{ margin: 0, fontSize: 15, fontWeight: 700, color: "#EDEDED" }}>Analítica opcional (desactivada por defecto)</p>
              <p style={smallStyle}>
                Google Analytics 4 y Vercel Analytics. Si las aceptas, se cargarán solo en páginas públicas no excluidas y podrán usarse cookies/identificadores de medición.
                La medición propia de uso de Nartalis también queda activada solo con esta aceptación.
              </p>
              <p style={smallStyle}>Estado actual: <strong style={{ color: "#EDEDED" }}>{effectiveConsent === "accepted" ? "Aceptada" : effectiveConsent === "rejected" ? "Rechazada" : "Sin decidir"}</strong></p>
            </div>

            <p style={smallStyle}>
              <Link href="/politica-de-cookies" style={linkStyle} onClick={closePreferences}>Ver política de cookies</Link>
            </p>

            <div style={btnRowStyle}>
              <button type="button" onClick={reject} style={btnSecondary}>Rechazar analítica</button>
              <button type="button" onClick={accept} style={btnPrimary}>Aceptar analítica</button>
            </div>
          </div>
        </div>
      )}
    </ConsentContext.Provider>
  );
}

export function CookiePreferencesButton({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return (
    <button
      type="button"
      className={className}
      style={style}
      onClick={() => window.dispatchEvent(new Event("nartalis:open-cookie-preferences"))}
    >
      Preferencias de cookies
    </button>
  );
}
