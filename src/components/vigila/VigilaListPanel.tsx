"use client";

import { Bell, Loader2, Mic, MicOff, Search } from "lucide-react";
import type { SuggestionItem } from "./types";
import styles from "./vigila.module.css";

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
};

export default function VigilaListPanel(props: Props) {
  const { query, onQueryChange, onInputKeyDown, onSubmitSearch, suggestions, suggestOpen, suggestLoading, activeIndex, onPickSuggestion, onFocus, voiceSupported, voiceActive, onVoiceStart, onVoiceStop, voiceMsg, searchMsg, searchError } = props;
  return (
    <div>
      <div className={styles.labelRow}>
        <label htmlFor="vigila-search" className={styles.label}>Medicamento</label>
        <span className={styles.labelHint}>Nombre comercial o CN</span>
      </div>
      <div className={styles.searchWrap}>
        <Search size={18} className={styles.searchIcon} />
        <input
          id="vigila-search"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          onKeyDown={onInputKeyDown}
          onFocus={onFocus}
          placeholder="Ej. Nolotil, Aspirina C o 712729"
          autoComplete="off"
          className={styles.input}
          aria-label="Buscar medicamento"
          aria-expanded={suggestOpen}
          aria-controls="vigila-suggest-list"
          aria-autocomplete="list"
          role="combobox"
        />
        {voiceSupported ? (
          <button
            type="button"
            onClick={voiceActive ? onVoiceStop : onVoiceStart}
            aria-label={voiceActive ? "Detener voz" : "Buscar por voz"}
            className={`${styles.iconBtn} ${voiceActive ? styles.iconBtnActive : ""}`}
          >
            {voiceActive ? <MicOff size={18} /> : <Mic size={18} />}
          </button>
        ) : null}
        {suggestLoading && <Loader2 size={16} className={styles.spinner + " " + styles.spin} />}
        {suggestOpen && suggestions.length > 0 && (
          <ul id="vigila-suggest-list" role="listbox" className={styles.suggestList}>
            {suggestions.map((item, idx) => (
              <li key={`${item.registro}-${idx}`} role="option" aria-selected={idx === activeIndex}>
                <button
                  type="button"
                  onMouseDown={(e) => { e.preventDefault(); onPickSuggestion(item); }}
                  className={`${styles.suggestItem} ${idx === activeIndex ? styles.suggestItemActive : ""}`}
                >
                  <span className={styles.suggestName}>{item.nombre}</span>
                  <span className={styles.suggestMeta}>N.º registro {item.registro}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div style={{ marginTop: 10, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <button type="button" onClick={onSubmitSearch} className={styles.iconBtn} style={{ position: "static", width: "auto", padding: "0 14px", minHeight: 40, fontSize: 14, fontWeight: 600 }}>
          Buscar
        </button>
        {suggestLoading && <span className={styles.voiceFallback} role="status" style={{ margin: 0 }}>Buscando...</span>}
        {!suggestLoading && searchMsg && <span className={styles.voiceFallback} role="status" style={{ margin: 0 }}>{searchMsg}</span>}
      </div>
      {searchError && <p className={styles.voiceFallback} role="status" style={{ color: "#B45309" }}>{searchError}</p>}
      {!voiceSupported && (
        <p className={styles.voiceFallback}>La búsqueda por voz no está disponible en este navegador. Puedes escribir el nombre.</p>
      )}
      {voiceMsg && <p className={styles.voiceFallback} role="status">{voiceMsg}</p>}
      <div className={styles.infoNote}>
        <Bell size={15} color="#0F766E" />
        <span>Aquí solo eliges la presentación exacta y consultas su estado oficial.</span>
      </div>
    </div>
  );
}
