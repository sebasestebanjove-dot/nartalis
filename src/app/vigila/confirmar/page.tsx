import type { Metadata } from "next";
import VigilaTokenActionForm from "@/components/vigila/VigilaTokenActionForm";
import styles from "@/components/vigila/vigila.module.css";

export const metadata: Metadata = {
  title: "Confirmar aviso | Nartalis Vigila",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function VigilaConfirmarPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const sp = await searchParams;
  const raw = Array.isArray(sp.token) ? sp.token[0] : sp.token;
  const token = typeof raw === "string" ? raw : null;

  return (
    <main className={styles.page}>
      <div className={styles.shell} style={{ maxWidth: 760 }}>
        <div className={styles.panel}>
          <p className={styles.kicker}>Nartalis Vigila</p>
          <h1 className={styles.h1} style={{ fontSize: "clamp(28px,4vw,36px)" }}>Confirmar aviso por correo</h1>
          <p className={styles.lead}>
            Esta confirmación activa el aviso para una presentación concreta. Nartalis no garantiza stock en farmacia ni recomienda sustituciones.
          </p>
          <div style={{ marginTop: 20 }}>
            <VigilaTokenActionForm token={token} action="confirm" />
          </div>
        </div>
      </div>
    </main>
  );
}
