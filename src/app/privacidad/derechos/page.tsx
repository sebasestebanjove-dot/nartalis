import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacidad y derechos | Nartalis",
  description: "Cómo ejercer tus derechos de privacidad en Nartalis y cómo darte de baja de los avisos de Vigila.",
  robots: { index: true, follow: true },
};

const H2 = ({ children }: { children: React.ReactNode }) => (
  <h2 style={{ fontSize: "1.1rem", fontWeight: 700, color: "#134E4A", marginTop: "2rem", marginBottom: "0.75rem" }}>
    {children}
  </h2>
);

const P = ({ children }: { children: React.ReactNode }) => (
  <p style={{ marginBottom: "0.75rem", color: "#1F2937" }}>{children}</p>
);

const Ul = ({ items }: { items: React.ReactNode[] }) => (
  <ul style={{ paddingLeft: "1.25rem", marginBottom: "0.75rem", color: "#1F2937" }}>
    {items.map((item, i) => <li key={i} style={{ marginBottom: "0.25rem" }}>{item}</li>)}
  </ul>
);

const linkStyle: React.CSSProperties = { color: "#0F766E", textDecoration: "underline", textUnderlineOffset: "2px" };

export default function PrivacidadDerechosPage() {
  return (
    <main style={{ minHeight: "100vh", background: "#F6FAF9", padding: "2rem 1rem 4rem", fontFamily: "system-ui, sans-serif" }}>
      <div style={{ maxWidth: "720px", margin: "0 auto", background: "#FFFFFF", border: "1px solid #DCEAE7", borderRadius: 16, padding: "2rem 1.5rem", lineHeight: 1.7, color: "#1F2937", boxShadow: "0 1px 2px rgba(15,23,42,0.03)" }}>
        <h1 style={{ fontSize: "1.75rem", fontWeight: 700, marginBottom: "0.5rem", color: "#134E4A", lineHeight: 1.25 }}>Privacidad y derechos</h1>
        <p style={{ fontSize: "0.9rem", color: "#526160", marginBottom: "2rem" }}>Información práctica sobre cómo contactar y ejercer derechos de privacidad</p>

        <P>
          Esta página explica cómo puedes ejercer tus derechos de protección de datos en relación con Nartalis y cómo pedir la baja de los avisos de Nartalis Vigila.
        </P>

        <H2>Canal de contacto</H2>
        <P>
          Responsable: <strong>XXXX</strong> (NIF/CIF: <strong>XXXX</strong>, domicilio: <strong>XXXX, XXXX, España</strong>).
        </P>
        <P>
          Puedes escribir a <a href="mailto:privacidad@nartalis.com" style={linkStyle}>privacidad@nartalis.com</a> para solicitudes de privacidad o derechos.
        </P>
        <P>
          Si tu solicitud se refiere a avisos de Nartalis Vigila, te recomendamos escribir desde el correo afectado para poder localizar la suscripción.
        </P>

        <H2>Derechos que puedes ejercer</H2>
        <P>Según tu situación y la normativa aplicable, puedes solicitar:</P>
        <Ul items={[
          "Acceso a los datos personales que tratamos sobre ti.",
          "Rectificación si algún dato es incorrecto.",
          "Supresión cuando proceda.",
          "Oposición o limitación del tratamiento en los casos previstos.",
          "Portabilidad cuando sea aplicable.",
        ]} />
        <P>
          Cuando recibamos una solicitud, podremos pedir la información mínima necesaria para verificar la identidad y proteger frente a solicitudes abusivas o no autorizadas.
        </P>

        <H2>Cuenta de Nartalis y espacio personal</H2>
        <P>
          Si tienes cuenta de Nartalis, desde tu espacio personal puedes descargar una copia de tus datos de cuenta y eliminar tu cuenta. Estas acciones requieren haber iniciado sesión y confirmar tu contraseña de Nartalis.
        </P>
        <P>
          Si tu cuenta se creó con un proveedor externo y no tienes contraseña de Nartalis, escribe a <a href="mailto:privacidad@nartalis.com" style={linkStyle}>privacidad@nartalis.com</a> para ejercer tus derechos.
        </P>
        <P>
          La cuenta/espacio de Nartalis y los avisos de Nartalis Vigila se gestionan por separado. Eliminar tu cuenta de Nartalis no da de baja automáticamente los avisos de Vigila.
        </P>

        <H2>Baja de avisos de Nartalis Vigila</H2>
        <P>
          Si solo quieres dejar de recibir avisos, la vía más rápida es usar el enlace de baja incluido en cualquier correo de Vigila.
        </P>
        <P>
          Si quieres dar de baja <strong>todos</strong> los avisos asociados a un mismo correo, usa el enlace &quot;Darte de baja de todos los avisos de este correo&quot; incluido en los correos de Vigila. También puedes solicitarlo escribiendo a <a href="mailto:privacidad@nartalis.com" style={linkStyle}>privacidad@nartalis.com</a> desde el correo afectado.
        </P>

        <H2>Información adicional</H2>
        <P>
          Para más detalles sobre tratamientos, finalidades y conservación, consulta la <Link href="/politica-de-privacidad" style={linkStyle}>Política de Privacidad</Link>.
        </P>
        <p style={{ marginBottom: "0.75rem", fontSize: "0.9rem", color: "#526160" }}>
          Esta página tiene carácter informativo y no sustituye el asesoramiento legal. La información legal completa del responsable y los plazos de respuesta aplicables se publicarán en la documentación legal correspondiente. [Pendiente de completar y revisión legal antes de publicar]
        </p>
      </div>
    </main>
  );
}
