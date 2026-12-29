"use client";

import { Loader2, Mic, MicOff, Search } from "lucide-react";
import type { SuggestionItem } from "./types";

type Props = {
  query: string;
  onQueryChange: (v: string) => void;
  onInputKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  onSubmitSearch: () => void;
  suggestions: SuggestionItem[];
  suggestOpen: boolean;
  suggestLoading: boolean;
  activeIndex: number;
  onPickSuggestion: (s: SuggestionItem) => void;
  onFocus: () => void;
  voiceSupported: boolean;
  voiceActive: boolean;
  onVoiceStart: () => void;
  onVoiceStop: () => void;
  voiceMsg: string | null;
  searchMsg: string | null;
  searchError: string | null;
  onExampleSearch?: (q: string) => void;
};

export default function VigilaListPanel(props: Props) {
  const { query, onQueryChange, onInputKeyDown, onSubmitSearch, suggestions, suggestOpen, suggestLoading, activeIndex, onPickSuggestion, onFocus, voiceSupported, voiceActive, onVoiceStart, onVoiceStop, voiceMsg, searchMsg, searchError, onExampleSearch } = props;
  const runExample = (q: string) => {
    onQueryChange(q);
    if (onExampleSearch) onExampleSearch(q);
    else onSubmitSearch();
  };
  return (
    <div style={{ width: "100%" }}>
      <div style={{ position: "relative", width: "100%" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, background: "#fff", border: "1px solid #D8E3DD", borderRadius: 999, padding: "6px 8px 6px 18px", boxShadow: "0 8px 24px rgba(6,78,59,.08)", minHeight: 62 }}>
          <Search size={20} color="#6B7C78" />
          <input
            id="vigila-search"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            onKeyDown={onInputKeyDown}
            onFocus={onFocus}
            placeholder="Nombre o CN"
            autoComplete="off"
            aria-label="Buscar medicamento por nombre o CN"
            aria-expanded={suggestOpen}
            aria-controls="vigila-suggest-list"
            aria-autocomplete="list"
            role="combobox"
            style={{ flex: 1, minWidth: 0, border: "none", outline: "none", background: "transparent", fontSize: 18, color: "#064e3b", padding: "10px 0" }}
          />
          {suggestLoading && <Loader2 size={18} className="vigila-spin" color="#0F766E" aria-hidden="true" />}
          <button
            type="button"
            onClick={voiceActive ? onVoiceStop : onVoiceStart}
            aria-label={voiceActive ? "Detener voz" : "Buscar por voz"}
            title="Micr?fono"
            style={{ width: 40, height: 40, borderRadius: 999, border: "none", background: "transparent", color: voiceActive ? "#DC2626" : (voiceSupported ? "#2f7d72" : "#94A3B8"), display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flex: "0 0 auto", padding: 0 }}
          >
            {voiceActive ? <MicOff size={20} /> : <Mic size={20} />}
          </button>
          <button
            type="button"
            onClick={onSubmitSearch}
            aria-label="Buscar"
            style={{ background: "#1f6f63", color: "#FFFFFF", border: "none", borderRadius: 999, minWidth: 112, height: 46, padding: "0 22px", fontSize: 16, fontWeight: 700, display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flex: "0 0 auto" }}
          >
            Buscar
          </button>
        </div>

        {suggestOpen && suggestions.length > 0 && (
          <ul id="vigila-suggest-list" role="listbox" style={{ position: "absolute", top: "calc(100% + 8px)", left: 0, right: 0, margin: 0, padding: 6, listStyle: "none", background: "#fff", border: "1px solid #D8E3DD", borderRadius: 16, boxShadow: "0 16px 36px rgba(6,78,59,.12)", zIndex: 40, maxHeight: 320, overflowY: "auto" }}>
            {suggestions.map((item, idx) => (
              <li key={`${item.registro}-${idx}`} role="option" aria-selected={idx === activeIndex}>
                <button
                  type="button"
                  onMouseDown={(e) => { e.preventDefault(); onPickSuggestion(item); }}
                  style={{ width: "100%", textAlign: "left", background: idx === activeIndex ? "#EFF8F5" : "transparent", border: "none", color: "#064e3b", padding: "10px 12px", borderRadius: 10, cursor: "pointer", display: "flex", flexDirection: "column", gap: 2, minHeight: 44 }}
                >
                  <span style={{ fontSize: 14, lineHeight: 1.35, fontWeight: 600 }}>{item.nombre}</span>
                  <span style={{ fontSize: 12, color: "#5B6B6A" }}>N.? registro {item.registro}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div style={{ marginTop: 14, color: "#56716C", fontSize: 15, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <span>Ejemplos:</span>
        <button type="button" onClick={() => runExample("Ozempic")} style={{ background: "#F3F5EF", border: "1px solid #D8E3DD", color: "#064e3b", borderRadius: 999, padding: "6px 14px", cursor: "pointer", font: "inherit" }}>Ozempic</button>
        <button type="button" onClick={() => runExample("Nolotil")} style={{ background: "#F3F5EF", border: "1px solid #D8E3DD", color: "#064e3b", borderRadius: 999, padding: "6px 14px", cursor: "pointer", font: "inherit" }}>Nolotil</button>
        <button type="button" onClick={() => runExample("712729")} style={{ background: "#F3F5EF", border: "1px solid #D8E3DD", color: "#064e3b", borderRadius: 999, padding: "6px 14px", cursor: "pointer", font: "inherit" }}>CN 712729</button>
      </div>

      {suggestLoading && <p style={{ margin: "10px 2px 0", fontSize: 13, color: "#5B6B6A" }} role="status">Buscando...</p>}
      {!suggestLoading && searchMsg && <p style={{ margin: "10px 2px 0", fontSize: 13, color: "#5B6B6A" }} role="status">{searchMsg}</p>}
      {searchError && <p style={{ margin: "10px 2px 0", fontSize: 13, color: "#B45309" }} role="status">{searchError}</p>}
      {!voiceSupported && <p style={{ margin: "10px 2px 0", fontSize: 13, color: "#5B6B6A" }}>La b?squeda por voz no est? disponible en este navegador. Puedes escribir el nombre.</p>}
      {voiceMsg && <p style={{ margin: "10px 2px 0", fontSize: 13, color: "#5B6B6A" }} role="status">{voiceMsg}</p>}
      <style>{`.vigila-spin{animation:vigilaSpin 1s linear infinite}@keyframes vigilaSpin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style>
    </div>
  );
}
