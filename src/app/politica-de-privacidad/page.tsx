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

      <h2 style={S.h2}>1. Responsable</h2>
      <ul style={S.ul}>
        <li style={S.li}><strong style={S.strong}>Responsable:</strong> XXXX</li>
        <li style={S.li}><strong style={S.strong}>NIF/CIF:</strong> XXXX</li>
        <li style={S.li}><strong style={S.strong}>Domicilio:</strong> XXXX, XXXX, España</li>
        <li style={S.li}><strong style={S.strong}>Contacto de privacidad:</strong> privacidad@nartalis.com</li>
        <li style={S.li}><strong style={S.strong}>Contacto general:</strong> info@nartalis.com</li>
      </ul>

      <h2 style={S.h2}>2. Contacto</h2>
      <p style={S.p}>
        Para ejercer derechos o resolver dudas sobre privacidad, escribe a{' '}
        <strong style={S.strong}>privacidad@nartalis.com</strong>. Para cuestiones generales del servicio,
        puedes escribir a <strong style={S.strong}>info@nartalis.com</strong>.
      </p>

      <h2 style={S.h2}>3. Datos</h2>
      <ul style={S.ul}>
        <li style={S.li}><strong style={S.strong}>Cuenta/espacio:</strong> datos de cuenta e identificación necesarios para el acceso, y datos que guardas en tu espacio (medicamentos guardados/historial personal) cuando usas esas funciones.</li>
        <li style={S.li}><strong style={S.strong}>Búsquedas y eventos:</strong> datos técnicos/uso de búsqueda y eventos de producto solo cuando aceptas la analítica opcional y fuera de rutas sensibles.</li>
        <li style={S.li}><strong style={S.strong}>Vigila:</strong> correo y CN del medicamento solicitado, junto con datos necesarios para gestionar la suscripción y avisos.</li>
        <li style={S.li}><strong style={S.strong}>Tokens:</strong> tokens técnicos de confirmación, baja y acciones de Vigila, tratados de forma segura.</li>
        <li style={S.li}><strong style={S.strong}>Correos entrantes:</strong> mensajes y metadatos necesarios para atender solicitudes que envíes a los canales de contacto.</li>
      </ul>

      <h2 style={S.h2}>4. Finalidades/bases</h2>
      <ul style={S.ul}>
        <li style={S.li}><strong style={S.strong}>Cuenta:</strong> prestar y gestionar tu cuenta/espacio personal.</li>
        <li style={S.li}><strong style={S.strong}>Consentimiento Vigila:</strong> gestionar la solicitud, confirmación, avisos y bajas de Nartalis Vigila.</li>
        <li style={S.li}><strong style={S.strong}>Consentimiento analítica:</strong> medir uso del servicio de forma opcional cuando lo aceptas.</li>
        <li style={S.li}><strong style={S.strong}>Seguridad:</strong> prevenir abuso, proteger el servicio y mantener trazabilidad técnica necesaria.</li>
        <li style={S.li}><strong style={S.strong}>Derechos:</strong> atender solicitudes de privacidad y ejercicio de derechos.</li>
      </ul>

      <h2 style={S.h2}>5. Encargados</h2>
      <p style={S.p}>
        Pueden intervenir proveedores necesarios para prestar el servicio, entre ellos:
      </p>
      <ul style={S.ul}>
        <li style={S.li}><strong style={S.strong}>Vercel:</strong> alojamiento/infraestructura.</li>
        <li style={S.li}><strong style={S.strong}>Neon:</strong> base de datos.</li>
        <li style={S.li}><strong style={S.strong}>Resend:</strong> envío de correos.</li>
        <li style={S.li}><strong style={S.strong}>GA4:</strong> analítica solo si aceptas la analítica opcional.</li>
        <li style={S.li}><strong style={S.strong}>OpenAI:</strong> solo transcripción de voz en servidor cuando usas esa función.</li>
      </ul>

      <h2 style={S.h2}>6. Transferencias</h2>
      <p style={S.p}>
        <strong style={S.strong}>XXXX pendiente DPA/región.</strong> La información completa sobre transferencias internacionales,
        garantías y documentación de encargados está pendiente de revisión legal.
      </p>

      <h2 style={S.h2}>7. Retenciones</h2>
      <p style={S.p}>
        Se aplican las retenciones ya aprobadas para Vigila y analítica en la configuración actual del servicio.
        Las retenciones adicionales y el detalle legal completo quedan pendientes de revisión legal.
      </p>

      <h2 style={S.h2}>8. Derechos y baja Vigila/baja total</h2>
      <p style={S.p}>
        Puedes solicitar acceso, rectificación, supresión, oposición, limitación y portabilidad cuando proceda escribiendo a{' '}
        <strong style={S.strong}>privacidad@nartalis.com</strong>.
      </p>
      <p style={S.p}>
        En Vigila puedes usar la baja desde los enlaces de los correos o solicitar la baja total asociada a tu correo.
        La eliminación de cuenta/espacio de Nartalis y la baja de Vigila son acciones separadas.
      </p>

      <h2 style={S.h2}>9. Cookies y preferencias</h2>
      <p style={S.p}>
        Puedes aceptar o rechazar la analítica opcional y cambiar tu elección desde las preferencias de cookies.
        Consulta la <Link href="/politica-de-cookies" style={{ color: '#93C5FD', textDecoration: 'underline' }}>Política de cookies</Link> para el detalle.
      </p>

      <h2 style={S.h2}>10. Fecha</h2>
      <p style={S.p}>
        <strong style={S.strong}>Última actualización:</strong> pendiente de revisión legal.
      </p>

      <hr style={S.hr} />

      <p style={S.p}>
        Para cualquier duda sobre privacidad, escribe a <strong style={S.strong}>privacidad@nartalis.com</strong>.
        Para contacto general, puedes usar <strong style={S.strong}>info@nartalis.com</strong>.
      </p>
    </div>
  );
}
