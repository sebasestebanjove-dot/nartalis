"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
export default function SaveToBotiquinButton({nregistro,nombre}:{nregistro?:string|null;nombre:string}){
 const [state,setState]=useState<"loading"|"saved"|"ready"|"login"|"error">("loading");
 useEffect(()=>{if(!nregistro){setState("error");return}
  fetch("/api/espacio/medicamentos/"+encodeURIComponent(nregistro),{cache:"no-store"}).then(r=>r.json()).then(d=>setState(d.saved?"saved":"ready")).catch(()=>setState("ready"));
 },[nregistro]);
 async function save(){
  if(!nregistro)return;
  const r=await fetch("/api/espacio/medicamentos",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({nregistro,nombre})});
  if(r.status===401){setState("login");return}
  if(r.ok)setState("saved");else setState("error");
 }
 const box={background:"#fff",borderRadius:28,padding:"22px 24px",boxShadow:"0 18px 45px rgba(6,78,59,.10)",color:"#064e3b"} as const;
 const btn={border:0,background:"#065f46",color:"#fff",borderRadius:999,padding:"13px 20px",fontWeight:800,cursor:"pointer",textDecoration:"none",display:"inline-block"} as const;
 if(state==="saved")return <div style={box}><strong>✓ En Mi botiquín</strong><p style={{margin:"10px 0 18px",lineHeight:1.5}}>Ya está guardado en Nartalis-Protege.</p><Link href="/espacio" style={btn}>Ver Mi botiquín</Link></div>;
 if(state==="login")return <div style={box}><strong>Guárdalo en tu botiquín</strong><p style={{margin:"10px 0 18px",lineHeight:1.5}}>Para guardar medicamentos necesitas una cuenta gratuita de Nartalis-Protege.</p><div style={{display:"flex",gap:10,flexWrap:"wrap"}}><Link href="/registro" style={btn}>Crear mi botiquín gratis</Link><Link href="/login" style={{...btn,background:"#fff",color:"#065f46",border:"1px solid #065f46"}}>Ya tengo cuenta</Link></div></div>;
 return <div style={box}><strong>¿Es tu medicamento?</strong><p style={{margin:"10px 0 18px",lineHeight:1.5}}>Guárdalo en Nartalis-Protege para tenerlo siempre a mano.</p><button onClick={save} disabled={state==="loading"} style={btn}>{state==="loading"?"Comprobando…":"Guardar en Mi botiquín"}</button>{state==="error"&&<p style={{margin:"10px 0 18px",lineHeight:1.5}}>No se pudo guardar. Inténtalo de nuevo.</p>}</div>;
}
