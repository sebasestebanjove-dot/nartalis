"use client";

import { useEffect, useRef, useState } from "react";
import { getMedicamentoDetail } from "@/components/farma/api";
import type { Medicamento } from "@/components/farma/types";
import { buildVigilaHref } from "@/lib/vigila-cn";
import type { SuggestionItem } from "./types";
import VigilaListPanel from "./VigilaListPanel";
import styles from "./vigila.module.css";

type ManageSub = {
  id: string;
  cn: string;
  nregistro: string;
  medName: string;
  presentationName: string;
  labName: string | null;
  status: "pending_confirmation" | "active" | "unsubscribed";
  confirmedAt: string | null;
  createdAt: string;
};

type ListResponse = { ok: true; emailMasked: string; emailConfirmedAt: string | null; subscriptions: ManageSub[] };

const CONSENT_TEXT = "Quiero recibir un correo de Nartalis si cambia el estado oficial de suministro AEMPS/CIMA de esta presentación. Puedo darme de baja en cualquier momento.";

export default function VigilaManageAlerts({ token }: { token: string | null }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<ListResponse | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [busyAll, setBusyAll] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  // add another
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<SuggestionItem[]>([]);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [suggestLoading, setSuggestLoading] = useState(false);
  const [searchMsg, setSearchMsg] = useState<string | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [detailLoading, setDetailLoading] = useState(false);
  const [selectedMed, setSelectedMed] = useState<Medicamento | null>(null);
  const [selectedCn, setSelectedCn] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState("");
  const [addStatus, setAddStatus] = useState<"idle" | "loading" | "ok" | "error">("idle");
  const [addMsg, setAddMsg] = useState<string | null>(null);
  const [voiceSupported, setVoiceSupported] = useState(false);
  const [voiceActive, setVoiceActive] = useState(false);
  const [voiceMsg, setVoiceMsg] = useState<string | null>(null);
  const suggestTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suggestAbort = useRef<AbortController | null>(null);
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    const w = window as any;
    setVoiceSupported(!!(w.SpeechRecognition || w.webkitSpeechRecognition));
  }, []);

  async function load() {
    if (!token) { setError("Este enlace no es válido o ha caducado."); setLoading(false); return; }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/vigila/manage/list", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
        cache: "no-store",
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.ok) {
        setError(typeof body?.message === "string" ? body.message : "Este enlace no es válido o ha caducado.");
        setData(null);
        return;
      }
      setData(body as ListResponse);
    } catch {
      setError("No se ha podido cargar la información ahora mismo.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, [token]);

  async function onUnsubscribe(subscriptionId: string) {
    if (!token || busyId || busyAll) return;
    setBusyId(subscriptionId);
    setMsg(null);
    try {
      const res = await fetch("/api/vigila/manage/unsubscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, subscriptionId }),
        cache: "no-store",
      });
      const body = await res.json().catch(() => null);
      setMsg(typeof body?.message === "string" ? body.message : "Solicitud procesada.");
      await load();
    } catch {
      setMsg("No se ha podido procesar la solicitud ahora mismo.");
    } finally {
      setBusyId(null);
    }
  }

  async function onUnsubscribeAll() {
    if (!token || busyId || busyAll) return;
    setBusyAll(true);
    setMsg(null);
    try {
      const res = await fetch("/api/vigila/manage/unsubscribe-all", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
        cache: "no-store",
      });
      const body = await res.json().catch(() => null);
      setMsg(typeof body?.message === "string" ? body.message : "Solicitud procesada.");
      await load();
    } catch {
      setMsg("No se ha podido procesar la solicitud ahora mismo.");
    } finally {
      setBusyAll(false);
    }
  }

  const closeSuggest = () => {
    if (suggestAbort.current) { try { suggestAbort.current.abort(); } catch {} suggestAbort.current = null; }
    setSuggestions([]);
    setSuggestOpen(false);
    setActiveIndex(-1);
  };

  const mapResults = (rows: any[]): SuggestionItem[] =>
    (rows || []).map((r: any) => ({ nombre: String(r.nombre || ""), registro: String(r.registro || r.nregistro || ""), cn: r.cn ? String(r.cn) : undefined }))
      .filter((r) => r.nombre && r.registro)
      .slice(0, 10);

  const runSearch = async (qRaw: string, opts?: { forceCima?: boolean }) => {
    const q = qRaw.trim();
    if (q.length < 3) {
      if (opts?.forceCima) setSearchError("Introduce al menos 3 caracteres.");
      return;
    }
    if (suggestAbort.current) { try { suggestAbort.current.abort(); } catch {} }
    const controller = new AbortController();
    suggestAbort.current = controller;
    setSuggestLoading(true);
    setSearchError(null);
    setSearchMsg(null);
    try {
      let list: SuggestionItem[] = [];
      if (!opts?.forceCima) {
        try {
          const r = await fetch(`/api/farma/suggest?q=${encodeURIComponent(q)}`, { signal: controller.signal });
          if (r.ok) { const data = await r.json(); list = mapResults(data.resultados || []); }
        } catch { if (controller.signal.aborted) return; }
      }
      if (list.length === 0) {
        const r = await fetch(`/api/vigila/search?q=${encodeURIComponent(q)}`, { signal: controller.signal });
        const d = await r.json().catch(() => null);
        if (controller.signal.aborted) return;
        if (!r.ok || !d?.ok) { setSuggestions([]); setSuggestOpen(false); setSearchError(d?.error || "No se pudo completar la b?squeda."); return; }
        list = mapResults(d.results || []);
        if (d.message) setSearchMsg(d.message);
      }
      if (controller.signal.aborted) return;
      setSuggestions(list);
      setSuggestOpen(true);
      setActiveIndex(-1);
      if (list.length === 0) setSearchMsg((m) => m || "No se encontraron medicamentos con ese nombre.");
    } catch {
      if (!controller.signal.aborted) { setSuggestions([]); setSuggestOpen(false); setSearchError("No se pudo completar la b?squeda."); }
    } finally {
      if (!controller.signal.aborted) setSuggestLoading(false);
    }
  };

  const onQueryChange = (v: string) => {
    setQuery(v);
    setSearchError(null);
    setSearchMsg(null);
    if (suggestTimer.current) clearTimeout(suggestTimer.current);
    if (v.trim().length < 3) { closeSuggest(); return; }
    suggestTimer.current = setTimeout(() => { void runSearch(v); }, 260);
  };

  const selectSuggestion = async (item: SuggestionItem) => {
    setQuery(item.nombre);
    closeSuggest();
    setDetailLoading(true);
    setAddMsg(null);
    setAddStatus("idle");
    try {
      const med = await getMedicamentoDetail(item.registro);
      setSelectedMed(med);
      setSelectedCn(med.presentaciones?.[0]?.cn || item.cn || null);
      setConsent(false);
      setWebsite("");
    } catch {
      setSearchError("No se pudo cargar el medicamento seleccionado.");
    } finally {
      setDetailLoading(false);
    }
  };

  const onInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") { e.preventDefault(); closeSuggest(); return; }
    if (!suggestOpen || suggestions.length === 0) { if (e.key === "Enter") { e.preventDefault(); void runSearch(query, { forceCima: true }); } return; }
    if (e.key === "ArrowDown") { e.preventDefault(); setActiveIndex((p) => (p + 1) % suggestions.length); return; }
    if (e.key === "ArrowUp") { e.preventDefault(); setActiveIndex((p) => (p <= 0 ? suggestions.length - 1 : p - 1)); return; }
    if (e.key === "Enter") { e.preventDefault(); const picked = activeIndex >= 0 ? suggestions[activeIndex] : suggestions[0]; if (picked) void selectSuggestion(picked); }
  };

  const startVoice = () => {
    const w = window as any;
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) { setVoiceMsg("La voz no est? disponible en este navegador. Puedes escribir el nombre del medicamento."); return; }
    try {
      if (recognitionRef.current) { try { recognitionRef.current.stop(); } catch {} recognitionRef.current = null; }
      const rec = new Ctor();
      recognitionRef.current = rec;
      rec.lang = "es-ES"; rec.interimResults = false; rec.maxAlternatives = 1;
      setVoiceMsg(null); setVoiceActive(true);
      rec.onresult = (ev: any) => { const t = ev?.results?.[0]?.[0]?.transcript ? String(ev.results[0][0].transcript) : ""; if (t) { setQuery(t); void runSearch(t, { forceCima: true }); } };
      rec.onerror = () => { setVoiceActive(false); setVoiceMsg("No se pudo usar la voz. Puedes escribir el nombre del medicamento."); };
      rec.onend = () => setVoiceActive(false);
      rec.start();
    } catch { setVoiceActive(false); setVoiceMsg("La voz no est? disponible en este navegador. Puedes escribir el nombre del medicamento."); }
  };
  const stopVoice = () => { try { recognitionRef.current?.stop?.(); } catch {} setVoiceActive(false); };

  async function onAddSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!token || !selectedMed || !selectedCn || !consent || addStatus === "loading") return;
    setAddStatus("loading");
    setAddMsg(null);
    try {
      const res = await fetch("/api/vigila/manage/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, cn: selectedCn, nregistro: selectedMed.registro, consent, website }),
        cache: "no-store",
      });
      const body = await res.json().catch(() => null);
      if (res.ok && body?.ok) {
        const alreadyActive = body?.status === "already_active";
        setAddStatus("ok");
        setAddMsg(typeof body.message === "string" ? body.message : "Aviso activado para esta presentaci?n.");
        if (!alreadyActive) {
          setSelectedMed(null);
          setSelectedCn(null);
          setConsent(false);
          setWebsite("");
          setQuery("");
          await load();
        }
        return;
      }
      setAddStatus("error");
      setAddMsg(typeof body?.message === "string" ? body.message : "No se ha podido activar el aviso ahora mismo.");
    } catch {
      setAddStatus("error");
      setAddMsg("No se ha podido activar el aviso ahora mismo.");
    }
  }

  if (loading) return <p className={styles.voiceFallback} role="status">Cargando tus avisos...</p>;
  if (error) return <p className={styles.voiceFallback} role="status">{error}</p>;

  const subs = data?.subscriptions || [];
  const selectedPres = selectedMed?.presentaciones?.find((p) => p.cn === selectedCn) || null;
  const canAdd = !!selectedMed && !!selectedCn && selectedPres?.comerc === true;

  return (
    <div>
      <div className={styles.sectionHead}>
        <p className={styles.meta} style={{ margin: 0 }}>Correo: <strong>{data?.emailMasked || "?"}</strong></p>
      </div>

      {msg ? <p className={styles.voiceFallback} role="status" style={{ marginBottom: 12 }}>{msg}</p> : null}

      <div className={styles.section}>
        <div className={styles.sectionHead}>
          <h2 className={styles.h3}>Tus avisos</h2>
          <span className={styles.badge}>{subs.length} aviso{subs.length === 1 ? "" : "s"}</span>
        </div>

        {subs.length === 0 ? (
          <div className={styles.stateBoxNeutral}>
            <p className={styles.stateLabel}>No tienes avisos activos o pendientes.</p>
            <p className={styles.stateSub}>Puedes a?adir un medicamento desde esta misma p?gina.</p>
          </div>
        ) : (
          <div className={styles.presList}>
            {subs.map((s) => (
              <div key={s.id} className={styles.presItem} style={{ alignItems: "flex-start" }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className={styles.presName}>{s.medName}</div>
                  <div className={styles.presCn}>{s.presentationName}</div>
                  <div className={styles.presCn}>CN: <strong className={styles.presCnStrong}>{s.cn}</strong>{s.labName ? ` ? ${s.labName}` : ""}</div>
                  <div className={styles.presCn}>
                    Estado: <strong className={styles.presCnStrong}>{s.status === "active" ? "Activo" : "Pendiente de confirmaci?n"}</strong>
                  </div>
                  <div className={styles.docLinks} style={{ marginTop: 8 }}>
                    <a className={styles.docLink} href={buildVigilaHref({ cn: s.cn, nregistro: s.nregistro })}>Ver en Nartalis-Vigila</a>
                  </div>
                </div>
                <button
                  type="button"
                  className={styles.ctaBtn}
                  style={{ width: "auto", minHeight: 40, padding: "8px 14px", fontSize: 14, flex: "0 0 auto" }}
                  disabled={busyId === s.id || busyAll}
                  onClick={() => void onUnsubscribe(s.id)}
                >
                  {busyId === s.id ? "Dando de baja..." : "Dar de baja en Nartalis-Vigila"}
                </button>
              </div>
            ))}
          </div>
        )}

        {subs.length > 0 && (
          <div style={{ marginTop: 14 }}>
            <button type="button" className={styles.docLink} disabled={busyAll || !!busyId} onClick={() => void onUnsubscribeAll()}>
              {busyAll ? "Dando de baja..." : "Dar de baja total en Nartalis-Vigila"}
            </button>
          </div>
        )}
      </div>

      <div className={styles.section}>
        <div className={styles.sectionHead}>
          <h2 className={styles.h3}>Añadir otro medicamento</h2>
        </div>
        <p className={styles.help}>Busca un medicamento, elige la presentación exacta (CN) y confirma el consentimiento para activar el aviso.</p>

        <VigilaListPanel
          query={query}
          onQueryChange={onQueryChange}
          onInputKeyDown={onInputKeyDown}
          onSubmitSearch={() => void runSearch(query, { forceCima: true })}
          suggestions={suggestions}
          suggestOpen={suggestOpen}
          suggestLoading={suggestLoading}
          activeIndex={activeIndex}
          onPickSuggestion={(item) => void selectSuggestion(item)}
          onFocus={() => { if (suggestions.length > 0) setSuggestOpen(true); }}
          voiceSupported={voiceSupported}
          voiceActive={voiceActive}
          onVoiceStart={startVoice}
          onVoiceStop={stopVoice}
          voiceMsg={voiceMsg}
          searchMsg={searchMsg}
          searchError={searchError}
          onExampleSearch={(q) => void runSearch(q, { forceCima: true })}
        />

        {detailLoading && <p className={styles.voiceFallback} role="status" style={{ marginTop: 12 }}>Cargando medicamento...</p>}

        {selectedMed && (
          <form className={styles.ctaBox} style={{ marginTop: 16 }} onSubmit={onAddSubmit}>
            <p className={styles.kicker}>Medicamento seleccionado</p>
            <p className={styles.title} style={{ fontSize: 28, marginBottom: 8 }}>{selectedMed.nombre}</p>
            <div className={styles.presList} style={{ marginBottom: 14 }}>
              {(selectedMed.presentaciones || []).map((p) => {
                const active = selectedCn === p.cn;
                return (
                  <label key={p.cn} className={`${styles.presItem} ${active ? styles.presItemActive : ""}`}>
                    <input type="radio" name="vigila-manage-cn" checked={active} onChange={() => { setSelectedCn(p.cn); setAddStatus("idle"); setAddMsg(null); }} className={styles.radio} aria-label={`Seleccionar CN ${p.cn}`} />
                    <div style={{ minWidth: 0 }}>
                      <div className={styles.presName}>{p.nombre || "Presentaci?n"}</div>
                      <div className={styles.presCn}>CN: <strong className={styles.presCnStrong}>{p.cn}</strong>{p.comerc === false ? <span className={styles.presMuted}> ? no comercializada</span> : null}</div>
                    </div>
                  </label>
                );
              })}
            </div>

            {!selectedCn ? (
              <p className={styles.ctaText}>Selecciona una presentación concreta (CN).</p>
            ) : !canAdd ? (
              <p className={styles.ctaText}>Esta presentación no admite avisos por correo.</p>
            ) : (
              <>
                <p className={styles.ctaText}>Te avisaremos solo si cambia el estado oficial de suministro AEMPS/CIMA de esta presentación. No garantiza stock en farmacia ni recomienda sustituciones.</p>
                <label className={styles.checkRow}>
                  <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} required />
                  <span>{CONSENT_TEXT}</span>
                </label>
                <div className={styles.hpField} aria-hidden="true">
                  <label htmlFor="vigila-manage-website">Web</label>
                  <input id="vigila-manage-website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
                </div>
                <button type="submit" className={styles.ctaBtn} disabled={addStatus === "loading" || !consent}>
                  {addStatus === "loading" ? "Activando..." : "Activar aviso"}
                </button>
              </>
            )}
            {addMsg ? (
              <p
                className={`${styles.stateBox} ${addMsg.includes("ya est? en tu seguimiento") ? styles.stateWarn : (addStatus === "error" ? styles.stateDanger : styles.stateOk)}`}
                role="status"
                style={{ marginTop: 10, padding: "12px 14px" }}
              >
                {addMsg}
              </p>
            ) : null}
          </form>
        )}
      </div>

      <div className={styles.disclaimer}>
        Nartalis no conoce existencias de farmacias concretas ni recomienda sustituciones. Esta información no sustituye el consejo de tu farmacéutico o médico.
      </div>
    </div>
  );
}
