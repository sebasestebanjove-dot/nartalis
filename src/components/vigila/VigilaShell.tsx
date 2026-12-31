"use client";

import { useEffect, useRef, useState } from "react";
import HeaderAuthActions from '@/components/auth/HeaderAuthActions';
import Link from "next/link";
import { AlertTriangle, Bell, BriefcaseMedical, Home, Loader2, Lock, Ban, Search, ShieldCheck } from "lucide-react";
import { getMedicamentoDetail, getSupplyStatusByCns } from "@/components/farma/api";
import type { Medicamento } from "@/components/farma/types";
import { getVigilaSupplyState, normalizeCnValue, normalizeNregistroValue, presentationBelongsToNregistro } from "@/lib/vigila-cn";
import { normalizeMetricOriginFormat, readMetricOriginFromUrl, shouldEmitSearchExecutedMetric } from "@/lib/vigila-metrics";
import type { SuggestionItem } from "./types";
import VigilaListPanel from "./VigilaListPanel";
import VigilaDetailPanel from "./VigilaDetailPanel";
import VigilaMobileNav from "./VigilaMobileNav";
import VigilaEmptyState from "./VigilaEmptyState";
import styles from "./vigila.module.css";
import b from "../farma/busca.module.css";

type Props = { initialCn?: string | null; initialNregistro?: string | null };

type SupplyView = {
  state: ReturnType<typeof getVigilaSupplyState> | { kind: "loading"; label: string; tone: "neutral" };
  syncedAt: string | null;
  problems: Array<{ finiFmt: string; ffinFmt: string; observ: string }>;
};

const emptySupply: SupplyView = { state: { kind: "loading", label: "Comprobando estado...", tone: "neutral" }, syncedAt: null, problems: [] };
const ORIGIN_STORAGE_KEY = "nartalis_vigila_origen";

