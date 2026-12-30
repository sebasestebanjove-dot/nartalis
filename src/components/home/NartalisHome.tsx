"use client";

import Link from "next/link";
import HeaderAuthActions from '@/components/auth/HeaderAuthActions';
import { Search, Bell, Plus, ChevronRight, ShieldCheck, Ban, Lock, Home, BriefcaseMedical } from "lucide-react";
import type { PublicSessionUser } from "@/lib/auth";
import styles from "./home.module.css";

type Props = { user: PublicSessionUser | null };

export default function NartalisHome({ user }: Props) {
  const protegeHref = user ? "/espacio" : "/registro";

  return (
    <div className={styles.page}>
      <header className={styles.topbar}>
        <Link href="/" className={styles.brand} aria-label="Nartalis inicio">
          <span className={styles.brandMark} aria-hidden="true" />
          <span>Nartalis</span>
        </Link>
        <nav className={styles.nav} aria-label="Navegación principal">
          <Link href="/">Inicio</Link>
          <Link href="/buscar">Busca</Link>
          <Link href="/vigila">Vigila</Link>
          <Link href={protegeHref}>Protege</Link>
          <Link href="/politica-de-privacidad">Privacidad</Link>
          <HeaderAuthActions loginClassName={styles.access} />
        </nav>
      </header>

      <main>
        <section className={styles.hero}>
          <h1>Tus medicamentos, claros y vigilados.</h1>
        </section>

        <section className={styles.grid} aria-label="Accesos principales">
          <Link href="/buscar" className={`${styles.card} ${styles.busca}`}>
            <div className={styles.icon} aria-hidden="true"><Search size={34} color="#064e3b" strokeWidth={2} /></div>
            <div className={styles.arrow} aria-hidden="true"><ChevronRight size={28} color="#064e3b" strokeWidth={2} /></div>
            <h2>BUSCA</h2>
            <p>Prospectos oficiales.</p>
            <span className={styles.pill}>Fuentes oficiales AEMPS</span>
            <div className={styles.ghost} aria-hidden="true">BUSCA</div>
          </Link>

          <Link href="/vigila" className={`${styles.card} ${styles.vigila}`}>
            <div className={styles.icon} aria-hidden="true"><Bell size={34} color="#064e3b" strokeWidth={2} /></div>
            <div className={styles.arrow} aria-hidden="true"><ChevronRight size={28} color="#064e3b" strokeWidth={2} /></div>
            <h2>VIGILA</h2>
            <p>Avisos de suministro.</p>
            <span className={styles.pill}>Te avisamos si cambia</span>
            <div className={styles.ghost} aria-hidden="true">VIGILA</div>
          </Link>

          <Link href={protegeHref} className={`${styles.card} ${styles.protege}`}>
            <div className={styles.icon} aria-hidden="true"><Plus size={34} color="#064e3b" strokeWidth={2} /></div>
            <div className={styles.arrow} aria-hidden="true"><ChevronRight size={28} color="#064e3b" strokeWidth={2} /></div>
            <h2>PROTEGE</h2>
            <p>Botiquín personal.</p>
            <span className={styles.pill}>Crea tu botiquín gratis</span>
            <div className={styles.ghost} aria-hidden="true">PROTEGE</div>
          </Link>
        </section>

        <div className={styles.trust} aria-label="Garantías">
          <span><ShieldCheck size={18} color="#064e3b" strokeWidth={2} aria-hidden="true" />Información oficial AEMPS/CIMA</span>
          <span aria-hidden="true">·</span>
          <span><Ban size={18} color="#064e3b" strokeWidth={2} aria-hidden="true" />Sin publicidad</span>
          <span aria-hidden="true">·</span>
          <span><Lock size={18} color="#064e3b" strokeWidth={2} aria-hidden="true" />Tus datos protegidos</span>
        </div>

        <p className={styles.notice}>Nartalis no sustituye la consulta con un médico o farmacéutico.</p>
      </main>

      <nav className={styles.bottomNav} aria-label="Navegación inferior">
        <Link href="/" aria-current="page"><Home size={22} color="#064e3b" strokeWidth={2} aria-hidden="true" /><span>Inicio</span></Link>
        <Link href="/buscar"><Search size={22} color="#064e3b" strokeWidth={2} aria-hidden="true" /><span>Busca</span></Link>
        <Link href="/vigila"><Bell size={22} color="#064e3b" strokeWidth={2} aria-hidden="true" /><span>Vigila</span></Link>
        <Link href={protegeHref}><BriefcaseMedical size={22} color="#064e3b" strokeWidth={2} aria-hidden="true" /><span>Protege</span></Link>
      </nav>
    </div>
  );
}
