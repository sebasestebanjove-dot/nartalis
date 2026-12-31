import Link from "next/link";
import HeaderAuthActions from '@/components/auth/HeaderAuthActions';
import { Bell, BriefcaseMedical, Headphones, Home, Lock, Ban, Search, ShieldCheck } from "lucide-react";
import styles from "./busca.module.css";

export default function BuscaShell({ children }: { children: React.ReactNode }) {
  return (
    <main className={styles.shell}>
      <header className={styles.topbar}>
        <Link href="/" className={styles.brand}><span className={styles.brandMark} />Nartalis</Link>
        <nav className={styles.nav} aria-label="NavegaciÃ³n principal">
          <Link href="/">Inicio</Link><Link className={styles.active} href="/buscar">Busca</Link><Link href="/vigila">Vigila</Link><Link href="/protege">Protege</Link><Link href="/politica-de-privacidad">Privacidad</Link><HeaderAuthActions loginClassName={styles.access} />
        </nav>
      </header>
      <section className={`${styles.hero} busca-hero`}>
        <div className={styles.heroLeft}>
          <span className={styles.kicker}><Search size={16}/> Busca Â· Prospectos oficiales</span>
          <h1>BUSCA</h1>
          <p className={styles.sub}>Prospectos y fichas oficiales</p>
          <div className={`${styles.searchSlot} busca-search-slot`}>{children}</div><p className={`${styles.searchHelp} busca-search-help`}>Busca por nombre comercial, cÃ³digo nacional o principio activo.</p>
        </div>
        <div className={`${styles.heroArt} busca-hero-art`} aria-hidden="true"><img src="/diseno/busca-hero.webp" alt="" /></div>
      </section>
      <section className={styles.featureGrid}>
        <article><span><ShieldCheck/></span><h3>Fuentes oficiales AEMPS/CIMA</h3><p>InformaciÃ³n verificada y actualizada</p></article>
        <article><span><Headphones/></span><h3>Escucha el prospecto</h3><p>Lee o escucha la informaciÃ³n en audio</p></article>
        <article><span><Bell/></span><h3>Vigila suministro</h3><p>Te avisamos si hay cambios</p></article>
        <article><span><BriefcaseMedical/></span><h3>Protege tu botiquÃ­n</h3><p>Guarda tus medicamentos de forma segura</p></article>
      </section>
      <div className={styles.trust}><span><ShieldCheck size={16}/> InformaciÃ³n oficial AEMPS/CIMA</span><span><Ban size={16}/> Sin publicidad</span><span><Lock size={16}/> Tus datos protegidos</span></div>
      <p className={styles.notice}>Nartalis no sustituye la consulta a ningÃºn mÃ©dico ni farmacÃ©utico.</p>
      <nav className={styles.bottomNav} aria-label="NavegaciÃ³n inferior"><Link href="/"><Home/>Inicio</Link><Link className={styles.active} href="/buscar"><Search/>Busca</Link><Link href="/vigila"><Bell/>Vigila</Link><Link href="/protege"><BriefcaseMedical/>Protege</Link></nav>
      <style>{`
        @media (max-width: 820px) {
          .busca-search-slot { height: auto !important; overflow: visible !important; width: 100% !important; max-width: 100% !important; }
          .busca-search-slot .farma-search-initial { width: 100% !important; max-width: 100% !important; align-items: stretch !important; margin: 0 !important; padding: 0 !important; }
          .busca-search-slot .farma-search-card { width: 100% !important; max-width: 100% !important; margin: 0 !important; box-sizing: border-box !important; }
          .busca-search-slot .farma-search-card > div { width: 100% !important; max-width: 100% !important; box-sizing: border-box !important; }
          .busca-search-slot .farma-hero-block,
          .busca-search-slot .farma-hero-sub-old { display: none !important; }
          .busca-search-slot .farma-examples { width: 100% !important; max-width: 100% !important; }
          .busca-search-help { margin: 14px 0 0 0 !important; max-width: 100% !important; }
          .busca-hero-art { margin-top: 10px !important; height: 220px !important; }
        }
      `}</style>
    </main>
  );
}

