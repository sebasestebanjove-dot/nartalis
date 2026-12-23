"use client";

import Link from "next/link";
import { Bell, Home, Search, User } from "lucide-react";
import styles from "./vigila.module.css";

type Props = { active: "list" | "detail"; onChange: (tab: "list" | "detail") => void; hasSelection: boolean };

export default function VigilaMobileNav({ active, onChange, hasSelection }: Props) {
  return (
    <nav className={styles.mobileNav} aria-label="Navegación Vigila">
      <Link href="/" className={styles.mobileLink}><Home size={18} /><span>Inicio</span></Link>
      <span className={styles.mobileLink} aria-disabled="true" title="Próximamente" style={{ opacity: 0.45, filter: 'grayscale(1)', cursor: 'not-allowed' }}><User size={18} /><span>Botiquín</span></span>
      <button type="button" onClick={() => onChange("detail")} className={`${styles.mobileBtn} ${active === "detail" ? styles.mobileActive : ""}`} aria-current={active === "detail" ? "page" : undefined}>
        <Bell size={18} /><span>{hasSelection ? "Alerta" : "Alertas"}</span>
      </button>
      <button type="button" onClick={() => onChange("list")} className={`${styles.mobileBtn} ${active === "list" ? styles.mobileActive : ""}`} aria-current={active === "list" ? "page" : undefined}>
        <Search size={18} /><span>Buscar</span>
      </button>
    </nav>
  );
}
