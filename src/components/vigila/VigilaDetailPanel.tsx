"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, Clock3, XCircle } from "lucide-react";
import type { Medicamento } from "@/components/farma/types";
import type { getVigilaSupplyState } from "@/lib/vigila-cn";
import { formatSyncedAtMadrid } from "@/lib/suministro";
import { makeSlug } from "@/lib/slug";
import styles from "./vigila.module.css";

type SupplyView = {
  state: ReturnType<typeof getVigilaSupplyState> | { kind: "loading"; label: string; tone: "neutral" };
  syncedAt: string | null;
  problems: Array<{ finiFmt: string; ffinFmt: string; observ: string }>;
};

const CONSENT_TEXT = "Quiero recibir un correo de Nartalis si cambia el estado oficial de suministro AEMPS/CIMA de esta presentaci&oacute;n. Puedo darme de baja en cualquier momento.";

export default function VigilaDetailPanel({ med, selectedCn, onSelectPresentation, supply, originCode = "directo" }: {
  med: Medicamento;
  selectedCn: string | null;
  onSelectPresentation: (cn: string) => void;
  supply: SupplyView;
  originCode?: string;
}) {
  const pres = med.presentaciones || [];
  const selected = pres.find((p) => p.cn === selectedCn) || null;
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState("");
  const [submitStatus, setSubmitStatus] = useState<"idle" | "loading" | "ok" | "error">("idle");
  const [submitMsg, setSubmitMsg] = useState("");

  const comerc = selected?.comerc;
  const canSubscribe = comerc === true;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedCn || !canSubscribe || submitStatus === "loading") return;
    setSubmitStatus("loading");
    setSubmitMsg("");
    try {
      const res = await fetch("/api/vigila/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cn: selectedCn, nregistro: med.registro, email, consent, website, origin: originCode }),
        cache: "no-store",
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        setSubmitStatus("ok");
        setSubmitMsg(typeof data.message === "string" ? data.message : "Si la solicitud es v?lida, recibir?s un correo para confirmar el aviso.");
        setEmail("");
        setConsent(false);
        setWebsite("");
        return;
      }
      setSubmitStatus("error");
      setSubmitMsg(typeof data?.message === "string" ? data.message : "No se ha podido procesar la solicitud ahora mismo.");
    } catch {
      setSubmitStatus("error");
      setSubmitMsg("No se ha podido procesar la solicitud ahora mismo. Int?ntalo de nuevo.");
    }
  }

  return (
    <div className={styles.grid} style={{ alignItems: "start" }}>
      <section className={styles.panel}>
        <p className={styles.kicker}>Medicamento seleccionado</p>
        <h2 className={styles.title}>{med.nombre}</h2>
        <p className={styles.meta}>
          {selected ? selected.nombre : "Selecciona una presentaci&oacute;n concreta"}
          {selectedCn ? ` ? CN ${selectedCn}` : ""} ? Fuente AEMPS/CIMA
        </p>

        <div className={styles.section}>
          <div className={styles.sectionHead}>
            <h3 className={styles.h3}>1. Elige la presentaci&oacute;n exacta</h3>
            <span className={styles.badge}>{pres.length} presentaci&oacute;n{pres.length === 1 ? "" : "es"}</span>
          </div>
          <p className={styles.help}>El aviso se configura por CN (C&oacute;digo Nacional). Selecciona la presentaci&oacute;n concreta que usas.</p>
          <div className={styles.presList}>
            {pres.length === 0 && <p className={styles.muted}>No hay presentaciones con CN disponibles para este medicamento.</p>}
            {pres.map((p) => {
              const active = selectedCn === p.cn;
              return (
                <label key={p.cn} className={`${styles.presItem} ${active ? styles.presItemActive : ""}`}>
                  <input
                    type="radio"
                    name="vigila-cn"
                    checked={active}
                    onChange={() => { onSelectPresentation(p.cn); setSubmitStatus("idle"); setSubmitMsg(""); }}
                    className={styles.radio}
                    aria-label={`Seleccionar CN ${p.cn}`}
                  />
                  <div style={{ minWidth: 0 }}>
                    <div className={styles.presName}>{p.nombre || "Presentaci?n"}</div>
                    <div className={styles.presCn}>CN: <strong className={styles.presCnStrong}>{p.cn}</strong>{p.comerc === false ? <span className={styles.presMuted}> ? no comercializada</span> : null}</div>
                  </div>
                </label>
              );
            })}
          </div>
        </div>

        <div className={styles.section}>
          <div className={styles.sectionHead}>
            <h3 className={styles.h3}>2. Estado de suministro</h3>
          </div>
          {!selectedCn ? (
            <div className={styles.stateBoxNeutral}>
              <p className={styles.stateLabel}>Selecciona una presentaci&oacute;n para consultar su estado.</p>
              <p className={styles.stateSub}>Cuando elijas un CN, consultaremos el estado oficial comunicado por AEMPS/CIMA.</p>
            </div>
          ) : (
            <div className={`${styles.stateBox} ${supply.state.tone === "danger" ? styles.stateDanger : supply.state.tone === "ok" ? styles.stateOk : styles.stateWarn}`}>
              <div className={styles.stateRow}>
                <StateIcon kind={supply.state.kind} />
                <div>
                  <p className={styles.stateLabel}>{supply.state.label}</p>
                  <p className={styles.stateSub}>
                    {supply.state.kind === "problem"
                      ? "La AEMPS comunica un problema de suministro activo para este CN. No indica stock en una farmacia concreta."
                      : supply.state.kind === "clear"
                      ? "No hay incidencia activa conocida en la AEMPS para este CN ahora mismo."
                      : supply.state.kind === "stale"
                      ? "No se pudo actualizar ahora. Si no hay confirmaci?n reciente, no afirmamos que no haya problema."
                      : supply.state.kind === "unknown"
                      ? "No se pudo comprobar el estado ahora mismo. No afirmamos que no haya problemas."
                      : "Consultando fuente oficial AEMPS/CIMA..."}
                  </p>
                </div>
              </div>
              {supply.syncedAt && <p className={styles.sync}>&Uacute;ltima sincronizaci&oacute;n: {formatSyncedAtMadrid(supply.syncedAt) || supply.syncedAt}</p>}
              {supply.problems.length > 0 && (
                <div className={styles.problemList}>
                  {supply.problems.map((p, i) => (
                    <div key={i} className={styles.problemItem}>
                      <div className={styles.problemDates}>Inicio: {p.finiFmt} ? Fin previsto: {p.ffinFmt}</div>
                      {p.observ ? <div className={styles.problemObs}>{p.observ}</div> : null}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className={styles.keyGrid}>
            <div className={styles.keyItem}><span className={styles.keyLabel}>Presentaci?n</span><span className={styles.keyValue}>{selected?.nombre || "Selecciona un CN"}</span></div>
            <div className={styles.keyItem}><span className={styles.keyLabel}>CN</span><span className={styles.keyValue}>{selectedCn || "?"}</span></div>
            <div className={styles.keyItem}><span className={styles.keyLabel}>Laboratorio</span><span className={styles.keyValue}>{med.laboratorio || "No disponible"}</span></div>
            <div className={styles.keyItem}><span className={styles.keyLabel}>Fuente</span><span className={styles.keyValue}>AEMPS/CIMA</span></div>
          </div>

          <p className={styles.source}>Fuente: AEMPS/CIMA. Informaci?n orientativa. Consulta con tu farmac&eacute;utico o profesional sanitario.</p>
        </div>
      </section>

      <section className={styles.panel}>
        <div className={styles.sectionHead}>
          <h3 className={styles.h3}>Activa tu aviso</h3>
        </div>

        {!selectedCn ? (
          <div className={styles.ctaBox}>
            <p className={styles.ctaText}>Selecciona primero una presentaci&oacute;n concreta (CN) para preparar el aviso.</p>
          </div>
        ) : !canSubscribe ? (
          <div className={styles.stateBoxNeutral}>
            <p className={styles.stateLabel}>
              {comerc === false
                ? "Esta presentaci&oacute;n no est? comercializada."
                : "Estado de comercializaci?n no comprobable para esta presentaci&oacute;n."}
            </p>
            <p className={styles.stateSub}>
              {comerc === false
                ? "No se pueden activar avisos por correo. Elige otra presentaci&oacute;n."
                : "No se pueden activar avisos por correo ahora."}
            </p>
          </div>
        ) : (
          <form className={styles.ctaBox} onSubmit={onSubmit}>
            <p className={styles.ctaText}>Te avisaremos solo si cambia el estado oficial de suministro AEMPS/CIMA de esta presentaci&oacute;n. No garantiza stock en farmacia ni recomienda sustituciones.</p>
            <label className={styles.fieldLabel} htmlFor="vigila-email">Correo electr&oacute;nico</label>
            <input
              id="vigila-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              className={styles.emailInput}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="tu@correo.com"
              required
              maxLength={254}
            />
            <label className={styles.checkRow}>
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} required />
              <span>{CONSENT_TEXT}</span>
            </label>
            <div className={styles.hpField} aria-hidden="true">
              <label htmlFor="vigila-website">Web</label>
              <input id="vigila-website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
            </div>
            <button type="submit" className={styles.ctaBtn} disabled={submitStatus === "loading" || !consent || !email}>
              {submitStatus === "loading" ? "Enviando..." : "Activar aviso"}
            </button>
            {submitMsg ? <p className={styles.voiceFallback} role="status" style={{ marginTop: 10 }}>{submitMsg}</p> : null}
          </form>
        )}

        <div className={styles.docLinks} style={{ marginTop: 16 }}>
          <a className={styles.docLink} href={`/prospectos/${makeSlug(med.nombre, med.registro)}?source=vigila`}>Ver ficha</a>
          {med.prospectoUrl && <a className={styles.docLink} href={med.prospectoUrl} target="_blank" rel="noreferrer">Ver prospecto</a>}
          {med.fichaTecnicaUrl && <a className={styles.docLink} href={med.fichaTecnicaUrl} target="_blank" rel="noreferrer">Ver ficha t&eacute;cnica</a>}
        </div>

        <div className={styles.disclaimer}>Nartalis no conoce existencias de farmacias concretas ni recomienda sustituciones. Esta informaci&oacute;n no sustituye el consejo de tu farmac&eacute;utico o m&eacute;dico.</div>
      </section>
    </div>
  );
}

function StateIcon({ kind }: { kind: string }) {
  if (kind === "problem") return <XCircle size={20} color="#C2410C" />;
  if (kind === "clear") return <CheckCircle2 size={20} color="#0F766E" />;
  if (kind === "stale") return <Clock3 size={20} color="#B45309" />;
  if (kind === "unknown") return <AlertTriangle size={20} color="#B45309" />;
  return <Clock3 size={20} color="#6B7280" />;
}
