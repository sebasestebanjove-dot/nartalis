"use client";
import {useEffect,useMemo,useState} from "react";
import Link from "next/link";
import SaveToBotiquinButton from "@/components/espacio/SaveToBotiquinButton";
import {Bell,BriefcaseMedical,ChevronRight,FileText,ShieldCheck,Volume2} from "lucide-react";
type P={nombre?:string;cn?:string|number;comerc?:boolean;psum?:boolean};
type M={nombre:string;dosis?:string|null;formaFarmaceutica?:string|null;laboratorio?:string|null;registro?:string|null;prospectoUrl?:string|null;fichaTecnicaUrl?:string|null;psum?:boolean|null;receta?:boolean|null;pactivos?:string|null;presentaciones?:P[]};
type Props={medicamento:M;onBack:()=>void;loading?:boolean;onDAtcDetected?:(b:boolean)=>void;sessionUser?:unknown;isSaved?:boolean;isFavorite?:boolean;onSave?:(m:M)=>void;onToggleFavorite?:(m:M)=>void};
export default function DetailScreen({medicamento:m,onBack,loading}:Props){
 useEffect(()=>{if(m.registro)fetch("/api/espacio/historial",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({nregistro:m.registro,nombre:m.nombre})}).catch(()=>{})},[m.registro,m.nombre]);
 const pres=m.presentaciones||[]; const [sel,setSel]=useState(0); const cur=pres[sel];
 const cn=cur?.cn?String(cur.cn):""; const psum=cur?.psum??m.psum;
 const icon=useMemo(()=>((m.formaFarmaceutica||"").toUpperCase().includes("INYECT")?"💉":"💊"),[m.formaFarmaceutica]);
 const card={background:"#fff",borderRadius:30,padding:26,boxShadow:"0 18px 45px rgba(6,78,59,.10)"} as const;
 const action=(primary=false)=>({display:"flex",alignItems:"center",gap:18,textDecoration:"none",borderRadius:28,padding:"22px 24px",background:primary?"linear-gradient(135deg,#065f46,#059669)":"#fff",color:primary?"#fff":"#064e3b",boxShadow:"0 18px 45px rgba(6,78,59,.10)"} as const);
 return <section style={{maxWidth:1240,margin:"0 auto",padding:"18px clamp(16px,4vw,48px) 36px",color:"#064e3b",fontFamily:"Inter,system-ui,sans-serif"}}>
  <button onClick={onBack} style={{border:0,background:"transparent",color:"#047857",fontWeight:800,cursor:"pointer",padding:0}}>← Busca</button>
  {loading?<p>Cargando ficha oficial…</p>:null}
  <div style={{display:"grid",gridTemplateColumns:"minmax(0,1.05fr) minmax(320px,.95fr)",gap:26,marginTop:16}} className="busca-ficha-grid">
   <div style={card}>
    <span style={{background:"#ccfbf1",borderRadius:999,padding:"7px 14px",fontWeight:800}}>Busca</span>
    <div style={{display:"flex",justifyContent:"space-between",gap:20,alignItems:"start"}}>
     <div><h1 style={{fontSize:44,lineHeight:1.05,margin:"18px 0 8px",color:"#064e3b"}}>{m.nombre}</h1>
     {m.formaFarmaceutica?<p style={{fontSize:24,margin:0}}>{m.formaFarmaceutica}</p>:null}
     <p>{cn?<span style={{background:"#ecfdf5",borderRadius:999,padding:"7px 12px",marginRight:10}}>CN {cn}</span>:null}{m.laboratorio||""}</p></div>
     <div style={{width:130,height:130,borderRadius:"50%",background:"radial-gradient(circle,#ecfdf5,#a7f3d0)",display:"grid",placeItems:"center",fontSize:64}}>{icon}</div>
    </div>
    <div style={{background:psum?"#fef3c7":"linear-gradient(90deg,#dcfce7,#ccfbf1)",borderRadius:26,padding:22,display:"flex",gap:18,alignItems:"center"}}>
     <ShieldCheck size={38}/><div><strong style={{fontSize:28}}>{psum?"Con problema de suministro":"Sin incidencia activa conocida"}</strong><div>Fuente AEMPS/CIMA</div></div>
    </div>
    {pres.length?<><h3 style={{color:"#064e3b"}}>Presentaciones</h3><div style={{display:"flex",gap:10,flexWrap:"wrap"}}>{pres.map((p,i)=><button key={i} onClick={()=>setSel(i)} style={{border:"1px solid #a7f3d0",cursor:"pointer",borderRadius:999,padding:"12px 18px",background:i===sel?"#065f46":"#fff",color:i===sel?"#fff":"#064e3b",fontWeight:800}}>{p.nombre||`CN ${p.cn}`}</button>)}</div></>:null}
    <h3 style={{color:"#064e3b"}}>Datos breves</h3>
    {m.pactivos?<p>Principio activo<br/><strong>{m.pactivos}</strong></p>:null}
    <p>Receta médica<br/><strong>{m.receta?"Sí, con receta":"Sin receta indicada"}</strong></p>
   </div>
   <div style={{display:"grid",gap:18,alignContent:"start"}}>
    {m.prospectoUrl?<a href={`/buscar/documento?nregistro=${m.registro}&tipo=prospecto`} style={action(true)}><FileText size={36}/><span style={{flex:1}}><strong style={{fontSize:30}}>Ver prospecto</strong><br/>Información oficial para pacientes</span><ChevronRight/></a>:null}
    {m.fichaTecnicaUrl?<a href={`/buscar/documento?nregistro=${m.registro}&tipo=ficha`} style={action()}><FileText size={36}/><span style={{flex:1}}><strong style={{fontSize:28}}>Ver ficha técnica</strong><br/>Información para profesionales</span><ChevronRight/></a>:null}
    <a href={`/buscar/documento?nregistro=${m.registro}&tipo=prospecto`} style={{...action(),background:"linear-gradient(90deg,#dcfce7,#ccfbf1)"}}><Volume2 size={36}/><span style={{flex:1}}><strong style={{fontSize:28}}>Escuchar prospecto</strong><br/>Audio de la información para pacientes</span></a>
    <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:18}}>
     {cn&&m.registro?<Link href={`/vigila?cn=${encodeURIComponent(cn)}&nregistro=${encodeURIComponent(m.registro)}`} style={action()}><Bell/><span><strong>Vigila este medicamento</strong><br/>Avisos de suministro</span></Link>:<div style={action()}><Bell/><span><strong>Vigila este medicamento</strong><br/>Elige presentación</span></div>}
     <SaveToBotiquinButton nregistro={m.registro} nombre={m.nombre}/>
    </div>
    <p>Información general de la fuente oficial.<br/>Nartalis no sustituye la consulta a ningún médico ni farmacéutico.</p>
   </div>
  </div>
  <style>{`@media(max-width:860px){.busca-ficha-grid{grid-template-columns:minmax(0,1fr)!important}.busca-ficha-grid>*{min-width:0!important;box-sizing:border-box!important}.busca-ficha-grid strong{overflow-wrap:anywhere}.busca-ficha-grid a,.busca-ficha-grid div{max-width:100%!important;box-sizing:border-box!important}.busca-ficha-grid>div:last-child>div{grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important}.busca-ficha-grid h1{font-size:32px!important;overflow-wrap:anywhere}.busca-ficha-grid button{max-width:100%;white-space:normal}}`}</style>
 </section>;
}
