import type { Metadata } from "next";
import VigilaManageAlerts from "@/components/vigila/VigilaManageAlerts";
import styles from "@/components/vigila/vigila.module.css";

export const metadata: Metadata = {
  title: "Mis avisos | Nartalis-Vigila",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function VigilaMisAvisosPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const sp = await searchParams;
  const raw = Array.isArray(sp.token) ? sp.token[0] : sp.token;
  const token = typeof raw === "string" ? raw : null;

  return (
    <main className={styles.page}>
      <div className={styles.shell} style={{ maxWidth: 980 }}>
        <div className={styles.panel}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "flex-start", flexWrap: "wrap" }}>
            <div>
              <p className={styles.kicker}>Nartalis-Vigila</p>
              <h1 className={styles.h1} style={{ fontSize: "clamp(28px,4vw,36px)" }}>Mis avisos</h1>
            </div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <a href="/vigila" className={styles.docLink}>Volver a Nartalis-Vigila</a>
              <a href="/" className={styles.docLink}>Volver a Inicio</a>
            </div>
          </div>
          <p className={styles.lead}>
            Gestiona tus avisos de suministro. Nartalis no garantiza stock en farmacia ni recomienda sustituciones.
          </p>
          <div style={{ marginTop: 20 }}>
            <VigilaManageAlerts token={token} />
          </div>
        </div>
      </div>
    </main>
  );
}
