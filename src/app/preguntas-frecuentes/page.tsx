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

      <h2 style={S.h2}>¿Qué es Nartalis?</h2>
      <p style={S.p}>Nartalis es un buscador informativo de medicamentos basado en datos oficiales de la AEMPS/CIMA. No sustituye la consulta con un profesional sanitario.</p>

      <h2 style={S.h2}>¿Puedo guardar medicamentos o recibir avisos?</h2>
      <p style={S.p}>Puedes crear una cuenta para guardar medicamentos en tu botiquín personal. Si un medicamento tiene problemas de suministro, puedes usar Nartalis-Vigila para solicitar avisos por correo.</p>

      <h2 style={S.h2}>¿Puedo exportar o eliminar mi cuenta?</h2>
      <p style={S.p}>Sí. Si tienes cuenta de Nartalis, desde tu botiquín personal puedes exportar tus datos y eliminar tu cuenta. Estas acciones requieren haber iniciado sesión y confirmar tu contraseña. Si tu cuenta no tiene contraseña de Nartalis, puedes crearla desde Cuenta y privacidad.</p>

      <h2 style={S.h2}>¿Qué es Nartalis-Vigila?</h2>
      <p style={S.p}>Nartalis-Vigila es una funcionalidad para solicitar avisos por correo sobre cambios del estado oficial de suministro AEMPS/CIMA de una presentación concreta. La cuenta de Nartalis y los avisos de Nartalis-Vigila se gestionan por separado.</p>

      <h2 style={S.h2}>¿Cómo me doy de baja de los avisos de Nartalis-Vigila?</h2>
      <p style={S.p}>Puedes usar el enlace de baja incluido en los correos de Nartalis-Vigila. Si quieres dar de baja todos los avisos asociados a un mismo correo, usa el enlace de baja total incluido en esos correos o escribe a <strong style={S.strong}>privacidad@nartalis.com</strong>.</p>

      <h2 style={S.h2}>¿Usa cookies o analítica?</h2>
      <p style={S.p}>
        Usamos cookies necesarias para el funcionamiento del servicio (por ejemplo, la sesión <strong style={S.strong}>nartalis_session</strong> y la preferencia
        <strong style={S.strong}> nartalis_cookie_consent</strong>) y almacenamiento local/sessionStorage para funciones del servicio.
        La analítica opcional (Google Analytics y Vercel Analytics) y la medición propia de uso solo se activan si aceptas, y nunca en
        <strong style={S.strong}> /vigila</strong>, <strong style={S.strong}>/login</strong>, <strong style={S.strong}>/registro</strong>,{' '}
        <strong style={S.strong}>/espacio</strong> ni <strong style={S.strong}>/admin</strong>. Puedes cambiar tu elección en «Preferencias de cookies».
        Microsoft Clarity no está activa en el código actual.
        Más detalle en la <a href="/politica-de-cookies" style={S.link}>política de cookies</a> y la{' '}
        <a href="/politica-de-privacidad" style={S.link}>política de privacidad</a>.
      </p>

      <h2 style={S.h2}>¿Cómo puedo contactar con vosotros?</h2>
      <p style={S.p}>Para contacto general, escribe a <strong style={S.strong}>info@nartalis.com</strong>. Para privacidad y derechos, escribe a <strong style={S.strong}>privacidad@nartalis.com</strong>.</p>
    </div>
  );
}
