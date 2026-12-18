"use client";

import { useState } from "react";
import styles from "./vigila.module.css";

type Props = {
  token: string | null;
  action: "confirm" | "unsubscribe";
};

export default function VigilaTokenActionForm({ token, action }: Props) {
  const [status, setStatus] = useState<"idle" | "loading" | "ok" | "error">("idle");
  const [message, setMessage] = useState<string>("");

  const endpoint = action === "confirm" ? "/api/vigila/confirm" : "/api/vigila/unsubscribe";
  const label = action === "confirm" ? "Confirmar aviso" : "Dar de baja este aviso";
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
        return;
      }
      setStatus("error");
      setMessage(typeof data?.message === "string" ? data.message : "No se ha podido procesar la solicitud.");
    } catch {
      setStatus("error");
      setMessage("No se ha podido procesar la solicitud. Inténtalo de nuevo.");
    }
  }

  if (!token) {
    return <p className={styles.voiceFallback} role="status">Este enlace no es válido. Solicita un nuevo aviso desde Nartalis Vigila.</p>;
  }

  return (
    <form onSubmit={onSubmit} className={styles.ctaBox}>
      <p className={styles.ctaText}>
        {action === "confirm"
          ? "Confirma que quieres recibir este aviso por correo. Solo lo usaremos para avisarte si cambia el estado oficial de suministro AEMPS/CIMA de esta presentación."
          : "Si confirmas la baja, dejarás de recibir avisos por correo para esta presentación."}
      </p>
      <button type="submit" className={styles.ctaBtn} disabled={status === "loading" || status === "ok"}>
        {status === "loading" ? pendingLabel : label}
      </button>
      {message ? <p className={styles.voiceFallback} role="status" style={{ marginTop: 10 }}>{message}</p> : null}
    </form>
  );
}
