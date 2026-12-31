"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
type Props = { className?: string; loginClassName?: string; onLogoutRedirect?: string };
export default function HeaderAuthActions({ className, loginClassName, onLogoutRedirect = "/" }: Props) {
  const [label, setLabel] = useState("");
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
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
    <span className={className} style={{ position:"relative", display:"inline-flex" }}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} style={{display:"inline-flex",alignItems:"center",gap:9,background:"#064e3b",color:"#fff",border:"none",borderRadius:999,padding:"6px 14px 6px 6px",fontWeight:800,cursor:"pointer",boxShadow:"0 6px 16px #064e3b33"}}>
        <span style={{width:30,height:30,borderRadius:"50%",background:"#10b981",display:"grid",placeItems:"center",fontSize:15}}>{label.charAt(0).toUpperCase()}</span>
        <span style={{maxWidth:130,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{label}</span>
        <span aria-hidden="true">▾</span>
      </button>
      {open && <span style={{position:"absolute",right:0,top:"calc(100% + 8px)",background:"#fff",border:"1px solid #d7e8dd",borderRadius:16,boxShadow:"0 16px 36px #064e3b26",padding:8,minWidth:180,zIndex:50,display:"grid"}}>
        <Link href="/espacio" style={{padding:"10px 12px",borderRadius:10,color:"#064e3b",fontWeight:750,textDecoration:"none"}}>Mi botiquín</Link>
        <button type="button" onClick={logout} style={{textAlign:"left",padding:"10px 12px",borderRadius:10,border:"none",background:"transparent",color:"#5b7068",fontWeight:700,cursor:"pointer"}}>Salir</button>
      </span>}
    </span>
  );
}
