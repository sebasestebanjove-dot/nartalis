import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Preguntas frecuentes - Nartalis',
  description: 'Respuestas a preguntas frecuentes sobre Nartalis, cuenta, privacidad, cookies y Vigila.',
  robots: { index: true, follow: true },
};

const S = {
  page: { maxWidth: 720, margin: '0 auto', padding: '3rem 1.5rem', width: '100%' as const },
  h1: { fontSize: '1.8rem', fontWeight: 700, marginBottom: '1.5rem', color: '#EDEDED' },
  h2: { fontSize: '1.15rem', fontWeight: 600, marginTop: '2rem', marginBottom: '0.6rem', color: '#EDEDED' },
  p: { fontSize: '0.9rem', lineHeight: 1.7, color: '#A0AEC0', marginBottom: '1rem' },
  strong: { color: '#EDEDED', fontWeight: 600 },
  link: { color: '#93C5FD', textDecoration: 'underline' },
};

export default function PreguntasFrecuentesPage() {
  return (
    <div style={S.page}>
      <h1 style={S.h1}>Preguntas frecuentes</h1>

      <h2 style={S.h2}>?Qu? es Nartalis?</h2>
      <p style={S.p}>Nartalis es un buscador informativo de medicamentos basado en datos oficiales de la AEMPS/CIMA. No sustituye la consulta con un profesional sanitario.</p>

      <h2 style={S.h2}>?Puedo guardar medicamentos o recibir avisos?</h2>
      <p style={S.p}>Puedes crear una cuenta para guardar medicamentos en tu espacio personal. Si un medicamento tiene problemas de suministro, puedes usar Nartalis Vigila para solicitar avisos por correo.</p>

      <h2 style={S.h2}>?Puedo exportar o eliminar mi cuenta?</h2>
      <p style={S.p}>S?. Si tienes cuenta de Nartalis, desde tu espacio personal puedes exportar tus datos y eliminar tu cuenta. Estas acciones requieren haber iniciado sesi?n y confirmar tu contrase?a. Si tu cuenta no tiene contrase?a de Nartalis, escribe a <strong style={S.strong}>privacidad@nartalis.com</strong>.</p>

      <h2 style={S.h2}>?Qu? es Nartalis Vigila?</h2>
      <p style={S.p}>Nartalis Vigila es una funcionalidad para solicitar avisos por correo sobre cambios del estado oficial de suministro AEMPS/CIMA de una presentaci?n concreta. La cuenta de Nartalis y los avisos de Vigila se gestionan por separado.</p>

      <h2 style={S.h2}>?C?mo me doy de baja de los avisos de Vigila?</h2>
      <p style={S.p}>Puedes usar el enlace de baja incluido en los correos de Vigila. Si quieres dar de baja todos los avisos asociados a un mismo correo, usa el enlace de baja total incluido en esos correos o escribe a <strong style={S.strong}>privacidad@nartalis.com</strong>.</p>

      <h2 style={S.h2}>?Usa cookies o anal?tica?</h2>
      <p style={S.p}>
        Usamos cookies necesarias para el funcionamiento del servicio (por ejemplo, la sesi?n <strong style={S.strong}>nartalis_session</strong> y la preferencia
        <strong style={S.strong}> nartalis_cookie_consent</strong>) y almacenamiento local/sessionStorage para funciones del servicio.
        La anal?tica opcional (Google Analytics y Vercel Analytics) y la medici?n propia de uso solo se activan si aceptas, y nunca en
        <strong style={S.strong}> /vigila</strong>, <strong style={S.strong}>/login</strong>, <strong style={S.strong}>/registro</strong>,{' '}
        <strong style={S.strong}>/espacio</strong> ni <strong style={S.strong}>/admin</strong>. Puedes cambiar tu elecci?n en ?Preferencias de cookies?.
        Microsoft Clarity no est? activa en el c?digo actual.
        M?s detalle en la <a href="/politica-de-cookies" style={S.link}>pol?tica de cookies</a> y la{' '}
        <a href="/politica-de-privacidad" style={S.link}>pol?tica de privacidad</a>.
      </p>

      <h2 style={S.h2}>?C?mo puedo contactar con vosotros?</h2>
      <p style={S.p}>Para contacto general, escribe a <strong style={S.strong}>info@nartalis.com</strong>. Para privacidad y derechos, escribe a <strong style={S.strong}>privacidad@nartalis.com</strong>.</p>
    </div>
  );
}
