import Link from "next/link";
import { Bell, BriefcaseMedical, Headphones, Home, Lock, Ban, Search, ShieldCheck } from "lucide-react";
import styles from "./busca.module.css";

export default function BuscaShell({ children }: { children: React.ReactNode }) {
  return (
    <main className={styles.shell}>
      <header className={styles.topbar}>
        <Link href="/" className={styles.brand}><span className={styles.brandMark} />Nartalis</Link>
        <nav className={styles.nav} aria-label="Navegación principal">
          <Link href="/">Inicio</Link><Link className={styles.active} href="/buscar">Busca</Link><Link href="/vigila">Vigila</Link><Link href="/registro">Protege</Link><Link href="/politica-de-privacidad">Privacidad</Link><Link className={styles.access} href="/login">Acceder</Link>
        </nav>
      </header>
      <section className={styles.hero}>
        <div className={styles.heroLeft}>
          <span className={styles.kicker}><Search size={16}/> Busca · Prospectos oficiales</span>
          <h1>BUSCA</h1>
          <p className={styles.sub}>Prospectos y fichas oficiales</p>
          <div className={styles.searchSlot}>{children}</div><p className={styles.searchHelp}>Busca por nombre comercial, código nacional o principio activo.</p>
        </div>
        <div className={styles.heroArt} aria-hidden="true"><img src="/diseno/busca-hero.webp" alt="" /></div>
      </section>
      <section className={styles.featureGrid}>
        <article><span><ShieldCheck/></span><h3>Fuentes oficiales AEMPS/CIMA</h3><p>Información verificada y actualizada</p></article>
        <article><span><Headphones/></span><h3>Escucha el prospecto</h3><p>Lee o escucha la información en audio</p></article>
        <article><span><Bell/></span><h3>Vigila suministro</h3><p>Te avisamos si hay cambios</p></article>
        <article><span><BriefcaseMedical/></span><h3>Protege tu botiquín</h3><p>Guarda tus medicamentos de forma segura</p></article>
      </section>
      <div className={styles.trust}><span><ShieldCheck size={16}/> Información oficial AEMPS/CIMA</span><span><Ban size={16}/> Sin publicidad</span><span><Lock size={16}/> Tus datos protegidos</span></div>
      <p className={styles.notice}>Nartalis no sustituye la consulta a ningún médico ni farmacéutico.</p>
      <nav className={styles.bottomNav} aria-label="Navegación inferior"><Link href="/"><Home/>Inicio</Link><Link className={styles.active} href="/buscar"><Search/>Busca</Link><Link href="/vigila"><Bell/>Vigila</Link><Link href="/registro"><BriefcaseMedical/>Protege</Link></nav>
    </main>
  );
}
