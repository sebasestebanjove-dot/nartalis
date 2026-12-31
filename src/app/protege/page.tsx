import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Bell, BriefcaseMedical, ChevronRight, FileText, Home, Lock, Plus, Search, ShieldCheck } from 'lucide-react';
import { getNartalisSession } from '@/lib/auth';
import HeaderAuthActions from '@/components/auth/HeaderAuthActions';
import styles from './protege.module.css';

export const dynamic = 'force-dynamic';

export default async function ProtegePage() {
  const user = await getNartalisSession();
  if (user) redirect('/espacio');
  return (
    <div className={styles.page}>
      <header className={styles.topbar}>
        <Link href="/" className={styles.brand}><span className={styles.brandMark} />Nartalis</Link>
        <nav className={styles.nav}>
          <Link href="/">Inicio</Link><Link href="/buscar">Busca</Link><Link href="/vigila">Vigila</Link>
          <Link className={styles.active} href="/protege">Protege</Link>
          <Link href="/politica-de-privacidad">Privacidad</Link>
          <HeaderAuthActions loginClassName={styles.access} />
        </nav>
      </header>
      <main className={styles.hero}>
        <section className={styles.copy}>
          <p className={styles.kicker}>PROTEGE</p>
          <h1>Botiquín<br />personal</h1>
          <p className={styles.lead}>Guarda tus medicamentos en un solo lugar y accede rápido a su prospecto, ficha y avisos de suministro.</p>
          <Link className={styles.primary} href="/registro">Crear mi botiquín gratis <ChevronRight size={22} /></Link>
          <Link className={styles.secondary} href="/login">Ya tengo cuenta</Link>
          <div className={styles.mini}><span><ShieldCheck size={16} /> Gratis</span><span><Search size={16} /> Sin registro para explorar</span><span><Lock size={16} /> Tus datos protegidos</span></div>
        </section>
        <section className={styles.visual} aria-hidden="true">
          <div className={styles.circleOne} /><div className={styles.circleTwo} />
          <div className={styles.bag}><span className={styles.handle} /><Plus size={92} strokeWidth={3} /></div>
          <span className={`${styles.float} ${styles.floatOne}`}><Plus size={20} /></span>
          <span className={`${styles.float} ${styles.floatTwo}`}><ShieldCheck size={20} /></span>
          <span className={`${styles.float} ${styles.floatThree}`}><Bell size={20} /></span>
        </section>
        <section className={styles.cards}>
          <article><ShieldCheck /><div><h2>Tus datos protegidos</h2><p>Solo tú decides qué guardas.</p></div></article>
          <article><FileText /><div><h2>Prospecto y ficha oficiales</h2><p>Información de la AEMPS/CIMA.</p></div></article>
          <article><Bell /><div><h2>Avisos de suministro</h2><p>Te avisamos si hay cambios.</p></div></article>
        </section>
        <p className={styles.notice}>ⓘ Nartalis no sustituye la consulta a ningún médico ni farmacéutico.</p>
      </main>
      <nav className={styles.bottomNav}>
        <Link href="/"><Home />Inicio</Link><Link href="/buscar"><Search />Busca</Link>
        <Link href="/vigila"><Bell />Vigila</Link><Link className={styles.active} href="/protege"><BriefcaseMedical />Protege</Link>
      </nav>
    </div>
  );
}
