'use client';

import { useState, useCallback, useEffect } from 'react';
import HeaderAuthActions from '@/components/auth/HeaderAuthActions';
import Link from 'next/link';
import { Bell, BriefcaseMedical, Home, Search } from 'lucide-react';
import type { Medicamento, FarmaView } from './types';
import { buscarMedicamento, getMedicamentoDetail } from './api';
import SearchScreen from './screens/SearchScreen';
import ResultsScreen from './screens/ResultsScreen';
import DetailScreen from './screens/DetailScreen';
import BuscaShell from './BuscaShell';
import styles from './busca.module.css';
import AuthModal from '@/components/auth/AuthModal';
import type { PublicSessionUser } from '@/lib/auth';
import { track } from '@/lib/analytics';
import { makeSlug } from '@/lib/slug';

interface FarmaWrapperProps {
  initialSessionUser?: PublicSessionUser | null;
}

// Guardado pendiente tras autenticación (anónimo → guardar). Sin PII.
const PENDING_SAVE_KEY = 'nartalis_pending_save';

const TIPS = [
  'CIMA contiene información de más de 17.000 medicamentos autorizados en España',
  'La AEMPS actualiza su base de datos cada 24 horas',
  'Cada medicamento tiene un código nacional (CN) único de 6 dígitos',
  'El código ATC clasifica medicamentos en 5 niveles según su órgano diana',
  'Más de 400 laboratorios farmacéuticos tienen medicamentos en España',
  'Los medicamentos huérfanos tratan enfermedades raras (<5/10.000 personas)',
  'El triángulo negro 🔻 indica seguimiento adicional de farmacovigilancia',
  'La AEMPS recibe más de 40.000 notificaciones de reacciones adversas al año',
];

