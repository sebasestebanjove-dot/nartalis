"use client";

import Link from "next/link";
import { Bell, BriefcaseMedical, Home, Search } from "lucide-react";
import styles from "../farma/busca.module.css";

export default function VigilaMobileNav() {
  return (
    <nav className={styles.bottomNav} aria-label="Navegaci?n inferior">
      <Link href="/"><Home/>Inicio</Link>
      <Link href="/buscar"><Search/>Busca</Link>
      <Link className={styles.active} href="/vigila"><Bell/>Vigila</Link>
      <Link href="/registro"><BriefcaseMedical/>Protege</Link>
    </nav>
  );
}
