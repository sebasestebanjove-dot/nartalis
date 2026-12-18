"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Loader2, Shield } from "lucide-react";
import { getMedicamentoDetail, getSupplyStatusByCns } from "@/components/farma/api";
import type { Medicamento } from "@/components/farma/types";
import { getVigilaSupplyState, normalizeCnValue, normalizeNregistroValue, presentationBelongsToNregistro } from "@/lib/vigila-cn";
import type { SuggestionItem } from "./types";
import VigilaListPanel from "./VigilaListPanel";
import VigilaDetailPanel from "./VigilaDetailPanel";
import VigilaMobileNav from "./VigilaMobileNav";
import VigilaEmptyState from "./VigilaEmptyState";
import styles from "./vigila.module.css";

type Props = { initialCn?: string | null; initialNregistro?: string | null };

type SupplyView = {
  state: ReturnType<typeof getVigilaSupplyState> | { kind: "loading"; label: string; tone: "neutral" };
  syncedAt: string | null;
  problems: Array<{ finiFmt: string; ffinFmt: string; observ: string }>;
};

const emptySupply: SupplyView = { state: { kind: "loading", label: "Comprobando estado...", tone: "neutral" }, syncedAt: null, problems: [] };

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
  const [mobileTab, setMobileTab] = useState<"list" | "detail">("list");
  const [voiceSupported, setVoiceSupported] = useState(false);
  const [voiceActive, setVoiceActive] = useState(false);
  const [voiceMsg, setVoiceMsg] = useState<string | null>(null);
  const suggestTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suggestAbort = useRef<AbortController | null>(null);
  const recognitionRef = useRef<any>(null);
  const initDone = useRef(false);

  useEffect(() => {
    const w = window as any;
    setVoiceSupported(!!(w.SpeechRecognition || w.webkitSpeechRecognition));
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
          setError("El enlace no coincide con una presentación concreta. Busca el medicamento y selecciona su CN.");
          return;
        }
        setSelectedMed(med);
        setSelectedCn(cn);
        setQuery(med.nombre || "");
        setMobileTab("detail");
      } catch {
        setError("No se pudo cargar la presentación indicada. Puedes buscarla manualmente.");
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
          setSearchError(data?.error || "No se pudo completar la búsqueda.");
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
        setSearchError("No se pudo completar la búsqueda.");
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
      setSelectedCn(hintedValid || only);
      setMobileTab("detail");
    } catch {
      setError("No se pudo cargar el medicamento. Inténtalo de nuevo.");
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
    if (!Ctor) { setVoiceMsg("La voz no está disponible en este navegador. Puedes escribir el nombre del medicamento."); return; }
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
      rec.onerror = () => { setVoiceActive(false); setVoiceMsg("No se pudo usar el micrófono. Puedes escribir el nombre del medicamento."); };
      rec.onend = () => { setVoiceActive(false); };
      setVoiceActive(true);
      rec.start();
    } catch {
      setVoiceActive(false);
      setVoiceMsg("La voz no está disponible en este navegador. Puedes escribir el nombre del medicamento.");
    }
  };

  const stopVoice = () => { try { recognitionRef.current?.stop?.(); } catch {} setVoiceActive(false); };
  const onSelectPresentation = (cn: string) => { setSelectedCn(cn); setMobileTab("detail"); };

  return (
    <main className={styles.page}>
      <div className={styles.shell}>
        <header className={styles.header}>
          <div>
            <div className={styles.brandRow}><span className={styles.brandMark}>N</span><span className={styles.brandName}>Nartalis Vigila</span></div>
            <p className={styles.kicker}>Vigila</p>
            <h1 className={styles.h1}>Avisos si cambia el suministro de tu medicamento</h1>
            <p className={styles.lead}>Busca un medicamento, elige la presentación exacta (CN) y revisa su estado oficial de suministro AEMPS. Sin promesas de stock en farmacia.</p>
          </div>
          <div className={styles.trust}><Shield size={16} /> <span>Dato oficial AEMPS. No es consejo médico.</span></div>
        </header>

        <div className={styles.grid}>
          <section className={`${styles.panel} ${mobileTab === "detail" ? styles.mobileHidden : ""}`}>
            <p className={styles.panelTitle}>Buscar medicamento</p>
            <p className={styles.panelSub}>Elige la presentación exacta para consultar su estado oficial.</p>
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
            />
            <div className={styles.helperBox}>
              <p className={styles.helperTitle}>Antes de activar avisos</p>
              <ul className={styles.helperList}>
                <li>Selecciona la presentación exacta por CN.</li>
                <li>Comprobamos problemas de suministro comunicados por AEMPS/CIMA.</li>
                <li>Deja tu correo y confirma el aviso para esa presentación.</li>
              </ul>
            </div>
          </section>

          <section className={`${styles.panel} ${mobileTab === "list" ? styles.mobileHidden : ""}`}>
            {error && <div className={styles.errorBox} role="status"><AlertTriangle size={16} /><span>{error}</span></div>}
            {detailLoading && <div className={styles.loading}><Loader2 size={18} className={styles.spin} /><span>Cargando medicamento...</span></div>}
            {!detailLoading && !selectedMed && <VigilaEmptyState />}
            {!detailLoading && selectedMed && (
              <VigilaDetailPanel
                med={selectedMed}
                selectedCn={selectedCn}
                onSelectPresentation={onSelectPresentation}
                supply={supply}
              />
            )}
          </section>
        </div>
      </div>
      <VigilaMobileNav active={mobileTab} onChange={setMobileTab} hasSelection={!!selectedMed} />
    </main>
  );
}