export default function FarmaWrapper({ initialSessionUser = null }: FarmaWrapperProps = {}) {
  const [view, setView] = useState<FarmaView>('search');
  const [query, setQuery] = useState('');
  const [resultados, setResultados] = useState<Medicamento[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [selected, setSelected] = useState<Medicamento | null>(null);
  const [suggestedCorrection, setSuggestedCorrection] = useState<string | undefined>(undefined);
  const [message, setMessage] = useState<string | undefined>(undefined);
  // Banner de modo respaldo: solo se muestra cuando la respuesta provino de la caché local.
  const [fallbackActive, setFallbackActive] = useState(false);

  // ─── Auth modal state ────────────────────────────
  const [showAuth, setShowAuth] = useState(false);
  const [showLoginAuth, setShowLoginAuth] = useState(false);

  // ─── Sesión (se refresca tras login modal sin recargar) ──
  const [sessionUser, setSessionUser] = useState<PublicSessionUser | null>(initialSessionUser || null);
  // nregistro → guardado/favorito para el usuario actual
  const [savedSet, setSavedSet] = useState<Set<string>>(new Set());
  const [favoriteMap, setFavoriteMap] = useState<Map<string, boolean>>(new Map());

  // Carga el estado de guardados/favoritos cuando hay sesión.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!sessionUser) {
        setSavedSet(new Set());
        setFavoriteMap(new Map());
        return;
      }
      try {
        const res = await fetch('/api/espacio/medicamentos');
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled) return;
        const saved = new Set<string>();
        const favs = new Map<string, boolean>();
        for (const m of data.medicamentos || []) {
          saved.add(m.nregistro);
          if (m.is_favorite) favs.set(m.nregistro, true);
        }
        setSavedSet(saved);
        setFavoriteMap(favs);
      } catch { /* silencioso */ }
    })();
    return () => { cancelled = true; };
  }, [sessionUser]);

  // ─── Sidebar state ──────────────────────────────
  const [mounted, setMounted] = useState(false);
  const [searchCount, setSearchCount] = useState(0);
  const [dailyCount, setDailyCount] = useState(0);
  const [topSearches, setTopSearches] = useState<{ q: string; count: number }[]>([]);
  const [currentTip, setCurrentTip] = useState(0);

  // Fetch global stats from API
  const fetchStats = useCallback(async () => {
    try {
      const res = await fetch('/api/farma/stats');
      if (res.ok) {
        const data = await res.json();
        setSearchCount(data.totalSearches ?? 0);
        setTopSearches(data.topQueries ?? []);
        setDailyCount(data.dailyCount ?? 0);
      }
    } catch { /* ignore */ }
  }, []);

  // Load on mount
  useEffect(() => {
    const ti = localStorage.getItem('farma_tip_index');
    if (ti) setCurrentTip(parseInt(ti, 10));
    fetchStats();
    setMounted(true);
  }, [fetchStats]);

  // Rotate tips every 10s
  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentTip(prev => {
        const next = (prev + 1) % TIPS.length;
        try { localStorage.setItem('farma_tip_index', String(next)); } catch { /* ignore */ }
        return next;
      });
    }, 10000);
    return () => clearInterval(interval);
  }, []);

  // ─── Search handler ──────────────────────────────
  const handleSearch = useCallback(async (q: string, type?: 'text' | 'voice') => {
    setQuery(q);
    setLoading(true);
    setView('results');
    setSuggestedCorrection(undefined);
    setMessage(undefined);
    setFallbackActive(false);
    try {
      const data = await buscarMedicamento(q, type || 'text', { source: 'home', sourcePage: '/' });
      setResultados(data.resultados);
      setTotal(data.total);
      setMessage(data.message);
      setFallbackActive(data.fallback === true);
      if (data.suggestedCorrection) {
        setSuggestedCorrection(data.suggestedCorrection);
      }
      // Analítica FASE 6/6A: evento de búsqueda completada (sin PII; la query no se envía).
      track('search_completed', {
        search_type: type || 'text',
        result_count: (data.resultados || []).length,
        was_successful: (data.resultados || []).length > 0,
      });
    } catch {
      setResultados([]);
      setTotal(0);
    } finally {
      setLoading(false);
      // Esperar a que la DB registre la búsqueda antes de refrescar stats
      setTimeout(fetchStats, 2000);
    }
  }, [fetchStats]);

  const handleSelect = useCallback(async (m: Medicamento) => {
    if (!m.registro) return;
    if (sessionUser) {
      fetch('/api/espacio/historial', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nregistro: m.registro, nombre: m.nombre }),
      }).catch(() => { /* nunca rompe la navegaci?n */ });
    }
    window.location.assign(`/prospectos/${makeSlug(m.nombre, m.registro)}`);
  }, [sessionUser]);

  const handleSave = useCallback(async (m: Medicamento) => {
    if (!m.registro) return;

    // Usuario anónimo: guarda pending_save y pide autenticación.
    if (!sessionUser) {
      track('save_click_anon');
      track('save_auth_required');
      try {
        sessionStorage.setItem(PENDING_SAVE_KEY, JSON.stringify({ nregistro: m.registro, nombre: m.nombre }));
      } catch { /* sin almacenamiento: se ignora el guardado pendiente */ }
      setShowAuth(true);
      return;
    }

    track('save_click_auth');
    try {
      const res = await fetch('/api/espacio/medicamentos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nregistro: m.registro, nombre: m.nombre }),
      });
      if (res.ok) {
        track('save_success');
        setSavedSet(prev => {
          const next = new Set(prev);
          next.add(m.registro!);
          return next;
        });
      }
    } catch { /* silencioso */ }
  }, [sessionUser]);

  const handleToggleFavorite = useCallback(async (m: Medicamento) => {
    if (!m.registro) return;
    // La estrella solo actúa sobre medicamentos guardados (el detail lo garantiza).
    const next = !(favoriteMap.get(m.registro) ?? false);
    setFavoriteMap(prev => {
      const map = new Map(prev);
      if (next) map.set(m.registro!, true);
      else map.delete(m.registro!);
      return map;
    });
    track(next ? 'space_med_favorite' : 'space_med_unfavorite');
    try {
      await fetch(`/api/espacio/medicamentos/${encodeURIComponent(m.registro)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_favorite: next }),
      });
    } catch { /* silencioso */ }
  }, [favoriteMap]);

  const handleAuthSuccess = useCallback(async (mode: 'login' | 'register') => {
    // Si hay un medicamento pendiente de guardar, se completa sin salir del detalle.
    let pending: { nregistro?: string; nombre?: string } | null = null;
    try {
      const raw = sessionStorage.getItem(PENDING_SAVE_KEY);
      if (raw) pending = JSON.parse(raw) as { nregistro?: string; nombre?: string };
    } catch { /* sin almacenamiento */ }

    if (pending && pending.nregistro) {
      try {
        const res = await fetch('/api/espacio/medicamentos', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ nregistro: pending.nregistro, nombre: pending.nombre || '' }),
        });
        if (res.ok) {
          track('save_success');
          setSavedSet(prev => {
            const next = new Set(prev);
            next.add(pending!.nregistro!);
            return next;
          });
        }
      } catch { /* silencioso */ }
      try { sessionStorage.removeItem(PENDING_SAVE_KEY); } catch { /* sin almacenamiento */ }
      // Refresca la sesión para actualizar el saludo y el acceso a "Mi botiquín".
      try {
        const res = await fetch('/api/auth/session');
        if (res.ok) {
          const data = await res.json();
          if (data.authenticated && data.user) setSessionUser(data.user as PublicSessionUser);
        }
      } catch { /* silencioso */ }
      setShowAuth(false);
      return;
    }

    // Sin pendiente: comportamiento original (ir a /espacio).
    window.location.href = mode === 'register' ? '/espacio?welcome=1' : '/espacio';
  }, []);

  const handleBackToSearch = useCallback(() => {
    setQuery('');
    setView('search');
    setSelected(null);
    fetchStats();
  }, [fetchStats]);

  const handleBackToResults = useCallback(() => {
    setView('results');
    setSelected(null);
  }, []);

  return (
    <div style={{ position: 'relative', minHeight: '100vh' }}>
      {view === 'results' ? (
        <div style={{ minHeight: '100dvh', background: '#F7F5EC' }}>
          <main className={styles.shell} style={{ minHeight: 'auto', paddingBottom: 24 }}>
            <header className={styles.topbar}>
              <Link href="/" className={styles.brand}><span className={styles.brandMark} />Nartalis</Link>
              <nav className={styles.nav} aria-label="Navegaci?n principal">
                <Link href="/">Inicio</Link><Link className={styles.active} href="/buscar">Busca</Link><Link href="/vigila">Vigila</Link><Link href="/registro">Protege</Link><Link href="/politica-de-privacidad">Privacidad</Link><HeaderAuthActions loginClassName={styles.access} />
              </nav>
            </header>
            <div style={{ maxWidth: 1240, margin: '20px auto 0', position: 'relative', zIndex: 30 }}>
              <SearchScreen
                onSearch={handleSearch}
                initialQuery={query}
                mode="results"
              />
            </div>
          </main>
          <div style={{ padding: '0 16px 40px' }}>
            <div style={{ maxWidth: 1240, margin: '0 auto' }}>
              <ResultsScreen
                resultados={resultados as any}
                total={total}
                query={query}
                loading={loading}
                onSelect={handleSelect as any}
                onBack={handleBackToSearch}
                suggestedCorrection={suggestedCorrection}
                message={message}
                fallback={fallbackActive}
              />
            </div>
          </div>
          <nav className={styles.bottomNav} aria-label="Navegaci?n inferior"><Link href="/"><Home/>Inicio</Link><Link className={styles.active} href="/buscar"><Search/>Busca</Link><Link href="/vigila"><Bell/>Vigila</Link><Link href="/registro"><BriefcaseMedical/>Protege</Link></nav>
        </div>
      ) : view === 'detail' && selected ? (
        <div style={{ minHeight: '100dvh', background: '#F7F5EC' }}>
          <main className={styles.shell} style={{ minHeight: 'auto', paddingBottom: 40 }}>
            <header className={styles.topbar}>
              <Link href="/" className={styles.brand}><span className={styles.brandMark} />Nartalis</Link>
              <nav className={styles.nav} aria-label="Navegaci?n principal">
                <Link href="/">Inicio</Link>
                <Link className={styles.active} href="/buscar">Busca</Link>
                <Link href="/vigila">Vigila</Link>
                <Link href="/registro">Protege</Link>
                <Link href="/politica-de-privacidad">Privacidad</Link>
                <HeaderAuthActions loginClassName={styles.access} />
              </nav>
            </header>
            <div style={{ maxWidth: 1240, margin: '18px auto 0' }}>
              <DetailScreen
                medicamento={selected as any}
                onBack={handleBackToResults}
                loading={detailLoading}
                sessionUser={sessionUser}
                isSaved={savedSet.has(selected.registro)}
                isFavorite={favoriteMap.get(selected.registro) ?? false}
                onSave={handleSave as any}
                onToggleFavorite={handleToggleFavorite as any}
              />
            </div>
            <nav className={styles.bottomNav} aria-label="Navegaci?n inferior">
              <Link href="/"><Home/>Inicio</Link>
              <Link className={styles.active} href="/buscar"><Search/>Busca</Link>
              <Link href="/vigila"><Bell/>Vigila</Link>
              <Link href="/registro"><BriefcaseMedical/>Protege</Link>
            </nav>
          </main>
        </div>
      ) : (
        <BuscaShell>
          <div className="farma-search-layout">
            <div className="farma-search-main">
              <SearchScreen
                onSearch={handleSearch}
                initialQuery={query}
                sessionUser={sessionUser}
                onPersonalSpaceCta={() => setShowAuth(true)}
                onLoginCta={() => setShowLoginAuth(true)}
              />
            </div>
            {mounted && <div className="farma-search-sidebar" style={{ display: 'none' }} aria-hidden="true" />}
          </div>
        </BuscaShell>
      )}

      <AuthModal
        initialMode="register"
        open={showAuth}
        onClose={() => setShowAuth(false)}
        onSuccess={handleAuthSuccess}
      />

      <AuthModal
        initialMode="login"
        open={showLoginAuth}
        onClose={() => setShowLoginAuth(false)}
        onSuccess={handleAuthSuccess}
      />

      <style>{`
        @keyframes dermoFadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes dermoSlideUp {
          from { transform: translateY(30px); opacity: 0; }
          to { transform: translateY(0); opacity: 1; }
        }

        /* ─── Search layout grid ──────────────────────── */
        .farma-search-layout {
          display: flex;
          flex-direction: row;
          align-items: flex-start;
          justify-content: center;
          gap: 1.5rem;
          max-width: 1100px;
          margin: 0 auto;
          padding: 1rem;
        }
        .farma-search-main {
          flex: 1 1 0;
          min-width: 0;
          max-width: 672px;
        }
        .farma-search-sidebar {
          flex: 0 0 220px;
          display: flex;
          flex-direction: column;
          gap: 0.85rem;
          position: sticky;
          top: 1rem;
        }
        .farma-side-block {
          display: flex;
          flex-direction: column;
          gap: 0.25rem;
          padding: 0.85rem;
          border-radius: 14px;
          background: rgba(8,28,53,0.92);
          backdrop-filter: blur(14px);
          border: 1px solid rgba(255,255,255,0.08);
        }
        .farma-tip-text {
          animation: farmaFadeIn 0.4s ease-out;
        }
        @keyframes farmaFadeIn {
          from { opacity: 0; transform: translateY(4px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @media (max-width: 768px) {
          .farma-search-layout {
            flex-direction: column;
            align-items: stretch;
            max-width: 100%;
          }
          .farma-search-main {
            max-width: 100%;
          }
          .farma-search-sidebar {
            width: 100%;
            position: static;
          }
        }
      `}</style>
    </div>
  );
}
