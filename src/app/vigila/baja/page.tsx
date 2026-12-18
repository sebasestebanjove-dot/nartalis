import type { Metadata } from "next";
import VigilaTokenActionForm from "@/components/vigila/VigilaTokenActionForm";
import styles from "@/components/vigila/vigila.module.css";

export const metadata: Metadata = {
  title: "Baja de aviso | Nartalis Vigila",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function VigilaBajaPage({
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
          <h1 className={styles.h1} style={{ fontSize: "clamp(28px,4vw,36px)" }}>Darte de baja del aviso</h1>
          <p className={styles.lead}>
            Si confirmas la baja, dejarás de recibir correos sobre esta presentación concreta.
          </p>
          <div style={{ marginTop: 20 }}>
            <VigilaTokenActionForm token={token} action="unsubscribe" />
          </div>
        </div>
      </div>
    </main>
  );
}
