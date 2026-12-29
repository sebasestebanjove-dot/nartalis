import Link from 'next/link';
import { Bell, BriefcaseMedical, Home, Search } from 'lucide-react';
import ProspectoScreen from '@/components/farma/screens/ProspectoScreen';
import styles from '@/components/farma/busca.module.css';

type Props = {
  searchParams: Promise<{ nregistro?: string; tipo?: string }>;
};

export default async function BuscarDocumentoPage({ searchParams }: Props) {
  const sp = await searchParams;
  const nregistro = (sp.nregistro || '').trim();
  const tipo = sp.tipo === 'ficha' ? 'ficha' : 'prospecto';

  return (
    <main className={styles.shell} style={{ minHeight: '100dvh', paddingBottom: 40 }}>
      <header className={styles.topbar}>
        <Link href="/" className={styles.brand}><span className={styles.brandMark} />Nartalis</Link>
        <nav className={styles.nav} aria-label="Navegaci?n principal">
          <Link href="/">Inicio</Link>
          <Link className={styles.active} href="/buscar">Busca</Link>
          <Link href="/vigila">Vigila</Link>
          <Link href="/registro">Protege</Link>
          <Link href="/politica-de-privacidad">Privacidad</Link>
          <Link className={styles.access} href="/login">Acceder</Link>
        </nav>
      </header>

      <div style={{ maxWidth: 1240, margin: '18px auto 0', width: '100%' }}>
        {nregistro ? (
          <ProspectoScreen nregistro={nregistro} tipoInicial={tipo} />
        ) : (
          <div style={{ background: '#fff', borderRadius: 28, padding: 24, color: '#064e3b' }}>
            <p>Falta el n?mero de registro del medicamento.</p>
            <Link href="/buscar" style={{ color: '#065f46', fontWeight: 800, textDecoration: 'none' }}>Volver a buscar</Link>
          </div>
        )}
      </div>

      <nav className={styles.bottomNav} aria-label="Navegaci?n inferior">
        <Link href="/"><Home/>Inicio</Link>
        <Link className={styles.active} href="/buscar"><Search/>Busca</Link>
        <Link href="/vigila"><Bell/>Vigila</Link>
        <Link href="/registro"><BriefcaseMedical/>Protege</Link>
      </nav>
    </main>
  );
}
