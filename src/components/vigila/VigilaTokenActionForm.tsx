"use client";

import { useState } from "react";
import styles from "./vigila.module.css";

type Props = {
  token: string | null;
  action: "confirm" | "unsubscribe";
};

function safeManageUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim();
  if (!v) return null;
  if (v.startsWith("https://")) return v;
  if (v.startsWith("http://localhost:3011/")) return v;
  return null;
}

export default function VigilaTokenActionForm({ token, action }: Props) {
  const [status, setStatus] = useState<"idle" | "loading" | "ok" | "error">("idle");
  const [message, setMessage] = useState<string>("");
  const [manageUrl, setManageUrl] = useState<string | null>(null);

  const endpoint = action === "confirm" ? "/api/vigila/confirm" : "/api/vigila/unsubscribe";
  const label = action === "confirm" ? "Confirmar aviso" : "Dar de baja en Nartalis-Vigila";
  const pendingLabel = action === "confirm" ? "Confirmando..." : "Dando de baja...";

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!token || status === "loading" || status === "ok") return;
    setStatus("loading");
    setMessage("");
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
        cache: "no-store",
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        setStatus("ok");
        setMessage(typeof data.message === "string" ? data.message : "Solicitud procesada.");
        setManageUrl(safeManageUrl(data.manageUrl));
        return;
      }
      setStatus("error");
      setMessage(typeof data?.message === "string" ? data.message : "No se ha podido procesar la solicitud.");
    } catch {
      setStatus("error");
      setMessage("No se ha podido procesar la solicitud. Int?ntalo de nuevo.");
    }
  }

  if (!token) {
    return <p className={styles.voiceFallback} role="status">Este enlace no es v?lido. Solicita un nuevo aviso desde Nartalis-Vigila.</p>;
  }

  return (
    <form onSubmit={onSubmit} className={styles.ctaBox}>
      <p className={styles.ctaText}>
        {action === "confirm"
          ? "Confirma que quieres recibir este aviso por correo. Solo lo usaremos para avisarte si cambia el estado oficial de suministro AEMPS/CIMA de esta presentaci?n."
          : "Si confirmas la baja, dejar?s de recibir avisos por correo para esta presentaci?n."}
      </p>
      <button type="submit" className={styles.ctaBtn} disabled={status === "loading" || status === "ok"}>
        {status === "loading" ? pendingLabel : label}
      </button>
      {message ? <p className={styles.voiceFallback} role="status" style={{ marginTop: 10 }}>{message}</p> : null}
      {status === "ok" ? (
        <div className={styles.docLinks} style={{ marginTop: 14 }}>
          <a className={styles.docLink} href="/">Volver a Nartalis</a>
          {manageUrl ? (
            <a className={styles.docLink} href={manageUrl}>Gestionar mis avisos en Nartalis-Vigila</a>
          ) : (
            <a className={styles.docLink} href="/vigila">Volver a Nartalis-Vigila</a>
          )}
        </div>
      ) : null}
    </form>
  );
}
