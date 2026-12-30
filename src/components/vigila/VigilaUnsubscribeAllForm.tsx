"use client";

import { useState } from "react";
import styles from "./vigila.module.css";

type Props = {
  token: string | null;
};

export default function VigilaUnsubscribeAllForm({ token }: Props) {
  const [status, setStatus] = useState<"idle" | "loading" | "ok" | "error">("idle");
  const [message, setMessage] = useState<string>("");

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!token || status === "loading" || status === "ok") return;
    setStatus("loading");
    setMessage("");
    try {
      const res = await fetch("/api/vigila/unsubscribe-all", {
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
    return <p className={styles.voiceFallback} role="status">Este enlace no es válido. Usa el enlace de un correo de Vigila o escribe a privacidad@nartalis.com.</p>;
  }

  return (
    <form onSubmit={onSubmit} className={styles.ctaBox}>
      <p className={styles.ctaText}>
        Si confirmas la baja total, dejarás de recibir todos los avisos de Nartalis-Vigila asociados a este correo.
      </p>
      <button type="submit" className={styles.ctaBtn} disabled={status === "loading" || status === "ok"}>
        {status === "loading" ? "Dando de baja..." : "Dar de baja total en Nartalis-Vigila"}
      </button>
      {message ? <p className={styles.voiceFallback} role="status" style={{ marginTop: 10 }}>{message}</p> : null}
    </form>
  );
}
