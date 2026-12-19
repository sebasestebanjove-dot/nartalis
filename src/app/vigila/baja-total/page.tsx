import type { Metadata } from "next";
import VigilaUnsubscribeAllForm from "@/components/vigila/VigilaUnsubscribeAllForm";
import styles from "@/components/vigila/vigila.module.css";

export const metadata: Metadata = {
  title: "Baja total de avisos | Nartalis Vigila",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function VigilaBajaTotalPage({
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
          <h1 className={styles.h1} style={{ fontSize: "clamp(28px,4vw,36px)" }}>Darte de baja de todos los avisos</h1>
          <p className={styles.lead}>
            Si confirmas la baja total, dejarás de recibir correos de Nartalis Vigila para todas las presentaciones asociadas a este correo.
          </p>
          <div style={{ marginTop: 20 }}>
            <VigilaUnsubscribeAllForm token={token} />
          </div>
        </div>
      </div>
    </main>
  );
}
