"use client";
import { ChevronRight, ShieldCheck, Search, Bell } from "lucide-react";
type Medicamento={nombre:string;registro?:string;laboratorio?:string;psum?:boolean;formaFarmaceutica?:string;dosis?:string;[k:string]:unknown};
type Props={resultados:Medicamento[];total:number;query:string;loading:boolean;onSelect:(m:Medicamento)=>void;onBack:()=>void;suggestedCorrection?:string;message?:string;fallback?:boolean};
export default function ResultsScreen({resultados,total,query,loading,onSelect,onBack,suggestedCorrection,message}:Props){
 return <section style={{maxWidth:1240,margin:"0 auto",padding:"8px 0 28px",color:"#064e3b",fontFamily:"Inter,system-ui,sans-serif"}}>
  <button onClick={onBack} style={{border:0,background:"transparent",color:"#047857",fontWeight:800,cursor:"pointer",padding:0,marginBottom:10}}>← Volver a buscar</button>
  <div style={{display:"flex",justifyContent:"space-between",alignItems:"end",gap:20,flexWrap:"wrap"}}>
   <div><h2 style={{fontSize:44,lineHeight:1,margin:0,color:"#064e3b"}}>Resultados</h2><p style={{fontSize:19,margin:"8px 0 0"}}>{loading?"Buscando…":`${total} resultados para “${query}”`}</p></div>
   <div style={{display:"flex",gap:10,flexWrap:"wrap"}}><span style={{background:"#065f46",color:"#fff",borderRadius:999,padding:"10px 22px",fontWeight:800}}>Todos</span><span style={{background:"#fff",border:"1px solid #bbf7d0",borderRadius:999,padding:"10px 18px"}}>✓ Con suministro</span><span style={{background:"#fff",border:"1px solid #bbf7d0",borderRadius:999,padding:"10px 18px"}}>Sin incidencia</span></div>
  </div>
  {suggestedCorrection?<p>Quizás buscabas: <strong>{suggestedCorrection}</strong></p>:null}
  {message?<p>{message}</p>:null}
  <div style={{display:"grid",gridTemplateColumns:"minmax(0,2fr) minmax(280px,1fr)",gap:24,marginTop:24}} className="busca-results-grid">
   <div style={{display:"grid",gap:18}}>
    {!loading&&resultados.length===0?<div style={{background:"#fff",borderRadius:28,padding:28,boxShadow:"0 18px 45px rgba(6,78,59,.10)"}}><h3 style={{marginTop:0}}>No hemos encontrado ese medicamento</h3><p>Revisa el nombre o prueba con el código nacional.</p></div>:null}
    {resultados.map((m,i)=><button key={`${m.registro||m.nombre}-${i}`} onClick={()=>onSelect(m)} style={{textAlign:"left",border:0,cursor:"pointer",background:"linear-gradient(90deg,#dcfce7,#fff 28%)",borderRadius:30,padding:"18px 24px",display:"flex",alignItems:"center",gap:24,boxShadow:"0 18px 45px rgba(6,78,59,.10)",color:"#064e3b"}}>
     <span style={{width:76,height:76,borderRadius:"50%",background:"radial-gradient(circle,#ecfdf5,#a7f3d0)",display:"grid",placeItems:"center",fontSize:42}}>{(m.formaFarmaceutica||"").toUpperCase().includes("INYECT")?"💉":"💊"}</span>
     <span style={{flex:1}}><strong style={{display:"block",fontSize:28,lineHeight:1.05}}>{m.nombre}</strong>
     {m.registro?<span style={{display:"block",marginTop:8}}>Registro {m.registro}</span>:null}
     {m.laboratorio?<span style={{display:"block",marginTop:4}}>{m.laboratorio}</span>:null}
     <span style={{display:"inline-block",marginTop:12,background:m.psum?"#fef3c7":"#dcfce7",color:m.psum?"#92400e":"#065f46",borderRadius:999,padding:"6px 12px",fontWeight:700}}>{m.psum?"⚠ Revisar suministro":"✓ Sin incidencia conocida"}</span></span>
     <span style={{width:52,height:52,borderRadius:"50%",background:"#dcfce7",display:"grid",placeItems:"center"}}><ChevronRight/></span>
    </button>)}
   </div>
   <aside style={{display:"grid",gap:18,alignContent:"start"}}>
    <div style={{background:"#fff",borderRadius:28,padding:24,boxShadow:"0 18px 45px rgba(6,78,59,.10)"}}><ShieldCheck/><h3 style={{color:"#064e3b"}}>Fuentes oficiales<br/>AEMPS / CIMA</h3><p>Información de presentaciones y CN según fuentes oficiales.</p></div>
    <div style={{background:"#fff",borderRadius:28,padding:24,boxShadow:"0 18px 45px rgba(6,78,59,.10)"}}><Search/><h3 style={{color:"#064e3b"}}>Busca por</h3><p>nombre, CN o principio activo.</p><p>Nombre comercial<br/>Código Nacional (CN)<br/>Principio activo</p></div>
    <div style={{background:"linear-gradient(135deg,#ccfbf1,#a7f3d0)",borderRadius:28,padding:24}}><Bell/><h3 style={{color:"#064e3b"}}>¿Quieres que vigilemos este medicamento?</h3><p>Activa un aviso y te avisaremos si cambia su suministro.</p></div>
   </aside>
  </div>
  <style>{`@media(max-width:820px){.busca-results-grid{grid-template-columns:1fr!important}}`}</style>
 </section>;
}