export default function VigilaShell({ initialCn = null, initialNregistro = null }: Props) {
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
  const [error, setError] = useState<string | null>(null);
  const [supply, setSupply] = useState<SupplyView>({ state: { kind: "unknown", label: "Estado no comprobable ahora", tone: "warn" }, syncedAt: null, problems: [] });
  const [manageOpen, setManageOpen] = useState(false);
  const [manageEmail, setManageEmail] = useState("");
  const [manageWebsite, setManageWebsite] = useState("");
  const [manageStatus, setManageStatus] = useState<"idle" | "loading" | "ok" | "error">("idle");
  const [manageMsg, setManageMsg] = useState<string | null>(null);
  const [mobileTab, setMobileTab] = useState<"list" | "detail">("list");
  const [voiceSupported, setVoiceSupported] = useState(false);
  const [voiceActive, setVoiceActive] = useState(false);
  const [voiceMsg, setVoiceMsg] = useState<string | null>(null);
  const [originCode, setOriginCode] = useState<string>("directo");
  const suggestTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suggestAbort = useRef<AbortController | null>(null);
  const recognitionRef = useRef<any>(null);
  const initDone = useRef(false);
  const pageViewSentRef = useRef(false);
  const lastSearchMetricRef = useRef<{ key: string; at: number } | null>(null);
  const detailRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const w = window as any;
    setVoiceSupported(!!(w.SpeechRecognition || w.webkitSpeechRecognition));
  }, []);

  useEffect(() => {
    if (pageViewSentRef.current) return;
    pageViewSentRef.current = true;
    const page = window.location.pathname === "/vigila" ? "/vigila" : "/";
    const env = { NEXT_PUBLIC_VIGILA_METRICS_ORIGIN_ALLOWLIST: process.env.NEXT_PUBLIC_VIGILA_METRICS_ORIGIN_ALLOWLIST } as unknown as NodeJS.ProcessEnv;
    const fromUrl = readMetricOriginFromUrl(window.location.href, env);
    let stored: string | null = null;
    try { stored = window.sessionStorage.getItem(ORIGIN_STORAGE_KEY); } catch {}
    const storedNorm = stored ? normalizeMetricOriginFormat(stored) : "directo";
    const nextOrigin = fromUrl.provided ? fromUrl.originCode : storedNorm;
    if (fromUrl.provided && !fromUrl.rawInvalid) {
      try { window.sessionStorage.setItem(ORIGIN_STORAGE_KEY, fromUrl.originCode); } catch {}
    }
    setOriginCode(nextOrigin);
    void fetch("/api/vigila/metrics", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ eventName: "page_view", page, origin: nextOrigin }),
      keepalive: true,
      cache: "no-store",
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (initDone.current) return;
    initDone.current = true;
    const cn = normalizeCnValue(initialCn);
    const nregistro = normalizeNregistroValue(initialNregistro);
    if (!cn || !nregistro) return;
    void (async () => {
      setDetailLoading(true);
      setError(null);
      try {
        const med = await getMedicamentoDetail(nregistro);
        if (!presentationBelongsToNregistro(med.presentaciones || [], cn)) {
          setError("El enlace no coincide con una presentaciÃ³n concreta. Busca el medicamento y selecciona su CN.");
          return;
        }
        setSelectedMed(med);
        setSelectedCn(cn); // precarga: no cuenta como selecciÃ³n usuario
        setQuery(med.nombre || "");
        setMobileTab("detail");
      } catch {
        setError("No se pudo cargar la presentaciÃ³n indicada. Puedes buscarla manualmente.");
      } finally {
        setDetailLoading(false);
      }
    })();
  }, [initialCn, initialNregistro]);

  useEffect(() => {
    if (!selectedCn) {
      setSupply({ state: { kind: "unknown", label: "Estado no comprobable ahora", tone: "warn" }, syncedAt: null, problems: [] });
      return;
    }
    const cn = selectedCn;
    let cancelled = false;
    setSupply(emptySupply);
    (async () => {
      try {
        const data = await getSupplyStatusByCns([cn]);
        if (cancelled) return;
        const problems = (data.results?.[cn] || []).map((p: any) => ({ finiFmt: p.finiFmt, ffinFmt: p.ffinFmt, observ: p.observ || "" }));
        setSupply({ state: getVigilaSupplyState({ ok: data.ok === true, stale: data.stale === true, syncedAt: data.syncedAt ?? null, problems }), syncedAt: data.syncedAt ?? null, problems });
      } catch {
        if (!cancelled) setSupply({ state: getVigilaSupplyState(null), syncedAt: null, problems: [] });
      }
    })();
    return () => { cancelled = true; };
  }, [selectedCn]);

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

  const emitMetric = (payload: Record<string, unknown>) => {
    void fetch("/api/vigila/metrics", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      keepalive: true,
      cache: "no-store",
    }).catch(() => {});
  };

  const runSearch = async (qRaw: string, opts?: { forceCima?: boolean }) => {
    const q = qRaw.trim();
    if (q.length < 3) {
      if (opts?.forceCima) setSearchError("Introduce al menos 3 caracteres.");
      return;
    }
    const searchMetric = shouldEmitSearchExecutedMetric({ query: q, nowMs: Date.now(), previous: lastSearchMetricRef.current });
    lastSearchMetricRef.current = searchMetric.next;
    if (searchMetric.emit) {
      emitMetric({ eventName: "search_executed", origin: originCode });
    }
    if (suggestAbort.current) { try { suggestAbort.current.abort(); } catch {} }
    const controller = new AbortController();
    suggestAbort.current = controller;
    setSuggestLoading(true);
    setSearchError(null);
    setSearchMsg(null);
    try {
      let list: SuggestionItem[] = [];
      let usedCima = false;
      if (!opts?.forceCima) {
        try {
          const r = await fetch(`/api/farma/suggest?q=${encodeURIComponent(q)}`, { signal: controller.signal });
          if (r.ok) {
            const data = await r.json();
            list = mapResults(data.resultados || []);
          }
        } catch {
          if (controller.signal.aborted) return;
        }
      }
      if (list.length === 0) {
        usedCima = true;
        const r = await fetch(`/api/vigila/search?q=${encodeURIComponent(q)}`, { signal: controller.signal });
        const data = await r.json().catch(() => null);
        if (controller.signal.aborted) return;
        if (!r.ok || !data?.ok) {
          setSuggestions([]);
          setSuggestOpen(false);
          setSearchError(data?.error || "No se pudo completar la b?squeda.");
          return;
        }
        list = mapResults(data.results || []);
        if (data.message) setSearchMsg(data.message);
      }
      if (controller.signal.aborted) return;
      setSuggestions(list);
      setSuggestOpen(true);
      setActiveIndex(-1);
      if (list.length === 0) setSearchMsg((m) => m || "No se encontraron medicamentos con ese nombre.");
      else if (usedCima) setSearchMsg(null);
    } catch {
      if (!controller.signal.aborted) {
        setSuggestions([]);
        setSuggestOpen(false);
        setSearchError("No se pudo completar la b?squeda.");
      }
    } finally {
      if (!controller.signal.aborted) setSuggestLoading(false);
    }
  };

  const onQueryChange = (v: string) => {
    setQuery(v);
    setError(null);
    setSearchError(null);
    setSearchMsg(null);
    if (suggestTimer.current) clearTimeout(suggestTimer.current);
    const t = v.trim();
    if (t.length < 3) { closeSuggest(); return; }
    suggestTimer.current = setTimeout(() => { void runSearch(t); }, 350);
  };

  const pickSuggestion = async (item: SuggestionItem) => {
    closeSuggest();
    setQuery(item.nombre);
    setError(null);
    setDetailLoading(true);
    try {
      const med = await getMedicamentoDetail(item.registro);
      setSelectedMed(med);
      const only = (med.presentaciones || []).length === 1 ? normalizeCnValue(med.presentaciones?.[0]?.cn) : null;
      const hinted = item.cn ? normalizeCnValue(item.cn) : null;
      const hintedValid = hinted && presentationBelongsToNregistro(med.presentaciones || [], hinted) ? hinted : null;
      const nextCn = hintedValid || only;
      setSelectedCn((prev) => {
        if (nextCn && nextCn !== prev) emitMetric({ eventName: "cn_selected", cn: nextCn, origin: originCode });
        return nextCn;
      });
      setMobileTab("detail");
      requestAnimationFrame(() => { detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); });
    } catch {
      setError("No se pudo cargar el medicamento. Int?ntalo de nuevo.");
    } finally {
      setDetailLoading(false);
    }
  };

  const onInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" && suggestions.length > 0) { e.preventDefault(); setSuggestOpen(true); setActiveIndex((i) => (i + 1) % suggestions.length); return; }
    if (e.key === "ArrowUp" && suggestions.length > 0) { e.preventDefault(); setSuggestOpen(true); setActiveIndex((i) => (i <= 0 ? suggestions.length - 1 : i - 1)); return; }
    if (e.key === "Escape") { closeSuggest(); return; }
    if (e.key === "Enter") {
      e.preventDefault();
      if (suggestOpen && activeIndex >= 0 && activeIndex < suggestions.length) { void pickSuggestion(suggestions[activeIndex]); return; }
      if (suggestions.length > 0) { void pickSuggestion(suggestions[0]); return; }
      void runSearch(query, { forceCima: true });
    }
  };

  const startVoice = () => {
    setVoiceMsg(null);
    const w = window as any;
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) { setVoiceMsg("La voz no est? disponible en este navegador. Puedes escribir el nombre del medicamento."); return; }
    try {
      const rec = new Ctor();
      recognitionRef.current = rec;
      rec.lang = "es-ES";
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (ev: any) => {
        const text = ev?.results?.[0]?.[0]?.transcript || "";
        if (text) { setQuery(text); void runSearch(text, { forceCima: true }); }
      };
      rec.onerror = () => { setVoiceActive(false); setVoiceMsg("No se pudo usar el micr?fono. Puedes escribir el nombre del medicamento."); };
      rec.onend = () => { setVoiceActive(false); };
      setVoiceActive(true);
      rec.start();
    } catch {
      setVoiceActive(false);
      setVoiceMsg("La voz no est? disponible en este navegador. Puedes escribir el nombre del medicamento.");
    }
  };

  const stopVoice = () => { try { recognitionRef.current?.stop?.(); } catch {} setVoiceActive(false); };
  const onSelectPresentation = (cn: string) => {
    if (cn === selectedCn) {
      setMobileTab("detail");
      return;
    }
    setSelectedCn(cn);
    emitMetric({ eventName: "cn_selected", cn, origin: originCode });
    setMobileTab("detail");
  };

  const onExampleSearch = (q: string) => {
    setQuery(q);
    void runSearch(q, { forceCima: true });
  };

  return (
    <main className={b.shell}>
      <header className={b.topbar}>
        <Link href="/" className={b.brand}><span className={b.brandMark} />Nartalis</Link>
        <nav className={b.nav} aria-label="Navegaci?n principal">
          <Link href="/">Inicio</Link>
          <Link href="/buscar">Busca</Link>
          <Link className={b.active} href="/vigila">Vigila</Link>
          <Link href="/protege">Protege</Link>
          <Link href="/politica-de-privacidad">Privacidad</Link>
          <HeaderAuthActions loginClassName={b.access} />
        </nav>
      </header>

      <section className={`${b.hero} vigila-hero`} style={{ gridTemplateColumns: "1fr", textAlign: "center" }}>
        <div style={{ minWidth: 0, width: "100%", display: "flex", flexDirection: "column", alignItems: "center" }}>
          <span className={b.kicker} style={{ marginLeft: "auto", marginRight: "auto" }}><Bell size={16}/> VIGILA</span>
          <h1 style={{ fontFamily: "Georgia, serif", fontSize: "72px", lineHeight: .95, letterSpacing: "-.05em", margin: "16px 0 10px", color: "#064e3b" }}>Avisos de suministro</h1>
          <p style={{ margin: "0 0 18px", fontSize: 24, color: "#14532d", lineHeight: 1.4, maxWidth: 760 }}>
            Te avisamos solo si cambia el estado de suministro de tu medicamento
          </p>
          <div style={{ width: "100%", maxWidth: 760, textAlign: "left" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 10, flexWrap: "wrap" }}>
              <p className={styles.microcopy} style={{ margin: 0 }}>Â¿Ya tienes avisos? Gestiona tus avisos en Nartalis-Vigila.</p>
              <button
                type="button"
                className={styles.ctaBtn}
                style={{ width: "auto", minHeight: 46, padding: "10px 20px", fontSize: 15, display: "inline-flex", alignItems: "center", justifyContent: "center", whiteSpace: "nowrap" }}
                onClick={() => { setManageOpen((v) => !v); setManageMsg(null); }}
              >
                Mis avisos
              </button>
            </div>
            {manageOpen && (
              <div className={styles.panel} style={{ width: "100%", margin: "0 0 14px", textAlign: "left" }}>
                <p className={styles.kicker}>Mis avisos</p>
                <h2 className={styles.h3} style={{ marginBottom: 8 }}>Recibir enlace seguro</h2>
                <p className={styles.ctaText} style={{ marginBottom: 12 }}>Te enviaremos un enlace para gestionar tus avisos si este correo tiene avisos en Nartalis-Vigila.</p>
                <form className={styles.ctaBox} style={{ gap: 12 }} onSubmit={async (e) => {
                  e.preventDefault();
                  if (manageStatus === "loading") return;
                  setManageStatus("loading");
                  setManageMsg(null);
                  try {
                    const res = await fetch("/api/vigila/manage/request-link", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ email: manageEmail, website: manageWebsite }),
                      cache: "no-store",
                    });
                    const data = await res.json().catch(() => null);
                    if (res.ok && data?.ok) {
                      setManageStatus("ok");
                      setManageMsg(typeof data.message === "string" ? data.message : "Si el correo tiene avisos en Nartalis-Vigila, recibirÃ¡s un enlace para gestionarlos.");
                      setManageEmail("");
                      setManageWebsite("");
                      return;
                    }
                    setManageStatus("error");
                    setManageMsg(typeof data?.message === "string" ? data.message : "No se ha podido procesar la solicitud ahora mismo.");
                  } catch {
                    setManageStatus("error");
                    setManageMsg("No se ha podido procesar la solicitud ahora mismo.");
                  }
                }}>
                  <label className={styles.fieldLabel} htmlFor="vigila-manage-email">Correo electrÃ³nico</label>
                  <input id="vigila-manage-email" type="email" inputMode="email" autoComplete="email" className={styles.emailInput} value={manageEmail} onChange={(e) => setManageEmail(e.target.value)} placeholder="tu@correo.com" required maxLength={254} />
                  <div className={styles.hpField} aria-hidden="true">
                    <label htmlFor="vigila-manage-website-link">Web</label>
                    <input id="vigila-manage-website-link" tabIndex={-1} autoComplete="off" value={manageWebsite} onChange={(e) => setManageWebsite(e.target.value)} />
                  </div>
                  <button type="submit" className={styles.ctaBtn} style={{ marginTop: 4 }} disabled={manageStatus === "loading" || !manageEmail}>
                    {manageStatus === "loading" ? "Enviando..." : "Enviar enlace seguro"}
                  </button>
                  {manageMsg ? <p className={styles.voiceFallback} role="status" style={{ marginTop: 2 }}>{manageMsg}</p> : null}
                </form>
              </div>
            )}
            <VigilaListPanel
              query={query}
              onQueryChange={onQueryChange}
              onInputKeyDown={onInputKeyDown}
              onSubmitSearch={() => { void runSearch(query, { forceCima: true }); }}
              suggestions={suggestions}
              suggestOpen={suggestOpen}
              suggestLoading={suggestLoading}
              activeIndex={activeIndex}
              onPickSuggestion={(item) => { void pickSuggestion(item); }}
              onFocus={() => { if (suggestions.length > 0) setSuggestOpen(true); }}
              voiceSupported={voiceSupported}
              voiceActive={voiceActive}
              onVoiceStart={startVoice}
              onVoiceStop={stopVoice}
              voiceMsg={voiceMsg}
              searchMsg={searchMsg}
              searchError={searchError}
              onExampleSearch={onExampleSearch}
            />
          </div>
        </div>
      </section>

      <div className={b.trust}><span><ShieldCheck size={16}/> Datos oficiales AEMPS/CIMA</span><span><Ban size={16}/> No prometemos stock en farmacia</span><span><Lock size={16}/> Baja en un clic</span></div>

      <div ref={detailRef} id="vigila-estado" style={{ maxWidth: 1240, margin: "24px auto 0", width: "100%" }}>
        <section className={styles.panel}>
          {error && <div className={styles.errorBox} role="status"><AlertTriangle size={16} /><span>{error}</span></div>}
          {detailLoading && <div className={styles.loading}><Loader2 size={18} className={styles.spin} /><span>Cargando medicamento...</span></div>}
          {!detailLoading && !selectedMed && <VigilaEmptyState onOpenManage={() => { setManageOpen(true); setManageMsg(null); requestAnimationFrame(() => { document.getElementById("vigila-manage-email")?.scrollIntoView({ behavior: "smooth", block: "center" }); }); }} />}
          {!detailLoading && selectedMed && (
            <VigilaDetailPanel
              med={selectedMed}
              selectedCn={selectedCn}
              onSelectPresentation={onSelectPresentation}
              supply={supply}
              originCode={originCode}
            />
          )}
        </section>
      </div>

      <p className={b.notice}>Nartalis no sustituye la consulta a ningÃºn mÃ©dico ni farmacÃ©utico.</p>

      {process.env.NEXT_PUBLIC_VIGILA_PREVIEW_ADMIN === "1" && (
        <div style={{ marginTop: 16, textAlign: "center" }}>
          <a href="/admin?tab=vigila" style={{ fontSize: 12, color: "#6B7280", textDecoration: "underline" }}>Admin</a>
        </div>
      )}

      <VigilaMobileNav />

      <style>{`
        @media (max-width: 820px) {
          .vigila-hero { grid-template-columns: minmax(0,1fr) !important; }
          .vigila-hero-art { height: 170px !important; margin-top: 10px !important; }
        }
      `}</style>
    </main>
  );
}

