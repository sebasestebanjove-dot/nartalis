import {NextRequest,NextResponse} from "next/server";
export async function GET(req:NextRequest){
 const nregistro=req.nextUrl.searchParams.get("nregistro")||"";
 const tipo=req.nextUrl.searchParams.get("tipo")==="ficha"?1:2;
 if(!/^\d+$/.test(nregistro))return NextResponse.json({error:"nregistro no válido"},{status:400});
 const med=await fetch(`https://cima.aemps.es/cima/rest/medicamento?nregistro=${nregistro}`,{next:{revalidate:86400}});
 if(!med.ok)return NextResponse.json({error:"CIMA no responde"},{status:502});
 const data=await med.json(); const doc=(data.docs||[]).find((d:any)=>d.tipo===tipo);
 if(!doc?.urlHtml)return NextResponse.json({error:"Documento oficial no disponible"},{status:404});
 const htmlRes=await fetch(doc.urlHtml,{next:{revalidate:86400}});
 if(!htmlRes.ok)return NextResponse.json({error:"Documento oficial no disponible"},{status:502});
 const html=await htmlRes.text();
 const clean=(s:string)=>s.replace(/<script[\s\S]*?<\/script>/gi,"").replace(/<style[\s\S]*?<\/style>/gi,"").replace(/<[^>]+>/g," ").replace(/&nbsp;/g," ").replace(/&#x([0-9a-f]+);/gi,(_,h)=>String.fromCodePoint(parseInt(h,16))).replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n))).replace(/&amp;/g,"&").replace(/\s+/g," ").trim();
 const sections:{id:string;title:string;text:string}[]=[];
 const re=/<h([12])[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/h\1>([\s\S]*?)(?=<h[12][^>]*id="|$)/gi;
 let m; while((m=re.exec(html))){const title=clean(m[3]);const text=clean(m[4]);if(title)sections.push({id:m[2],title,text});}
 return NextResponse.json({nombre:data.nombre||"",nregistro,tipo,pdfUrl:doc.url||null,htmlUrl:doc.urlHtml,sections,text:sections.map(s=>`${s.title}. ${s.text}`).join(" ")});
}
