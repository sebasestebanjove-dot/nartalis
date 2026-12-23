"use client";

import { Bell } from "lucide-react";
import styles from "./vigila.module.css";

export default function VigilaEmptyState() {
  return (
    <div className={styles.empty}>
      <div className={styles.emptyIcon}><Bell size={28} /></div>
      <h2 className={styles.emptyTitle}>Elige un medicamento para empezar</h2>
      <p className={styles.emptyText}>Busca por nombre y selecciona la presentación concreta. Te mostraremos si la AEMPS comunica un problema de suministro activo para ese CN.</p>
      <div className={styles.emptySteps}>
        <div className={styles.step}><span className={styles.stepNum}>1</span><span>Busca el medicamento</span></div>
        <div className={styles.step}><span className={styles.stepNum}>2</span><span>Selecciona la presentación (CN)</span></div>
        <div className={styles.step}><span className={styles.stepNum}>3</span><span>Revisa el estado y activa el aviso</span></div>
      </div>
    </div>
  );
}
