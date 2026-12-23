import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Política de Privacidad - Nartalis',
  description: 'Política de privacidad de Nartalis. Información sobre tratamientos de datos, finalidad, conservación y derechos.',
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
};

export default function PoliticaDePrivacidadPage() {
  return (
    <div style={S.page}>
      <h1 style={S.h1}>Política de Privacidad</h1>
      <p style={S.lastUpdate}>Última actualización: pendiente de revisión legal</p>

      <h2 style={S.h2}>1. Responsable del tratamiento</h2>
      <p style={S.p}>
        <strong style={S.strong}>Responsable:</strong> XXXX
      </p>
      <p style={S.p}>
        <strong style={S.strong}>NIF/CIF:</strong> XXXX
      </p>
      <p style={S.p}>
        <strong style={S.strong}>Domicilio:</strong> XXXX, XXXX, España
      </p>
      <p style={S.p}>
        <strong style={S.strong}>Sitio web:</strong> nartalis.com
      </p>
      <p style={S.p}>
        <strong style={S.strong}>Contacto de privacidad y derechos:</strong>{' '}
        <strong style={S.strong}>privacidad@nartalis.com</strong>
      </p>
      <p style={S.p}>
        <strong style={S.strong}>Contacto general:</strong>{' '}
        <strong style={S.strong}>info@nartalis.com</strong>
      </p>
      <p style={S.p}>
        Nartalis ofrece un buscador informativo de medicamentos basado en datos oficiales
        de la AEMPS/CIMA y funcionalidades adicionales como espacio personal y avisos de suministro (Vigila).
      </p>

      <h2 style={S.h2}>2. Datos que tratamos y finalidades</h2>

      <h3 style={S.h3}>2.1. Cuenta y espacio personal</h3>
      <p style={S.p}>
        Si creas una cuenta o usas tu espacio personal, podemos tratar: nombre, correo electrónico,
        imagen de avatar (si se facilita), proveedor de acceso (correo o proveedor externo),
        identificadores de proveedor OAuth cuando corresponda, hash de contraseña (si usas acceso por correo),
        estado de la cuenta, plan/rol, verificación de correo y fechas de creación, actualización y último acceso.
      </p>
      <p style={S.p}>
        También tratamos los medicamentos guardados en tu espacio (número de registro, nombre y favorito)
        y el historial de consultas personales (número de registro, nombre y fecha de consulta).
      </p>
      <p style={S.p}>
        Finalidad: crear y gestionar tu cuenta, iniciar sesión, mantener tu espacio personal y permitirte
        exportar o eliminar tu cuenta. Base jurídica: ejecución del servicio solicitado (art. 6.1.b RGPD) y, para seguridad y prevención de abuso, interés legítimo (art. 6.1.f RGPD).
      </p>
      <p style={S.p}>
        La cuenta/espacio de Nartalis y los avisos de Nartalis Vigila se gestionan por separado:
        eliminar la cuenta de Nartalis no da de baja automáticamente los avisos de Vigila.
      </p>

      <h3 style={S.h3}>2.2. Nartalis Vigila (avisos de suministro)</h3>
      <p style={S.p}>
        Si solicitas avisos de Vigila, podemos tratar: correo electrónico, CN, número de registro,
        nombre de medicamento/presentación/laboratorio, consentimiento y su versión/texto, estado de la suscripción,
        tokens de acción hasheados, fechas de solicitud/confirmación/baja/expiración y datos técnicos necesarios para
        comprobar el estado oficial de suministro AEMPS/CIMA y gestionar notificaciones.
      </p>
      <p style={S.p}>
        Finalidad: gestionar la suscripción, confirmar el aviso, enviarte comunicaciones relacionadas con Vigila
        y tramitar la baja o baja total. Base jurídica: tu consentimiento expreso (art. 6.1.a RGPD); como la presentación seguida puede revelar información sobre medicación, también consentimiento explícito para ese dato (art. 9.2.a RGPD). Puedes retirarlo dándote de baja.
      </p>

      <h3 style={S.h3}>2.3. Búsqueda, voz y uso del servicio</h3>
      <p style={S.p}>
        Cuando usas el buscador o funciones relacionadas, el servicio procesa la consulta necesaria para mostrar resultados.
        La medición técnica/analítica del uso (por ejemplo, registros de búsqueda o eventos de uso del producto con identificadores técnicos
        de visitante/sesión) solo se realiza si aceptas la analítica opcional y fuera de rutas sensibles
        (<strong style={S.strong}>/vigila</strong>, <strong style={S.strong}>/login</strong>, <strong style={S.strong}>/registro</strong>,{' '}
        <strong style={S.strong}>/espacio</strong> y <strong style={S.strong}>/admin</strong>, incluidas sus subrutas).
        Sin consentimiento aceptado, la búsqueda sigue funcionando, pero no se crean ni usan para tracking esos identificadores ni se insertan esos registros de medición.
      </p>
      <p style={S.p}>
        Nartalis no vincula identificadores anónimos de medición con tu cuenta en los flujos actuales de inicio de sesión, registro o eventos.
      </p>
      <p style={S.p}>
        Voz: si usas funciones de voz en el navegador, el reconocimiento puede realizarse en tu navegador según la tecnología disponible.
        Si utilizas la función de transcripción de audio del servidor, el audio se envía a OpenAI para convertirlo en texto.
      </p>

      <h3 style={S.h3}>2.4. Comunicaciones y soporte</h3>
      <p style={S.p}>
        Si nos contactas por correo, trataremos los datos que nos facilites para atender tu solicitud.
        Los correos automáticos de avisos pueden enviarse desde <strong style={S.strong}>avisos@nartalis.com</strong>.
      </p>

      <h2 style={S.h2}>3. Cookies, almacenamiento local y analítica</h2>
      <p style={S.p}>
        Usamos cookies propias necesarias para el funcionamiento del servicio, como la cookie de sesión
        <strong style={S.strong}> nartalis_session</strong> (duración máxima 30 días) y la cookie de preferencias
        <strong style={S.strong}> nartalis_cookie_consent</strong> (duración máxima 180 días), que guarda tu elección de analítica.
      </p>
      <p style={S.p}>
        También podemos usar almacenamiento local/sessionStorage del navegador para funcionalidades solicitadas por el usuario
        (por ejemplo, estado temporal de autenticación/guardado o preferencias locales de interfaz). El detalle verificado está en la{' '}
        <Link href="/politica-de-cookies" style={{ color: '#93C5FD', textDecoration: 'underline' }}>Política de cookies</Link>.
      </p>
      <p style={S.p}>
        La analítica opcional (Google Analytics 4 y Vercel Analytics) y la medición propia de uso
        (por ejemplo, <strong style={S.strong}>nartalis_anon_id</strong>, <strong style={S.strong}>nartalis_session_id</strong>,{' '}
        <strong style={S.strong}>nartalis_session_last_activity</strong>, <strong style={S.strong}>nartalis_visitor_id</strong> y marcas técnicas locales)
        solo se activan si aceptas desde el banner o preferencias. Si rechazas o no decides, no se cargan ni se usan para tracking.
        Microsoft Clarity no está activa en el código actual.
      </p>
      <p style={S.p}>
        Aunque aceptes, la analítica no se carga en rutas sensibles: <strong style={S.strong}>/vigila</strong>, <strong style={S.strong}>/login</strong>,{' '}
        <strong style={S.strong}>/registro</strong>, <strong style={S.strong}>/espacio</strong> y <strong style={S.strong}>/admin</strong> (incluidas sus subrutas).
        Puedes cambiar o retirar tu elección desde ?Preferencias de cookies? en el pie de página.
      </p>
      <p style={S.p}>
        Base jurídica de la analítica opcional y de las cookies no esenciales: tu consentimiento (art. 6.1.a RGPD), revocable desde las preferencias de cookies.
      </p>

      <h2 style={S.h2}>4. Destinatarios o encargados</h2>
      <p style={S.p}>
        Según la funcionalidad utilizada, pueden intervenir encargados tecnológicos necesarios para prestar el servicio: Vercel (alojamiento e infraestructura), Neon (base de datos), Resend (envío y recepción de correo), Google Analytics (solo si aceptas la analítica opcional) y OpenAI (solo si usas la transcripción de voz en servidor). La AEMPS/CIMA es la fuente pública oficial consultada para datos de medicamentos. Microsoft Clarity no está activa en el código actual.
      </p>
      <p style={S.p}>
        Algunos proveedores pueden tratar datos fuera del Espacio Económico Europeo, principalmente en Estados Unidos. En esos casos se aplican los acuerdos de encargo de tratamiento y garantías previstas por cada proveedor, como cláusulas contractuales tipo o el Marco de Privacidad de Datos UE-EE. UU. cuando aplique. La verificación final de regiones, contratos y garantías está pendiente de revisión legal.
      </p>

      <h2 style={S.h2}>5. Plazos de conservación</h2>
      <p style={S.p}>
        Retenciones aprobadas para Vigila: solicitudes pendientes 30 días; suscripciones dadas de baja y tokens 90 días;
        notificaciones, ejecuciones de revisión y eventos de suministro 12 meses.
      </p>
      <p style={S.p}>
        Retenciones aprobadas para analítica/medición: search_log, eventos y identity_map 90 días; search_stats 12 meses; name_cache 180 días.
      </p>
      <p style={S.p}>
        Otras retenciones (cuenta activa, correo entrante, logs y copias de seguridad, y configuración de analítica)
        están pendientes de definir y revisión legal. [Pendiente de completar y revisión legal antes de publicar]
      </p>
      <p style={S.p}>
        Si eliminas tu cuenta de Nartalis, se eliminan la cuenta y los datos de espacio asociados en el servicio,
        y se aplican las eliminaciones técnicas previstas en el código para registros vinculados. Esta acción no elimina los avisos de Vigila.
      </p>

      <h2 style={S.h2}>6. Derechos</h2>
      <p style={S.p}>
        Puedes solicitar acceso, rectificación, supresión, oposición, limitación y portabilidad cuando proceda,
        escribiendo a <strong style={S.strong}>privacidad@nartalis.com</strong>.
      </p>
      <p style={S.p}>
        Si tienes cuenta de Nartalis, puedes exportar tus datos y eliminar tu cuenta desde tu espacio personal
        (requiere inicio de sesión y confirmación de contraseña). Si tu cuenta no tiene contraseña de Nartalis,
        contacta en <strong style={S.strong}>privacidad@nartalis.com</strong>.
      </p>
      <p style={S.p}>
        Para Vigila, puedes darte de baja desde los enlaces incluidos en los correos o solicitar la baja total escribiendo desde el correo afectado.
        La información completa sobre verificación de identidad y plazos de respuesta está pendiente de completar y revisión legal.
        [Pendiente de completar y revisión legal antes de publicar]
      </p>

      <h2 style={S.h2}>7. Seguridad</h2>
      <p style={S.p}>
        Aplicamos medidas técnicas y organizativas razonables para proteger los datos. La descripción completa de medidas,
        bases jurídicas y transferencias internacionales está pendiente de completar y revisión legal.
        [Pendiente de completar y revisión legal antes de publicar]
      </p>

      <hr style={S.hr} />

      <p style={S.p}>
        Para cualquier duda sobre privacidad, escribe a <strong style={S.strong}>privacidad@nartalis.com</strong>.
        Para contacto general, puedes usar <strong style={S.strong}>info@nartalis.com</strong>.
      </p>
    </div>
  );
}
