import type { Metadata } from 'next';
import Link from 'next/link';
import { CookiePreferencesButton } from '@/components/analytics/ConsentProvider';

export const metadata: Metadata = {
  title: 'Política de cookies - Nartalis',
  description: 'Información sobre cookies y almacenamiento local usado por Nartalis.',
  robots: { index: false, follow: true },
};

const S = {
  page: { maxWidth: 720, margin: '0 auto', padding: '3rem 1.5rem', width: '100%' as const },
  h1: { fontSize: '1.8rem', fontWeight: 700, marginBottom: '1.5rem', color: '#EDEDED' },
  h2: { fontSize: '1.3rem', fontWeight: 600, marginTop: '2.5rem', marginBottom: '0.75rem', color: '#EDEDED' },
  h3: { fontSize: '1.05rem', fontWeight: 600, marginTop: '1.5rem', marginBottom: '0.5rem', color: '#EDEDED' },
  p: { fontSize: '0.9rem', lineHeight: 1.7, color: '#A0AEC0', marginBottom: '1rem' },
  ul: { paddingLeft: '1.5rem', marginBottom: '1rem', color: '#A0AEC0', fontSize: '0.9rem', lineHeight: 1.7 },
  li: { marginBottom: '0.4rem' },
  strong: { color: '#EDEDED', fontWeight: 600 },
  hr: { border: 'none', borderTop: '1px solid #1e293b', margin: '2rem 0' },
  lastUpdate: { fontSize: '0.8rem', color: '#66748A', marginBottom: '2rem' },
  link: { color: '#93C5FD', textDecoration: 'underline' },
  btn: { background: 'none', border: 'none', padding: 0, color: '#93C5FD', textDecoration: 'underline', cursor: 'pointer', font: 'inherit' },
};

