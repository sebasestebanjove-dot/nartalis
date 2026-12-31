"use client";
import {useEffect,useMemo,useRef,useState} from "react";
import SaveToBotiquinButton from "@/components/espacio/SaveToBotiquinButton";
type S={id:string;title:string;text:string};
export default function ProspectoScreen({nregistro,tipoInicial="prospecto"}:{nregistro:string;tipoInicial?:string}){
 const [tipo,setTipo]=useState(tipoInicial); const [data,setData]=useState<any>(null); const [error,setError]=useState(""); const [q,setQ]=useState(""); const [rate,setRate]=useState(1); const [speaking,setSpeaking]=useState(false); const [paused,setPaused]=useState(false);
 const rateRef=useRef(rate); rateRef.current=rate; const queueRef=useRef<string[]>([]); const indexRef=useRef(0);
 const stop=()=>{queueRef.current=[];indexRef.current=0;speechSynthesis.cancel();setSpeaking(false);setPaused(false)};
 useEffect(()=>{stop();setData(null);setError("");fetch(`/api/farma/documento?nregistro=${encodeURIComponent(nregistro)}&tipo=${tipo}`).then(async r=>{const j=await r.json();if(!r.ok)throw new Error(j.error||"Error");setData(j)}).catch(e=>setError(e.message))},[nregistro,tipo]);
 useEffect(()=>()=>{queueRef.current=[];speechSynthesis.cancel()},[]);
 useEffect(()=>{if(data?.nombre)fetch("/api/espacio/historial",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({nregistro,nombre:data.nombre})}).catch(()=>{})},[data?.nombre,nregistro]);
 const sections:S[]=useMemo(()=>{const all=data?.sections||[];if(!q.trim())return all;const needle=q.toLowerCase();return all.filter((s:S)=>(s.title+" "+s.text).toLowerCase().includes(needle))},[data,q]);
 const speakNext=()=>{const chunk=queueRef.current[indexRef.current];if(!chunk){setSpeaking(false);setPaused(false);return}const u=new SpeechSynthesisUtterance(chunk);u.lang="es-ES";u.rate=rateRef.current;u.onend=()=>{indexRef.current+=1;speakNext()};u.onerror=()=>{indexRef.current+=1;speakNext()};speechSynthesis.speak(u)};
 const speak=()=>{if(!data?.text)return;speechSynthesis.cancel();const chunks:string[]=[];let current="";for(const sentence of String(data.text).split(/(?<=[.!?;:])\s+/)){if(current&&current.length+sentence.length+1>220){chunks.push(current);current=sentence}else{current=current?`${current} ${sentence}`:sentence}while(current.length>220){const cut=current.lastIndexOf(" ",220);chunks.push(current.slice(0,cut>0?cut:220));current=current.slice(cut>0?cut+1:220)}}if(current)chunks.push(current);queueRef.current=chunks;indexRef.current=0;setSpeaking(true);setPaused(false);speakNext()};
 const pause=()=>{if(!speaking)return;if(speechSynthesis.paused){speechSynthesis.resume();setPaused(false)}else{speechSynthesis.pause();setPaused(true)}};
 const tab=(t:string,label:string)=><button onClick={()=>setTipo(t)} style={{border:0,cursor:"pointer",borderRadius:999,padding:"12px 22px",fontWeight:800,background:tipo===t?"#065f46":"#fff",color:tipo===t?"#fff":"#064e3b"}}>{label}</button>;
 return <section style={{maxWidth:1240,margin:"0 auto",padding:"18px clamp(16px,4vw,48px) 36px",color:"#064e3b",fontFamily:"Inter,system-ui,sans-serif"}}>
  <a href="/buscar" style={{color:"#047857",fontWeight:800,textDecoration:"none"}}>← Busca</a>
  <h1 style={{fontSize:44,margin:"18px 0 12px",color:"#064e3b"}}>{tipo==="ficha"?"Ficha técnica":"Prospecto"}</h1>
  <p style={{margin:"0 0 20px",lineHeight:1.5}}>{data?.nombre||"Documento oficial AEMPS/CIMA"}</p>
  <div style={{display:"flex",gap:10,flexWrap:"wrap",margin:"0 0 22px"}}>{tab("prospecto","Prospecto")}{tab("ficha","Ficha técnica")}</div>
  <div style={{margin:"0 0 18px"}}><SaveToBotiquinButton nregistro={nregistro} nombre={data?.nombre||"Medicamento"}/></div><div style={{background:"linear-gradient(90deg,#dcfce7,#ccfbf1)",borderRadius:28,padding:24,display:"flex",gap:14,flexWrap:"wrap",alignItems:"center"}}>
   <strong style={{fontSize:26,flex:1}}>Lectura en voz alta</strong>
   <button onClick={speak} style={{border:0,borderRadius:999,padding:"14px 24px",background:"#065f46",color:"#fff",fontWeight:800,cursor:"pointer"}}>Escuchar prospecto</button>
   <button onClick={pause} style={{borderRadius:999,padding:"12px 18px"}}>{paused?"Continuar":"Pausar"}</button>
   <button onClick={stop} style={{borderRadius:999,padding:"12px 18px"}}>Parar</button>
   <label>Velocidad <select value={rate} onChange={e=>setRate(Number(e.target.value))}><option value={0.75}>0,75x</option><option value={1}>1x</option><option value={1.25}>1,25x</option><option value={1.5}>1,5x</option></select></label>
  </div>
  <input value={q} onChange={e=>setQ(e.target.value)} placeholder="Buscar en el prospecto" style={{width:"100%",boxSizing:"border-box",margin:"20px 0",border:"1px solid #bbf7d0",borderRadius:999,padding:"16px 22px",fontSize:17}}/>
  {error?<div style={{background:"#fff",borderRadius:24,padding:24}}><h3 style={{color:"#064e3b"}}>No podemos consultar ahora la información oficial</h3><p>{error}</p></div>:null}
  {!data&&!error?<p>Cargando documento oficial AEMPS/CIMA…</p>:null}
  <div style={{display:"grid",gridTemplateColumns:"280px minmax(0,1fr)",gap:24}} className="prospecto-grid">
   <aside style={{background:"#fff",borderRadius:28,padding:22,height:"fit-content",position:"sticky",top:20}}>
    <h3 style={{color:"#064e3b",marginTop:0}}>Índice</h3>
    {(data?.sections||[]).map((s:S)=><a key={s.id} href={`#sec-${s.id}`} style={{display:"block",color:"#065f46",textDecoration:"none",padding:"7px 0"}}>{s.title}</a>)}
    {data?.pdfUrl?<p><a href={data.pdfUrl} target="_blank" rel="noreferrer" style={{fontWeight:800,color:"#065f46"}}>PDF oficial</a></p>:null}
   </aside>
   <article style={{background:"#fff",borderRadius:28,padding:30,lineHeight:1.65}}>
    {sections.map(s=><section key={s.id} id={`sec-${s.id}`}><h2 style={{color:"#064e3b"}}>{s.title}</h2><p>{s.text}</p></section>)}
    {data&&sections.length===0?<p>Sin resultados en este documento.</p>:null}
   </article>
  </div>
  <p>Nartalis no sustituye la consulta a ningún médico ni farmacéutico.</p>
  <style>{`@media(max-width:820px){.prospecto-grid{grid-template-columns:1fr!important}.prospecto-grid aside{position:static!important}}`}</style>
 </section>;
}
