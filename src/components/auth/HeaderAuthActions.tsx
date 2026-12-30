"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
type Props = { className?: string; loginClassName?: string; onLogoutRedirect?: string };
export default function HeaderAuthActions({ className, loginClassName, onLogoutRedirect = "/" }: Props) {
  const [label, setLabel] = useState("");
  const [ready, setReady] = useState(false);
  useEffect(() => {
    fetch("/api/auth/session", { cache: "no-store" }).then(r => r.json()).then(data => {
      const user = data && data.authenticated ? data.user : null;
      setLabel(user ? String(user.name || user.email || "Mi cuenta").split("@")[0].slice(0, 18) : "");
      setReady(true);
    }).catch(() => { setLabel(""); setReady(true); });
  }, []);
  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    window.location.assign(onLogoutRedirect);
  }
  if (!ready || !label) return <Link className={loginClassName} href="/login">Acceder</Link>;
  return (
    <span className={className} style={{ display: "inline-flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
      <span style={{ fontSize: 13, color: "#48635a", maxWidth: 160, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{label}</span>
      <Link href="/espacio" style={{ fontSize: 13, fontWeight: 750, color: "#0f766e", textDecoration: "none" }}>Mi botiquín</Link>
      <button type="button" onClick={logout} style={{ border: "none", background: "transparent", padding: 0, fontSize: 13, fontWeight: 700, color: "#5b7068", cursor: "pointer", textDecoration: "underline" }}>Salir</button>
    </span>
  );
}