export default function PoliticaDeCookiesPage() {
  return (
    <div style={S.page}>
      <h1 style={S.h1}>Política de cookies</h1>
      <p style={S.lastUpdate}>Última actualización: pendiente de revisión legal</p>

      <p style={S.p}>
        Esta página describe el almacenamiento local y cookies que Nartalis usa o puede usar según tu elección.
        Solo se describe aquí lo verificado en el código actual del servicio.
      </p>

      <h2 style={S.h2}>1. Cómo gestionar tu elección</h2>
      <p style={S.p}>
        Puedes aceptar o rechazar la analítica opcional desde el banner (cuando aparece en páginas públicas) y cambiar
        tu decisión en cualquier momento desde{' '}
        <CookiePreferencesButton style={S.btn} />.
        También puedes abrir preferencias desde el pie de página en cualquier página.
      </p>

      <h2 style={S.h2}>2. Almacenamiento necesario</h2>
      <p style={S.p}>Estos elementos son necesarios para funciones básicas del servicio:</p>
      <ul style={S.ul}>
        <li style={S.li}><strong style={S.strong}>nartalis_session</strong> (cookie propia, HttpOnly): mantiene la sesión iniciada. Duración máxima: 30 días.</li>
        <li style={S.li}><strong style={S.strong}>nartalis_cookie_consent</strong> (cookie propia): guarda tu elección de cookies/analítica (versión, fecha y caducidad). Duración máxima: 180 días.</li>
      </ul>

      <h2 style={S.h2}>3. Almacenamiento local funcional</h2>
      <p style={S.p}>Nartalis puede usar almacenamiento local del navegador para funciones solicitadas por el usuario. No se usa para analítica publicitaria:</p>
      <ul style={S.ul}>
        <li style={S.li}><strong style={S.strong}>nartalis_auth_intent</strong> (sessionStorage): recuerda temporalmente si intentabas iniciar sesión o registrarte durante el flujo de acceso.</li>
        <li style={S.li}><strong style={S.strong}>nartalis_pending_save_med</strong> (sessionStorage): guarda temporalmente un medicamento pendiente de guardar cuando necesitas iniciar sesión.</li>
        <li style={S.li}><strong style={S.strong}>farma_tip_index</strong> (localStorage): guarda la posición de un consejo de interfaz en la pantalla de búsqueda.</li>
        <li style={S.li}><strong style={S.strong}>dermo_*</strong> (localStorage/sessionStorage): guarda preferencias y estado local de la funcionalidad dermo en tu navegador (por ejemplo código postal, rutina o estado temporal de análisis).</li>
      </ul>

      <h2 style={S.h2}>4. Analítica opcional (solo si aceptas)</h2>
      <p style={S.p}>
        La analítica opcional está desactivada por defecto. Solo se carga si aceptas y solo en páginas públicas no excluidas.
        No se carga en <strong style={S.strong}>/vigila</strong>, <strong style={S.strong}>/login</strong>, <strong style={S.strong}>/registro</strong>,{' '}
        <strong style={S.strong}>/espacio</strong> ni <strong style={S.strong}>/admin</strong> (incluidas sus subrutas).
      </p>
      <ul style={S.ul}>
        <li style={S.li}><strong style={S.strong}>Google Analytics 4</strong> (Google): medición de uso del sitio. Puede usar cookies/identificadores como <strong style={S.strong}>_ga</strong> o <strong style={S.strong}>_ga_*</strong> cuando se carga. Duración gestionada por el proveedor; no verificada en este repositorio.</li>
        <li style={S.li}><strong style={S.strong}>Vercel Analytics</strong> (Vercel): medición de uso/rendimiento del sitio. Identificadores/cookies no verificados en este repositorio.</li>
      </ul>

      <h2 style={S.h2}>5. Medición propia opcional (solo si aceptas)</h2>
      <p style={S.p}>
        Si aceptas analítica, Nartalis puede usar medición propia de uso para entender cómo se utiliza el servicio.
        Si no aceptas o retiras el consentimiento, no se crean ni usan para tracking estos identificadores y no se envían eventos propios de medición.
      </p>
      <ul style={S.ul}>
        <li style={S.li}><strong style={S.strong}>nartalis_anon_id</strong> (cookie propia, HttpOnly): identificador anónimo de medición. Duración máxima: 1 año.</li>
        <li style={S.li}><strong style={S.strong}>nartalis_session_id</strong> (cookie propia, HttpOnly): identificador de sesión de medición. Duración máxima: 30 días.</li>
        <li style={S.li}><strong style={S.strong}>nartalis_session_last_activity</strong> (cookie propia, HttpOnly): marca de actividad para la sesión de medición. Duración máxima: 30 días.</li>
        <li style={S.li}><strong style={S.strong}>nartalis_visitor_id</strong> (localStorage): identificador anónimo en el navegador para eventos de producto. Permanece hasta borrado del navegador o retirada/borrado manual.</li>
        <li style={S.li}><strong style={S.strong}>nartalis_last_*</strong> (localStorage): marcas temporales de control para evitar envíos duplicados de eventos. Permanecen hasta borrado del navegador.</li>
      </ul>

      <h2 style={S.h2}>6. Retirada y borrado</h2>
      <p style={S.p}>
        Si rechazas o retiras la analítica, Nartalis deja de cargar la analítica opcional en visitas posteriores y borra,
        cuando es técnicamente posible desde el navegador, cookies analíticas conocidas del dominio actual
        (incluidas <strong style={S.strong}>_ga</strong>, <strong style={S.strong}>_ga_*</strong>, <strong style={S.strong}>_gid</strong>, <strong style={S.strong}>_gat*</strong>, <strong style={S.strong}>_clck</strong> y <strong style={S.strong}>_clsk</strong>).
      </p>

      <hr style={S.hr} />
      <p style={S.p}>
        Para más información sobre tratamientos de datos, consulta la{' '}
        <Link href="/politica-de-privacidad" style={S.link}>Política de Privacidad</Link>.
        Contacto de privacidad: <strong style={S.strong}>privacidad@nartalis.com</strong>.
      </p>
    </div>
  );
}
