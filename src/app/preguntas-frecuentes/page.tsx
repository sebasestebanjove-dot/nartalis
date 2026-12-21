import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Preguntas Frecuentes - Nartalis',
  description: 'Respuestas a las preguntas más frecuentes sobre Nartalis: cómo funciona el buscador, cuenta, Vigila, privacidad y más.',
  robots: { index: true, follow: true },
  alternates: { canonical: 'https://nartalis.com/preguntas-frecuentes' },
  openGraph: {
    title: 'Preguntas Frecuentes - Nartalis',
    description: 'Respuestas a las preguntas más frecuentes sobre Nartalis: cómo funciona el buscador, cuenta, Vigila, privacidad y más.',
    url: 'https://nartalis.com/preguntas-frecuentes',
    siteName: 'Nartalis',
    locale: 'es_ES',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Preguntas Frecuentes - Nartalis',
    description: 'Respuestas a las preguntas más frecuentes sobre Nartalis: cómo funciona el buscador, cuenta, Vigila, privacidad y más.',
  },
};

const S = {
  page: { maxWidth: 720, margin: '0 auto', padding: '3rem 1.5rem', width: '100%' as const },
  h1: { fontSize: '1.8rem', fontWeight: 700, marginBottom: '1.5rem', color: '#EDEDED' },
  p: { fontSize: '0.9rem', lineHeight: 1.7, color: '#A0AEC0', marginBottom: '2rem' },
  faqItem: { borderBottom: '1px solid #1e293b', padding: '0' as const },
  question: {
    width: '100%' as const, background: 'none', border: 'none', padding: '1rem 0',
    fontSize: '0.95rem', fontWeight: 600, color: '#EDEDED', cursor: 'pointer',
    fontFamily: 'inherit', textAlign: 'left' as const, display: 'flex',
    justifyContent: 'space-between', alignItems: 'center', gap: '1rem',
  },
  answer: {
    padding: '0 0 1.25rem 0', fontSize: '0.88rem', lineHeight: 1.7, color: '#A0AEC0',
  },
  strong: { color: '#EDEDED', fontWeight: 600 },
  link: { color: '#6748FD', textDecoration: 'underline', cursor: 'pointer' },
};

const faqs = [
  {
    q: '¿Qué es Nartalis?',
    a: 'Nartalis es un buscador informativo de medicamentos que te permite consultar información sobre medicamentos autorizados en España. La información procede de la Agencia Española de Medicamentos y Productos Sanitarios (AEMPS) a través de su portal CIMA.',
  },
  {
    q: '¿Los datos que mostráis son oficiales?',
    a: 'Sí. La información mostrada procede de AEMPS/CIMA. No obstante, te recomendamos consultar siempre el prospecto oficial y la información oficial de la AEMPS para la información más actualizada.',
  },
  {
    q: '¿Sustituye Nartalis a un médico o farmacéutico?',
    a: 'No. Nartalis es una herramienta informativa y divulgativa. En ningún caso sustituye el consejo, diagnóstico o tratamiento de un profesional sanitario. Si tienes dudas sobre tu medicación, consulta siempre con tu médico o farmacéutico.',
  },
  {
    q: '¿Necesito registrarme para usar Nartalis?',
    a: 'No es necesario para consultar. El buscador y la información pública pueden consultarse sin registro. Si creas una cuenta, podrás usar tu espacio personal para guardar medicamentos y consultar tu historial personal.',
  },
  {
    q: '¿Qué pasa si uso la búsqueda o mi espacio personal?',
    a: 'Cuando usas la búsqueda o el espacio personal, Nartalis puede registrar datos técnicos y de uso necesarios para el funcionamiento y la mejora del servicio (por ejemplo, consultas, resultado, identificadores técnicos y, si has iniciado sesión, la relación con tu cuenta). El detalle y opciones disponibles están en la <a href="/politica-de-privacidad" style="color:#A1D6C8;text-decoration:underline">Política de Privacidad</a> y en <a href="/privacidad/derechos" style="color:#A1D6C8;text-decoration:underline">Privacidad y derechos</a>.',
  },
  {
    q: '¿Puedo exportar o eliminar mi cuenta?',
    a: 'Sí. Si tienes cuenta de Nartalis, desde tu espacio personal puedes exportar tus datos y eliminar tu cuenta. Estas acciones requieren haber iniciado sesión y confirmar tu contraseña de Nartalis. Si tu cuenta no tiene contraseña de Nartalis, escribe a <strong style="color:#EDEDED">privacidad@nartalis.com</strong>.',
  },
  {
    q: '¿Qué es Nartalis Vigila?',
    a: 'Nartalis Vigila es una funcionalidad para solicitar avisos por correo sobre cambios del estado oficial de suministro AEMPS/CIMA de una presentación concreta. La cuenta de Nartalis y Vigila se gestionan por separado.',
  },
  {
    q: '¿Cómo me doy de baja de los avisos de Vigila?',
    a: 'Puedes usar el enlace de baja incluido en los correos de Vigila. Si quieres dar de baja todos los avisos asociados a un mismo correo, usa el enlace de baja total incluido en esos correos o escribe a <strong style="color:#EDEDED">privacidad@nartalis.com</strong> desde el correo afectado.',
  },
  {
    q: '¿Cómo puedo contactar con vosotros?',
    a: 'Para contacto general, escribe a <strong style="color:#EDEDED">info@nartalis.com</strong>. Para privacidad y derechos, escribe a <strong style="color:#EDEDED">privacidad@nartalis.com</strong>.',
  },
];

function FaqItem({ question, answer, index }: { question: string; answer: string; index: number }) {
  const id = `faq-${index}`;
  return (
    <div style={S.faqItem}>
      <details id={id}>
        <summary style={S.question}>
          <span>{question}</span>
          <span style={{ fontSize: '0.8rem', color: '#66748A', flexShrink: 0 }}>+</span>
        </summary>
        <div style={S.answer} dangerouslySetInnerHTML={{ __html: answer }} />
      </details>
    </div>
  );
}

export default function FAQPage() {
  const faqLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map(({ q, a }) => ({
      '@type': 'Question',
      name: q,
      acceptedAnswer: {
        '@type': 'Answer',
        text: a.replace(/<[^>]*>/g, ''),
      },
    })),
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqLd) }}
      />
      <div style={S.page}>
      <h1 style={S.h1}>Preguntas Frecuentes</h1>
      <p style={S.p}>
        Respuestas a las dudas más comunes sobre Nartalis. Si no encuentras lo que buscas,
        escríbenos a <strong style={S.strong}>info@nartalis.com</strong>. Para privacidad y derechos,
        usa <strong style={S.strong}>privacidad@nartalis.com</strong>.
      </p>

      <div>
        {faqs.map((faq, i) => (
          <FaqItem key={i} question={faq.q} answer={faq.a} index={i} />
        ))}
      </div>
      </div>
    </>
  );
}
