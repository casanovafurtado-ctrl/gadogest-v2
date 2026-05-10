import { useState, useEffect, useRef } from 'react';
import {
  LineChart, Line, BarChart, Bar, AreaChart, Area,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend, RadialBarChart, RadialBar
} from 'recharts';
import {
  AlertTriangle, Bell, Plus, Edit2, Trash2, X, Check,
  Beef, Syringe, Scale, DollarSign, LayoutDashboard, AlertCircle,
  Search, Users, ShoppingCart, Settings, ArrowRightLeft,
  FileDown, LogOut, ChevronRight, TrendingUp, Activity,
  UserPlus, ShieldCheck, Eye, EyeOff, Wifi, WifiOff, Menu
} from 'lucide-react';
import { db, auth } from './firebase.js';
import { doc, onSnapshot, setDoc, collection, getDocs, deleteDoc } from 'firebase/firestore';
import {
  signOut, createUserWithEmailAndPassword,
  deleteUser as fbDeleteUser, updatePassword
} from 'firebase/auth';

// ─── Constants ───────────────────────────────────────────────────────────────
const RACAS = ["Nelore","Angus","Brahman","Gir","Girolando","Simmental","Charolês","Canchim","Brangus","Cruzado","Outra"];
const PESO_REF = [
  { min:0,  max:1,    minP:25,  maxP:45  },
  { min:1,  max:3,    minP:45,  maxP:100 },
  { min:3,  max:6,    minP:100, maxP:170 },
  { min:6,  max:12,   minP:170, maxP:260 },
  { min:12, max:18,   minP:260, maxP:340 },
  { min:18, max:24,   minP:340, maxP:420 },
  { min:24, max:36,   minP:420, maxP:500 },
  { min:36, max:9999, minP:420, maxP:700 },
];
const VACINAS = [
  { id:"aftosa",       nome:"Febre Aftosa",          freq:180,  cor:"#dc2626", obrig:true,  obs:"Obrigatória – todo rebanho (Maio/Novembro)" },
  { id:"brucelose",    nome:"Brucelose",              freq:null, cor:"#9333ea", obrig:true,  obs:"Fêmeas 3-8 meses – dose única" },
  { id:"clostridioses",nome:"Clostridioses",          freq:365,  cor:"#d97706", obrig:false, obs:"A partir de 2 meses, reforço 30 dias" },
  { id:"carbunculo",   nome:"Carbúnculo Sintomático", freq:180,  cor:"#ca8a04", obrig:false, obs:">3 meses, a cada 6 meses até 2 anos" },
  { id:"raiva",        nome:"Raiva Bovina",           freq:365,  cor:"#7c3aed", obrig:false, obs:"Anual, todo o rebanho" },
  { id:"ibr_bvd",      nome:"IBR/BVD",                freq:365,  cor:"#0284c7", obrig:false, obs:"A partir de 3 meses, reforço 28 dias" },
  { id:"leptospirose", nome:"Leptospirose",           freq:365,  cor:"#059669", obrig:false, obs:"Anual, todo o rebanho" },
  { id:"vermifugo",    nome:"Vermífugo",              freq:60,   cor:"#16a34a", obrig:false, obs:"0-6m: cada 2 meses | 6-36m: cada 6 meses" },
  { id:"outra",        nome:"Outra",                  freq:null, cor:"#6b7280", obrig:false, obs:"" },
];
const CAT_CUSTO = ["Vacinas","Medicamentos","Ração/Suplementos","Mão de obra","Veterinário","Equipamentos","Outros"];
const COLORS = ["#2d5a1b","#d97706","#dc2626","#7c3aed","#0284c7","#059669","#ca8a04","#c026d3"];
const DEF_SETTINGS = { rendimento:50, metaMachoKg:480, metaFemeaKg:360, unidade:"arroba" };

// ─── Helpers ──────────────────────────────────────────────────────────────────
const uid       = () => Math.random().toString(36).slice(2,10);
const todayStr  = () => new Date().toISOString().split("T")[0];
const idadeMeses= (n) => Math.max(0,Math.floor((Date.now()-new Date(n))/(1000*60*60*24*30.44)));
const fmtIdade  = (n) => { const m=idadeMeses(n); if(m<12)return m+" m"; const a=Math.floor(m/12),r=m%12; return r?a+"a "+r+"m":a+" ano"+(a>1?"s":""); };
const fmtDate   = (d) => d?new Date(d).toLocaleDateString("pt-BR"):"–";
const fmtBRL    = (v) => Number(v).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const kg2arr    = (kg,rend) => (kg*(rend/100))/15;
const arr2kg    = (arr,rend) => (arr*15)/(rend/100);
const fmtPeso   = (kg,u,rend,dec=1) => !kg?"–":u==="arroba"?kg2arr(kg,rend).toFixed(dec)+" @":Number(kg).toFixed(dec)+" kg";
const parseInp  = (v,u,rend) => { const n=parseFloat(v); return isNaN(n)?0:u==="arroba"?arr2kg(n,rend):n; };
const dispInp   = (kg,u,rend) => !kg?"":u==="arroba"?kg2arr(kg,rend).toFixed(2):Number(kg).toFixed(1);
const lastPeso  = (id,psg) => psg.filter(p=>p.animalId===id).sort((a,b)=>new Date(b.data)-new Date(a.data))[0]||null;
const lastVac   = (id,t,vac) => vac.filter(v=>v.animalId===id&&v.tipo===t).sort((a,b)=>new Date(b.data)-new Date(a.data))[0]||null;

const pesoSt = (animal,psg) => {
  const lp=lastPeso(animal.id,psg); if(!lp)return null;
  const kg=Number(lp.peso), m=idadeMeses(animal.dataNascimento);
  const ref=PESO_REF.find(r=>m>=r.min&&m<r.max); if(!ref)return null;
  return { st:kg<ref.minP?"baixo":kg>ref.maxP?"alto":"ideal", kg, ref, data:lp.data };
};
const saleProgress = (animal,psg,cfg) => {
  const lp=lastPeso(animal.id,psg); if(!lp)return null;
  const kg=Number(lp.peso);
  const meta=animal.pesoMeta||(animal.sexo==="M"?cfg.metaMachoKg:cfg.metaFemeaKg);
  const pct=Math.min(Math.round((kg/meta)*100),100);
  return { kg, meta, pct, faltaKg:Math.max(0,meta-kg), arr:kg2arr(kg,cfg.rendimento), arrMeta:kg2arr(meta,cfg.rendimento) };
};
const buildAlerts = (animais,vacinas,psg) => {
  const out=[],now=Date.now();
  animais.forEach(a=>{
    const m=idadeMeses(a.dataNascimento);
    VACINAS.forEach(v=>{
      if(v.id==="outra")return;
      if(v.id==="brucelose"){ if(a.sexo==="F"&&m>=3&&m<=8&&!vacinas.some(x=>x.animalId===a.id&&x.tipo==="brucelose")) out.push({id:a.id+"-bru",prio:1,animalId:a.id,nome:a.nome||a.brinco,msg:"Brucelose pendente (fêmea "+m+" meses)"}); return; }
      if(v.id==="carbunculo"&&m<3)return;
      if(v.id==="vermifugo"&&m>36)return;
      const freq=v.id==="vermifugo"?(m<6?60:180):v.freq; if(!freq)return;
      const ult=lastVac(a.id,v.id,vacinas);
      if(!ult){ if(m>=(["aftosa","vermifugo"].includes(v.id)?0:3)) out.push({id:a.id+"-"+v.id,prio:1,animalId:a.id,nome:a.nome||a.brinco,msg:v.nome+" nunca aplicada"}); }
      else { const dias=(now-new Date(ult.data))/(1000*60*60*24); if(dias>freq) out.push({id:a.id+"-"+v.id,prio:1,animalId:a.id,nome:a.nome||a.brinco,msg:v.nome+" vencida ("+Math.floor(dias)+" dias)"}); else if(dias>freq*0.85) out.push({id:a.id+"-"+v.id,prio:2,animalId:a.id,nome:a.nome||a.brinco,msg:v.nome+" vence em "+Math.floor(freq-dias)+" dias"}); }
    });
    const ws=pesoSt(a,psg);
    if(ws&&ws.st!=="ideal") out.push({id:a.id+"-peso",prio:ws.st==="baixo"?1:2,animalId:a.id,nome:a.nome||a.brinco,msg:"Peso "+ws.st+" do ideal ("+ws.kg+"kg, ref:"+ws.ref.minP+"-"+ws.ref.maxP+"kg)"});
  });
  return out.sort((a,b)=>a.prio-b.prio);
};

// ─── Firebase ─────────────────────────────────────────────────────────────────
const FBDOC="gadogest";
const fbSave=async(key,items)=>{ try{await setDoc(doc(db,FBDOC,key),{items});}catch(e){console.error(e);} };

// ─── Design tokens ────────────────────────────────────────────────────────────
const G="#2d5a1b",G2="#1a3a1a",CREAM="#f7f3eb",BRD="#d9ceb8";
const SIDEBAR_W=220;

// ─── Shared UI ────────────────────────────────────────────────────────────────
const badge=(c,txt)=>{ const map={verde:{background:"#dcfce7",color:"#166534"},verm:{background:"#fee2e2",color:"#991b1b"},amar:{background:"#fef9c3",color:"#854d0e"},azul:{background:"#dbeafe",color:"#1e40af"},roxo:{background:"#f3e8ff",color:"#6b21a8"},cin:{background:"#f3f4f6",color:"#374151"}}; const s=map[c]||map.cin; return <span style={{display:"inline-block",padding:"2px 8px",borderRadius:20,fontSize:11,fontWeight:600,...s}}>{txt}</span>; };
const INP={width:"100%",padding:"7px 11px",borderRadius:6,border:"1px solid "+BRD,fontFamily:"Georgia,serif",fontSize:13,background:"#faf9f5",boxSizing:"border-box"};
const TH={background:"#ede9de",padding:"8px 10px",textAlign:"left",fontSize:11,fontWeight:700,color:"#5a4f38",borderBottom:"1px solid "+BRD,whiteSpace:"nowrap"};
const TD={padding:"8px 10px",fontSize:13,color:"#2a2015",borderBottom:"1px solid #f0ece0",verticalAlign:"middle"};
const btnS=(v="p")=>({display:"inline-flex",alignItems:"center",gap:5,padding:"7px 12px",borderRadius:6,border:"none",cursor:"pointer",fontSize:13,fontWeight:600,fontFamily:"Georgia,serif",...{p:{background:G,color:"#fff"},d:{background:"#dc2626",color:"#fff"},g:{background:"transparent",color:G,border:"1px solid "+G},a:{background:"#d97706",color:"#fff"}}[v]});

function ProgressBar({pct,h=8}){const c=pct>=100?"#16a34a":pct>=80?"#d97706":pct>=60?"#f59e0b":"#9ca3af";return <div style={{background:"#e9e5d8",borderRadius:99,height:h,overflow:"hidden",minWidth:60}}><div style={{width:pct+"%",height:"100%",background:c,borderRadius:99,transition:"width .3s"}}/></div>;}

function Modal({title,onClose,children,wide}){return <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,.5)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:1000}} onClick={e=>{if(e.target===e.currentTarget)onClose();}}><div style={{background:"#faf9f5",borderRadius:12,padding:22,width:"92%",maxWidth:wide?700:540,maxHeight:"90vh",overflowY:"auto",border:"1px solid "+BRD}}><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:16}}><h3 style={{margin:0,fontSize:15,color:G2}}>{title}</h3><button onClick={onClose} style={{background:"none",border:"none",cursor:"pointer",color:"#5a4f38"}}><X size={17}/></button></div>{children}</div></div>;}

function FF({label,children}){return <div style={{marginBottom:11}}><label style={{fontSize:12,fontWeight:600,color:"#5a4f38",display:"block",marginBottom:3}}>{label}</label>{children}</div>;}

function Confirm({msg,ok,no}){return <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,.5)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:1100}}><div style={{background:"#faf9f5",borderRadius:12,padding:24,width:"92%",maxWidth:330,textAlign:"center",border:"1px solid "+BRD}}><AlertTriangle size={32} color="#dc2626" style={{marginBottom:8}}/><p style={{color:"#2a2015",marginBottom:16,fontSize:14}}>{msg}</p><div style={{display:"flex",gap:10,justifyContent:"center"}}><button style={btnS("g")} onClick={no}>Cancelar</button><button style={btnS("d")} onClick={ok}>Confirmar</button></div></div></div>;}

// ─── Chart helpers ────────────────────────────────────────────────────────────
const CustomTooltip=({active,payload,label,prefix="",suffix=""})=>{if(!active||!payload?.length)return null;return <div style={{background:"#fff",border:"1px solid "+BRD,borderRadius:8,padding:"8px 12px",fontSize:12}}><div style={{fontWeight:700,marginBottom:4,color:G2}}>{label}</div>{payload.map((p,i)=><div key={i} style={{color:p.color||G2}}>{p.name}: {prefix}{typeof p.value==="number"?p.value.toLocaleString("pt-BR"):p.value}{suffix}</div>)}</div>;};

// ─── Charts ───────────────────────────────────────────────────────────────────
function CustosChart({custos}){
  const data=[];
  for(let i=5;i>=0;i--){const d=new Date();d.setMonth(d.getMonth()-i);const key=d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0");const lbl=d.toLocaleDateString("pt-BR",{month:"short",year:"2-digit"});const total=custos.filter(c=>c.data&&c.data.startsWith(key)).reduce((s,c)=>s+Number(c.valor||0),0);data.push({mes:lbl,valor:Number(total.toFixed(2))});}
  return <ResponsiveContainer width="100%" height={200}><AreaChart data={data}><defs><linearGradient id="gc" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor={G} stopOpacity={0.3}/><stop offset="95%" stopColor={G} stopOpacity={0}/></linearGradient></defs><CartesianGrid strokeDasharray="3 3" stroke="#e5dcc8"/><XAxis dataKey="mes" style={{fontSize:10}}/><YAxis style={{fontSize:10}} tickFormatter={v=>"R$"+v}/><Tooltip content={<CustomTooltip prefix="R$ "/>}/><Area type="monotone" dataKey="valor" name="Custo" stroke={G} fill="url(#gc)" strokeWidth={2}/></AreaChart></ResponsiveContainer>;
}

function StatusChart({animais}){
  const data=[{name:"Ativo",value:animais.filter(a=>a.status==="Ativo").length},{name:"Vendido",value:animais.filter(a=>a.status==="Vendido").length},{name:"Morto",value:animais.filter(a=>a.status==="Morto").length},{name:"Reprodução",value:animais.filter(a=>a.status==="Reprodução").length}].filter(d=>d.value>0);
  const clrs={"Ativo":"#16a34a","Vendido":"#0284c7","Morto":"#dc2626","Reprodução":"#9333ea"};
  if(!data.length) return <div style={{textAlign:"center",padding:"40px 0",color:"#9a8f7a",fontSize:13}}>Sem dados</div>;
  return <ResponsiveContainer width="100%" height={200}><PieChart><Pie data={data} cx="50%" cy="50%" outerRadius={72} innerRadius={36} dataKey="value" label={({name,percent})=>name+" "+Math.round(percent*100)+"%"} labelLine={false}>{data.map((d,i)=><Cell key={i} fill={clrs[d.name]||COLORS[i]}/>)}</Pie><Tooltip/></PieChart></ResponsiveContainer>;
}

function RankingChart({venda,cfg}){
  const u=cfg.unidade,rend=cfg.rendimento;
  const data=venda.slice(0,8).map(({a,sp})=>({name:a.brinco+(a.nome?" "+a.nome:""),pct:sp.pct,peso:u==="arroba"?parseFloat(sp.arr.toFixed(1)):Math.round(sp.kg),fill:sp.pct>=100?"#16a34a":sp.pct>=85?"#d97706":"#6b7280"}));
  if(!data.length) return <div style={{textAlign:"center",padding:"40px 0",color:"#9a8f7a",fontSize:13}}>Registre pesagens para ver o ranking</div>;
  return <ResponsiveContainer width="100%" height={Math.max(180,data.length*30)}><BarChart data={data} layout="vertical"><CartesianGrid strokeDasharray="3 3" stroke="#e5dcc8"/><XAxis type="number" domain={[0,100]} unit="%" style={{fontSize:10}}/><YAxis dataKey="name" type="category" width={80} style={{fontSize:10}}/><Tooltip formatter={v=>v+"%"}/><Bar dataKey="pct" name="Progresso" radius={[0,4,4,0]}>{data.map((d,i)=><Cell key={i} fill={d.fill}/>)}</Bar></BarChart></ResponsiveContainer>;
}

function VacinasChart({animais,vacinas}){
  const data=VACINAS.filter(v=>v.freq).map(v=>{
    const rel=animais.filter(a=>{const m=idadeMeses(a.dataNascimento);if(v.id==="brucelose")return a.sexo==="F"&&m>=3&&m<=8;if(v.id==="carbunculo"&&m<3)return false;if(v.id==="vermifugo"&&m>36)return false;return true;});
    if(!rel.length)return null;
    const ok=rel.filter(a=>{const ult=lastVac(a.id,v.id,vacinas);if(!ult)return false;const freq=v.id==="vermifugo"?(idadeMeses(a.dataNascimento)<6?60:180):v.freq;return(Date.now()-new Date(ult.data))/(1000*60*60*24)<=freq;});
    return {name:v.nome.split(" ")[0],pct:Math.round((ok.length/rel.length)*100),cor:v.cor};
  }).filter(Boolean);
  if(!data.length) return <div style={{textAlign:"center",padding:"40px 0",color:"#9a8f7a",fontSize:13}}>Sem animais elegíveis</div>;
  return <ResponsiveContainer width="100%" height={200}><BarChart data={data}><CartesianGrid strokeDasharray="3 3" stroke="#e5dcc8"/><XAxis dataKey="name" style={{fontSize:10}}/><YAxis domain={[0,100]} unit="%" style={{fontSize:10}}/><Tooltip formatter={v=>v+"%"}/><Bar dataKey="pct" name="Em dia" radius={[4,4,0,0]}>{data.map((d,i)=><Cell key={i} fill={d.pct>=80?"#16a34a":d.pct>=50?"#d97706":"#dc2626"}/>)}</Bar></BarChart></ResponsiveContainer>;
}

function PesoRacaChart({animais,pesagens,cfg}){
  const u=cfg.unidade,rend=cfg.rendimento;
  const data=RACAS.filter(r=>r!=="Outra").map(raca=>{
    const list=animais.filter(a=>a.raca===raca);if(!list.length)return null;
    const ws=list.map(a=>{const lp=lastPeso(a.id,pesagens);return lp?Number(lp.peso):null;}).filter(Boolean);
    if(!ws.length)return null;
    const avg=ws.reduce((s,w)=>s+w,0)/ws.length;
    return {raca,peso:u==="arroba"?parseFloat(kg2arr(avg,rend).toFixed(1)):Math.round(avg),n:list.length};
  }).filter(Boolean);
  if(!data.length) return <div style={{textAlign:"center",padding:"40px 0",color:"#9a8f7a",fontSize:13}}>Sem dados de peso</div>;
  return <ResponsiveContainer width="100%" height={200}><BarChart data={data}><CartesianGrid strokeDasharray="3 3" stroke="#e5dcc8"/><XAxis dataKey="raca" style={{fontSize:10}}/><YAxis unit={u==="arroba"?" @":" kg"} style={{fontSize:10}}/><Tooltip formatter={(v,n,p)=>[v+(u==="arroba"?" @":" kg")+" ("+p.payload.n+" animais)","Peso médio"]}/><Bar dataKey="peso" name="Peso médio" fill="#0284c7" radius={[4,4,0,0]}/></BarChart></ResponsiveContainer>;
}

function PesoMedioChart({pesagens}){
  const months=[];
  for(let i=5;i>=0;i--){const d=new Date();d.setMonth(d.getMonth()-i);const key=d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0");const lbl=d.toLocaleDateString("pt-BR",{month:"short"});const ps=pesagens.filter(p=>p.data&&p.data.startsWith(key));if(ps.length){const avg=ps.reduce((s,p)=>s+Number(p.peso||0),0)/ps.length;months.push({mes:lbl,kg:Math.round(avg)});}}
  if(months.length<2) return <div style={{textAlign:"center",padding:"40px 0",color:"#9a8f7a",fontSize:13}}>Registre pesagens em meses diferentes para ver a tendência</div>;
  return <ResponsiveContainer width="100%" height={200}><LineChart data={months}><defs><linearGradient id="gp" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#0284c7" stopOpacity={0.3}/><stop offset="95%" stopColor="#0284c7" stopOpacity={0}/></linearGradient></defs><CartesianGrid strokeDasharray="3 3" stroke="#e5dcc8"/><XAxis dataKey="mes" style={{fontSize:10}}/><YAxis unit=" kg" style={{fontSize:10}}/><Tooltip content={<CustomTooltip suffix=" kg"/>}/><Line type="monotone" dataKey="kg" name="Peso médio" stroke="#0284c7" strokeWidth={2} dot={{fill:"#0284c7",r:4}}/></LineChart></ResponsiveContainer>;
}

function CustosCatChart({custos}){
  const data=CAT_CUSTO.map(cat=>({name:cat,valor:custos.filter(c=>c.categoria===cat).reduce((s,c)=>s+Number(c.valor||0),0)})).filter(d=>d.valor>0);
  if(!data.length) return <div style={{textAlign:"center",padding:"40px 0",color:"#9a8f7a",fontSize:13}}>Sem lançamentos</div>;
  return <ResponsiveContainer width="100%" height={200}><PieChart><Pie data={data} dataKey="valor" nameKey="name" cx="50%" cy="50%" outerRadius={72} label={({name,percent})=>Math.round(percent*100)+"%"} labelLine={false}>{data.map((_,i)=><Cell key={i} fill={COLORS[i%COLORS.length]}/>)}</Pie><Tooltip formatter={v=>fmtBRL(v)}/></PieChart></ResponsiveContainer>;
}

// ─── Sidebar ──────────────────────────────────────────────────────────────────
const NAV_ITEMS = [
  {id:"dashboard",  label:"Dashboard",   icon:LayoutDashboard},
  {id:"venda",      label:"Pronto p/Venda", icon:ShoppingCart},
  {id:"animais",    label:"Animais",     icon:Beef},
  {id:"vacinas",    label:"Vacinas",     icon:Syringe},
  {id:"pesagens",   label:"Pesagens",    icon:Scale},
  {id:"custos",     label:"Custos",      icon:DollarSign},
  {id:"alertas",    label:"Alertas",     icon:Bell},
];

function Sidebar({tab,setTab,alerts,animais,prontos,isAdmin,sideOpen,setSideOpen}){
  const urgente=alerts.filter(x=>x.prio===1).length;
  const prontosLen=prontos.length;
  return (
    <>
      {sideOpen&&<div style={{position:"fixed",inset:0,background:"rgba(0,0,0,.4)",zIndex:199}} onClick={()=>setSideOpen(false)}/>}
      <aside style={{position:"fixed",top:0,left:sideOpen?0:-SIDEBAR_W,width:SIDEBAR_W,height:"100vh",background:G2,display:"flex",flexDirection:"column",zIndex:200,transition:"left .25s",borderRight:"1px solid #243f14"}}>
        <div style={{padding:"20px 16px 12px",borderBottom:"1px solid #243f14"}}>
          <div style={{display:"flex",alignItems:"center",gap:10}}>
            <Beef size={26} color="#8bc34a"/>
            <div>
              <div style={{color:"#e8f5e9",fontSize:16,fontWeight:700}}>GadoGest</div>
              <div style={{color:"#5a8a3a",fontSize:10}}>Gado de Corte</div>
            </div>
          </div>
        </div>
        <nav style={{flex:1,overflowY:"auto",padding:"8px 0"}}>
          {NAV_ITEMS.map(item=>{
            const active=tab===item.id;
            const badge2=item.id==="alertas"&&urgente>0?urgente:item.id==="venda"&&prontosLen>0?prontosLen:null;
            return <button key={item.id} onClick={()=>{setTab(item.id);setSideOpen(false);}} style={{width:"100%",display:"flex",alignItems:"center",gap:10,padding:"10px 16px",border:"none",cursor:"pointer",background:active?"rgba(139,195,74,.18)":"transparent",color:active?"#8bc34a":"#a5c87a",fontFamily:"Georgia,serif",fontSize:13,fontWeight:active?700:400,textAlign:"left",transition:"all .15s",position:"relative",borderLeft:active?"3px solid #8bc34a":"3px solid transparent"}}>
              <item.icon size={15}/>
              <span style={{flex:1}}>{item.label}</span>
              {badge2&&<span style={{background:"#dc2626",color:"#fff",borderRadius:99,fontSize:10,fontWeight:700,padding:"1px 7px",minWidth:20,textAlign:"center"}}>{badge2}</span>}
            </button>;
          })}
          {isAdmin&&<>
            <div style={{margin:"8px 16px 4px",fontSize:10,color:"#3a5a2a",fontWeight:700,letterSpacing:1}}>ADMIN</div>
            <button onClick={()=>{setTab("usuarios");setSideOpen(false);}} style={{width:"100%",display:"flex",alignItems:"center",gap:10,padding:"10px 16px",border:"none",cursor:"pointer",background:tab==="usuarios"?"rgba(139,195,74,.18)":"transparent",color:tab==="usuarios"?"#8bc34a":"#a5c87a",fontFamily:"Georgia,serif",fontSize:13,fontWeight:tab==="usuarios"?700:400,textAlign:"left",borderLeft:tab==="usuarios"?"3px solid #8bc34a":"3px solid transparent"}}>
              <Users size={15}/> Usuários
            </button>
          </>}
        </nav>
        <div style={{padding:"12px 16px",borderTop:"1px solid #243f14"}}>
          <div style={{fontSize:10,color:"#5a8a3a",marginBottom:4}}>{animais.length} animais cadastrados</div>
        </div>
      </aside>
    </>
  );
}

// ─── Top Bar ──────────────────────────────────────────────────────────────────
const PAGE_TITLES={dashboard:"Dashboard",venda:"Pronto para Venda",animais:"Animais",vacinas:"Vacinas",pesagens:"Pesagens",custos:"Custos",alertas:"Alertas",usuarios:"Gerenciar Usuários"};

function TopBar({tab,user,userProfile,online,cfg,setCfg,sideOpen,setSideOpen,onPdf}){
  const [uMenu,setUMenu]=useState(false);
  const [sM,setSM]=useState(false); const [sF,setSF]=useState({});
  const [convM,setConvM]=useState(false); const [convVal,setConvVal]=useState(""); const [convModo,setConvModo]=useState("kg2arr");
  const rend=cfg.rendimento,u=cfg.unidade;
  const convRes=(()=>{const n=parseFloat(convVal);if(isNaN(n)||n<=0)return null;return convModo==="kg2arr"?{lbl:"Arrobas de carcaça",v:kg2arr(n,rend).toFixed(2)+" @"}:{lbl:"Peso vivo (kg)",v:arr2kg(n,rend).toFixed(1)+" kg"};})();
  return (
    <>
    <header style={{background:"#fff",borderBottom:"1px solid "+BRD,height:56,display:"flex",alignItems:"center",padding:"0 20px",gap:12,flexShrink:0}}>
      <button onClick={()=>setSideOpen(p=>!p)} style={{background:"none",border:"none",cursor:"pointer",color:G2,display:"flex",padding:4}}><Menu size={20}/></button>
      <div style={{flex:1}}>
        <div style={{fontSize:16,fontWeight:700,color:G2}}>{PAGE_TITLES[tab]||tab}</div>
      </div>
      <div style={{display:"flex",alignItems:"center",gap:8}}>
        <div style={{fontSize:10,color:online?"#16a34a":"#dc2626",display:"flex",alignItems:"center",gap:3}}>
          {online?<Wifi size={11}/>:<WifiOff size={11}/>} {online?"Online":"Offline"}
        </div>
        <div style={{display:"inline-flex",border:"1px solid "+BRD,borderRadius:7,overflow:"hidden"}}>
          {["arroba","kg"].map(uu=><button key={uu} onClick={()=>setCfg({...cfg,unidade:uu})} style={{padding:"4px 10px",border:"none",cursor:"pointer",fontFamily:"Georgia,serif",fontSize:12,fontWeight:uu===u?700:400,background:uu===u?G:"#fff",color:uu===u?"#fff":"#5a4f38",transition:"all .15s"}}>{uu==="arroba"?"@ Arroba":"⚖ kg"}</button>)}
        </div>
        <button style={{...btnS("g"),fontSize:12,padding:"5px 9px"}} onClick={()=>setConvM(true)}><ArrowRightLeft size={13}/> Converter</button>
        <button style={{...btnS("g"),fontSize:12,padding:"5px 9px"}} onClick={()=>{setSF({...cfg});setSM(true);}}><Settings size={14}/></button>
        <button style={{...btnS("g"),fontSize:12,padding:"5px 9px"}} onClick={onPdf}><FileDown size={13}/> PDF</button>
        <div style={{position:"relative"}}>
          <button onClick={()=>setUMenu(p=>!p)} style={{background:"none",border:"1px solid "+BRD,borderRadius:8,padding:"4px 10px",cursor:"pointer",display:"flex",alignItems:"center",gap:6,fontSize:12,fontFamily:"Georgia,serif",color:G2}}>
            <div style={{width:22,height:22,borderRadius:"50%",background:G,color:"#fff",display:"flex",alignItems:"center",justifyContent:"center",fontSize:11,fontWeight:700}}>{(userProfile?.name||user.email)[0].toUpperCase()}</div>
            {userProfile?.name||user.email}
          </button>
          {uMenu&&<div style={{position:"absolute",right:0,top:38,background:"#fff",border:"1px solid "+BRD,borderRadius:8,boxShadow:"0 8px 24px rgba(0,0,0,.12)",zIndex:100,minWidth:160,overflow:"hidden"}}>
            <div style={{padding:"10px 14px",borderBottom:"1px solid "+BRD,fontSize:12,color:"#5a4f38"}}>
              <div style={{fontWeight:700,color:G2}}>{userProfile?.name}</div>
              <div style={{fontSize:11,color:"#9a8f7a"}}>{userProfile?.role==="admin"?"Administrador":"Visualizador"}</div>
            </div>
            <button onClick={()=>{setUMenu(false);signOut(auth);}} style={{width:"100%",padding:"10px 14px",background:"none",border:"none",cursor:"pointer",fontSize:13,color:"#dc2626",display:"flex",alignItems:"center",gap:8,fontFamily:"Georgia,serif"}}><LogOut size={14}/> Sair</button>
          </div>}
        </div>
      </div>
    </header>

    {sM&&<Modal title="⚙️ Configurações" onClose={()=>setSM(false)}>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
        <FF label="Rendimento Carcaça (%)"><input type="number" min="40" max="65" style={INP} value={sF.rendimento??50} onChange={e=>setSF({...sF,rendimento:Number(e.target.value)})}/><div style={{fontSize:10,color:"#5a4f38",marginTop:2}}>Nelore ≈ 50-52%</div></FF>
        <FF label="Unidade"><select style={INP} value={sF.unidade||"arroba"} onChange={e=>setSF({...sF,unidade:e.target.value})}><option value="arroba">Arroba (@)</option><option value="kg">Quilograma (kg)</option></select></FF>
        <FF label="Meta Venda – Machos (kg)"><input type="number" style={INP} value={sF.metaMachoKg??480} onChange={e=>setSF({...sF,metaMachoKg:Number(e.target.value)})}/><div style={{fontSize:10,color:"#5a4f38",marginTop:2}}>= {kg2arr(sF.metaMachoKg??480,sF.rendimento??50).toFixed(1)} @ (rend. {sF.rendimento??50}%)</div></FF>
        <FF label="Meta Venda – Fêmeas (kg)"><input type="number" style={INP} value={sF.metaFemeaKg??360} onChange={e=>setSF({...sF,metaFemeaKg:Number(e.target.value)})}/><div style={{fontSize:10,color:"#5a4f38",marginTop:2}}>= {kg2arr(sF.metaFemeaKg??360,sF.rendimento??50).toFixed(1)} @ (rend. {sF.rendimento??50}%)</div></FF>
      </div>
      <div style={{background:"#fef9c3",borderRadius:7,padding:"8px 11px",fontSize:11,color:"#854d0e",marginBottom:12}}>💡 Machos ≥ 16 @ carcaça (~480 kg), fêmeas ≥ 12 @ (~360 kg). Comum abater machos com 18-20 @.</div>
      <div style={{display:"flex",gap:9,justifyContent:"flex-end"}}><button style={btnS("g")} onClick={()=>setSM(false)}>Cancelar</button><button style={btnS("p")} onClick={()=>{setCfg(sF);setSM(false);}}><Check size={13}/> Salvar</button></div>
    </Modal>}

    {convM&&<Modal title="🔄 Conversor kg ↔ Arroba" onClose={()=>setConvM(false)}>
      <div style={{background:"#fff",border:"1px solid "+BRD,borderRadius:8,padding:14}}>
        <div style={{fontSize:11,color:"#5a4f38",marginBottom:8}}>Rendimento: {rend}% &nbsp;|&nbsp; Fórmula: arrobas = (kg × {rend}%) ÷ 15</div>
        <div style={{display:"flex",gap:10,alignItems:"flex-end",flexWrap:"wrap"}}>
          <div style={{flex:1,minWidth:110}}>
            <label style={{fontSize:11,fontWeight:600,color:"#5a4f38",display:"block",marginBottom:3}}>{convModo==="kg2arr"?"Peso vivo (kg)":"Arrobas (@)"}</label>
            <input type="number" style={INP} value={convVal} onChange={e=>setConvVal(e.target.value)} placeholder={convModo==="kg2arr"?"Ex: 480":"Ex: 16"}/>
          </div>
          <select style={{...INP,width:"auto"}} value={convModo} onChange={e=>{setConvModo(e.target.value);setConvVal("");}}>
            <option value="kg2arr">kg → Arroba carcaça</option>
            <option value="arr2kg">Arroba → kg vivo</option>
          </select>
          {convRes&&<div style={{background:"#f0fdf4",border:"1px solid #86efac",borderRadius:8,padding:"7px 14px"}}>
            <div style={{fontSize:11,color:"#166534",fontWeight:600}}>{convRes.lbl}</div>
            <div style={{fontSize:19,fontWeight:700,color:G2}}>{convRes.v}</div>
          </div>}
        </div>
      </div>
    </Modal>}
    </>
  );
}

// ─── Main Dashboard Component ─────────────────────────────────────────────────
export default function Dashboard({user,userProfile}){
  const isAdmin = userProfile?.role==="admin";
  const [tab,setTab]       = useState("dashboard");
  const [sideOpen,setSideOpen] = useState(true);
  const [online,setOnline] = useState(true);
  const [loading,setLoading] = useState(true);

  const [animais,setAR]=useState([]);
  const [vacinas,setVR]=useState([]);
  const [pesagens,setPR]=useState([]);
  const [custos,setCR]=useState([]);
  // Refs para sempre ter o valor mais atual (evita stale closure em saves rápidos)
  const animaisRef  = useRef([]);
  const vacinasRef  = useRef([]);
  const pesagensRef = useRef([]);
  const custosRef   = useRef([]);
  const [cfg,setCfgR]=useState(DEF_SETTINGS);
  const [allUsers,setAllUsers]=useState([]);

  const [confirm,setConfirm]=useState(null);
  const [search,setSearch]=useState("");
  const [fAni,setFAni]=useState("");
  const [histAni,setHistAni]=useState(null);
  const [pdfM,setPdfM]=useState(false);

  const [aM,setAM]=useState(false); const [aE,setAE]=useState(null); const [aF,setAF]=useState({});
  const [vM,setVM]=useState(false); const [vE,setVE]=useState(null); const [vF,setVF]=useState({});
  const [pM,setPM]=useState(false); const [pE,setPE]=useState(null); const [pF,setPF]=useState({});
  const [cM,setCM]=useState(false); const [cE,setCE]=useState(null); const [cF,setCF]=useState({});
  const [uM,setUM]=useState(false); const [uF,setUF]=useState({});

  // Firebase listeners
  useEffect(()=>{
    let ready={animais:false,vacinas:false,pesagens:false,custos:false,settings:false};
    const check=()=>{if(Object.values(ready).every(Boolean))setLoading(false);};
    const unsubs=[
      onSnapshot(doc(db,FBDOC,"animais"),  s=>{setAR(s.exists()?s.data().items||[]:[]);ready.animais=true;check();},  ()=>{ready.animais=true;check();setOnline(false);}),
      onSnapshot(doc(db,FBDOC,"vacinas"),  s=>{setVR(s.exists()?s.data().items||[]:[]);ready.vacinas=true;check();},  ()=>{ready.vacinas=true;check();}),
      onSnapshot(doc(db,FBDOC,"pesagens"), s=>{setPR(s.exists()?s.data().items||[]:[]);ready.pesagens=true;check();}, ()=>{ready.pesagens=true;check();}),
      onSnapshot(doc(db,FBDOC,"custos"),   s=>{setCR(s.exists()?s.data().items||[]:[]);ready.custos=true;check();},   ()=>{ready.custos=true;check();}),
      onSnapshot(doc(db,FBDOC,"settings"), s=>{if(s.exists()&&s.data().items)setCfgR({...DEF_SETTINGS,...s.data().items[0]});ready.settings=true;check();}, ()=>{ready.settings=true;check();}),
    ];
    const on=()=>setOnline(true); const off=()=>setOnline(false);
    window.addEventListener("online",on); window.addEventListener("offline",off);
    const t=setTimeout(()=>setLoading(false),8000);
    return ()=>{unsubs.forEach(u=>u());window.removeEventListener("online",on);window.removeEventListener("offline",off);clearTimeout(t);};
  },[]);

  // Load users for admin
  useEffect(()=>{
    if(!isAdmin)return;
    getDocs(collection(db,"users")).then(snap=>setAllUsers(snap.docs.map(d=>d.data()))).catch(()=>{});
  },[isAdmin]);

  const setAnimais  = d=>{ animaisRef.current=d;  setAR(d);  fbSave("animais",  d); };
  const setVacinas  = d=>{ vacinasRef.current=d;  setVR(d);  fbSave("vacinas",  d); };
  const setPesagens = d=>{ pesagensRef.current=d; setPR(d);  fbSave("pesagens", d); };
  const setCustos   = d=>{ custosRef.current=d;   setCR(d);  fbSave("custos",   d); };
  const setCfg      = d=>{setCfgR(d);fbSave("settings",[d]);};

  const u=cfg.unidade, rend=cfg.rendimento;
  const alerts=buildAlerts(animais,vacinas,pesagens);
  const urgente=alerts.filter(x=>x.prio===1);
  const atencao=alerts.filter(x=>x.prio===2);
  const venda=animais.map(a=>{const sp=saleProgress(a,pesagens,cfg);return sp?{a,sp}:null;}).filter(Boolean).sort((x,y)=>y.sp.pct-x.sp.pct);
  const prontos=venda.filter(x=>x.sp.pct>=100);
  const totalC=custos.reduce((s,c)=>s+Number(c.valor||0),0);
  const aniNome=id=>{const a=animais.find(x=>x.id===id);return a?(a.nome?a.brinco+" – "+a.nome:a.brinco):"–";};
  const aniFilt=animais.filter(a=>!search||(a.brinco+a.nome+a.raca).toLowerCase().includes(search.toLowerCase()));
  const vacFilt=vacinas.filter(v=>!fAni||v.animalId===fAni).sort((a,b)=>new Date(b.data)-new Date(a.data));
  const pesFilt=pesagens.filter(p=>!fAni||p.animalId===fAni).sort((a,b)=>new Date(b.data)-new Date(a.data));

  // CRUD – Animals
  const openAA=()=>{setAE(null);setAF({sexo:"M",raca:"Nelore",status:"Ativo",dataNascimento:todayStr()});setAM(true);};
  const openAE=a=>{setAE(a);setAF({...a,_meta:dispInp(a.pesoMeta,u,rend)});setAM(true);};
  const saveA=()=>{if(!aF.brinco)return alert("Brinco é obrigatório");const meta=aF._meta?parseInp(aF._meta,u,rend):undefined;const d={...aF,pesoMeta:meta||undefined};delete d._meta;if(aE)setAnimais(animais.map(a=>a.id===aE.id?{...d,id:aE.id}:a));else setAnimais([...animais,{...d,id:uid()}]);setAM(false);};
  const delA=id=>setConfirm({msg:"Remover este animal e todos seus registros?",ok:()=>{setAnimais(animaisRef.current.filter(a=>a.id!==id));setVacinas(vacinasRef.current.filter(v=>v.animalId!==id));setPesagens(pesagensRef.current.filter(p=>p.animalId!==id));setConfirm(null);}});

  // CRUD – Vacinas
  const openVA=anid=>{setVE(null);setVF({animalId:anid||"",tipo:"aftosa",data:todayStr(),dose:"1ª dose"});setVM(true);};
  const openVE=v=>{setVE(v);setVF({...v});setVM(true);};
  const saveV=()=>{if(!vF.animalId||!vF.data)return alert("Preencha os campos");if(vE)setVacinas(vacinas.map(v=>v.id===vE.id?{...vF,id:vE.id}:v));else setVacinas([...vacinas,{...vF,id:uid()}]);setVM(false);};
  const delV=id=>setConfirm({msg:"Remover registro de vacina?",ok:()=>{setVacinas(vacinas.filter(v=>v.id!==id));setConfirm(null);}});

  // CRUD – Pesagens
  const openPA=anid=>{setPE(null);setPF({animalId:anid||"",data:todayStr(),_peso:""});setPM(true);};
  const openPE=p=>{setPE(p);setPF({...p,_peso:dispInp(p.peso,u,rend)});setPM(true);};
  const saveP=()=>{if(!pF.animalId||!pF._peso||!pF.data)return alert("Preencha os campos");const kg=parseInp(pF._peso,u,rend);if(!kg)return alert("Peso inválido");const d={...pF,peso:kg};delete d._peso;if(pE)setPesagens(pesagens.map(p=>p.id===pE.id?{...d,id:pE.id}:p));else setPesagens([...pesagens,{...d,id:uid()}]);setPM(false);};
  const delP=id=>setConfirm({msg:"Remover registro de pesagem?",ok:()=>{setPesagens(pesagens.filter(p=>p.id!==id));setConfirm(null);}});

  // CRUD – Custos
  const openCA=()=>{setCE(null);setCF({data:todayStr(),categoria:"Vacinas",descricao:"",valor:"",animalId:""});setCM(true);};
  const openCE=c=>{setCE(c);setCF({...c});setCM(true);};
  const saveC=()=>{if(!cF.valor||!cF.descricao)return alert("Preencha os campos");if(cE)setCustos(custos.map(c=>c.id===cE.id?{...cF,id:cE.id}:c));else setCustos([...custos,{...cF,id:uid(),valor:Number(cF.valor)}]);setCM(false);};
  const delC=id=>setConfirm({msg:"Remover lançamento?",ok:()=>{setCustos(custosRef.current.filter(c=>c.id!==id));setConfirm(null);}});

  // PDF (simplified – uses same functions from original)
  const CSS_PDF=`body{font-family:Georgia,serif;color:#1a1a0a;background:#fff;margin:0;padding:0}*{box-sizing:border-box}h1{margin:0;font-size:22px}h2{font-size:15px;color:#2d5a1b;margin:18px 0 6px;border-bottom:2px solid #d9ceb8;padding-bottom:4px}.hdr{background:#1a3a1a;color:#fff;padding:16px 24px;display:flex;justify-content:space-between;align-items:center;margin-bottom:20px}.cards{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:16px}.card{background:#f7f3eb;border:1px solid #d9ceb8;border-radius:8px;padding:10px;text-align:center}.card .val{font-size:20px;font-weight:700;color:#1a3a1a}.card .lbl{font-size:10px;color:#5a4f38;font-weight:600}table{width:100%;border-collapse:collapse;font-size:12px;margin-bottom:14px}th{background:#ede9de;padding:6px 8px;text-align:left;font-size:11px;color:#5a4f38;border-bottom:1px solid #d9ceb8}td{padding:5px 8px;border-bottom:1px solid #f0ece0}.footer{margin-top:24px;padding-top:10px;border-top:1px solid #d9ceb8;font-size:10px;color:#9a8f7a;text-align:center}.prog{background:#e9e5d8;border-radius:99px;height:7px}.prog-b{height:7px;border-radius:99px}@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}`;
  const openPrint=(html,title)=>{const w=window.open("","_blank","width=900,height=700");if(!w)return alert("Permita pop-ups para gerar PDF.");w.document.write("<!DOCTYPE html><html><head><meta charset='utf-8'><title>"+title+"</title><style>"+CSS_PDF+"</style></head><body>"+html+"<div class='footer'>Gerado pelo GadoGest em "+new Date().toLocaleDateString("pt-BR")+" "+new Date().toLocaleTimeString("pt-BR")+"</div><script>window.onload=function(){setTimeout(function(){window.print();},400);}<\/script></body></html>");w.document.close();};
  const genFull=()=>{const rankRows=venda.map(({a,sp},i)=>`<tr><td>${i+1}</td><td><strong>${a.brinco}</strong>${a.nome?" – "+a.nome:""}</td><td>${a.raca}</td><td>${a.sexo==="M"?"Macho":"Fêmea"}</td><td>${fmtIdade(a.dataNascimento)}</td><td>${sp.arr.toFixed(1)} @ / ${sp.kg.toFixed(0)} kg</td><td>${sp.arrMeta.toFixed(1)} @ / ${sp.meta} kg</td><td>${sp.pct}%</td><td>${sp.pct>=100?"PRONTO":sp.pct>=85?"Quase":"Engorda"}</td></tr>`).join("");const aniRows=animais.map(a=>{const lp=lastPeso(a.id,pesagens);const ws=pesoSt(a,pesagens);return `<tr><td>${a.brinco}</td><td>${a.nome||"–"}</td><td>${a.raca||"–"}</td><td>${a.sexo==="M"?"Macho":"Fêmea"}</td><td>${fmtIdade(a.dataNascimento)}</td><td>${a.status||"Ativo"}</td><td>${lp?Number(lp.peso).toFixed(0)+" kg / "+kg2arr(lp.peso,rend).toFixed(1)+" @":"Sem pesagem"}</td><td>${ws?ws.st:"–"}</td></tr>`;}).join("");return `<div class="hdr"><div><h1>🌿 GadoGest – Relatório Geral</h1><small>Gado de Corte</small></div><div style="color:#a5c87a">Data: ${new Date().toLocaleDateString("pt-BR")}</div></div><h2>Resumo</h2><div class="cards"><div class="card"><div class="val">${animais.length}</div><div class="lbl">Animais</div></div><div class="card"><div class="val" style="color:#16a34a">${prontos.length}</div><div class="lbl">Prontos Venda</div></div><div class="card"><div class="val" style="color:#dc2626">${urgente.length}</div><div class="lbl">Alertas Urgentes</div></div><div class="card"><div class="val" style="color:#d97706">${fmtBRL(totalC)}</div><div class="lbl">Custo Total</div></div></div><h2>Ranking de Venda</h2><table><thead><tr><th>#</th><th>Animal</th><th>Raça</th><th>Sexo</th><th>Idade</th><th>Peso Atual</th><th>Meta</th><th>%</th><th>Status</th></tr></thead><tbody>${rankRows}</tbody></table><h2>Todos os Animais</h2><table><thead><tr><th>Brinco</th><th>Nome</th><th>Raça</th><th>Sexo</th><th>Idade</th><th>Status</th><th>Peso Atual</th><th>Crescimento</th></tr></thead><tbody>${aniRows}</tbody></table>`;};
  const genAnimal=(animal)=>{const aniPes=pesagens.filter(p=>p.animalId===animal.id).sort((a,b)=>new Date(b.data)-new Date(a.data));const aniVac=vacinas.filter(v=>v.animalId===animal.id).sort((a,b)=>new Date(b.data)-new Date(a.data));const sp=saleProgress(animal,pesagens,cfg);const meta=animal.pesoMeta||(animal.sexo==="M"?cfg.metaMachoKg:cfg.metaFemeaKg);const pesRows=aniPes.map(p=>`<tr><td>${fmtDate(p.data)}</td><td>${Number(p.peso).toFixed(1)} kg</td><td>${kg2arr(p.peso,rend).toFixed(2)} @</td><td>${p.observacoes||"–"}</td></tr>`).join("");const vacRows=aniVac.map(v=>{const tp=VACINAS.find(t=>t.id===v.tipo);return `<tr><td>${tp?tp.nome:v.tipo}</td><td>${fmtDate(v.data)}</td><td>${v.dose||"–"}</td><td>${v.veterinario||"–"}</td></tr>`;}).join("");return `<div class="hdr"><div><h1>🐄 GadoGest – Ficha do Animal</h1></div><div style="color:#a5c87a;text-align:right"><div style="font-size:18px;font-weight:700">${animal.brinco}${animal.nome?" – "+animal.nome:""}</div><div>${animal.raca} · ${animal.sexo==="M"?"Macho":"Fêmea"} · ${fmtIdade(animal.dataNascimento)}</div></div></div><table style="margin-bottom:16px"><tbody><tr><td><strong>Brinco</strong></td><td>${animal.brinco}</td><td><strong>Status</strong></td><td>${animal.status||"Ativo"}</td></tr><tr><td><strong>Raça</strong></td><td>${animal.raca}</td><td><strong>Lote</strong></td><td>${animal.lote||"–"}</td></tr><tr><td><strong>Nascimento</strong></td><td>${fmtDate(animal.dataNascimento)}</td><td><strong>Pasto</strong></td><td>${animal.pasto||"–"}</td></tr></tbody></table>${sp?`<h2>Progresso de Venda: ${sp.pct}% – ${sp.pct>=100?"PRONTO":sp.pct>=85?"Quase pronto":"Em engorda"}</h2><div style="margin-bottom:14px"><div class="prog"><div class="prog-b" style="width:${sp.pct}%;background:${sp.pct>=100?"#16a34a":sp.pct>=85?"#d97706":"#9ca3af"}"></div></div><div style="font-size:11px;margin-top:4px">Atual: ${sp.arr.toFixed(1)} @ / ${sp.kg.toFixed(0)} kg &nbsp;|&nbsp; Meta: ${sp.arrMeta.toFixed(1)} @ / ${sp.meta} kg</div></div>`:""}<h2>Histórico de Pesagens</h2>${pesRows?`<table><thead><tr><th>Data</th><th>Peso (kg)</th><th>Arrobas</th><th>Obs</th></tr></thead><tbody>${pesRows}</tbody></table>`:"<p style='color:#9a8f7a;font-size:12px'>Nenhuma pesagem registrada.</p>"}<h2>Histórico de Vacinas</h2>${vacRows?`<table><thead><tr><th>Vacina</th><th>Data</th><th>Dose</th><th>Veterinário</th></tr></thead><tbody>${vacRows}</tbody></table>`:"<p style='color:#9a8f7a;font-size:12px'>Nenhuma vacina registrada.</p>"}`;};

  const histData=histAni?pesagens.filter(p=>p.animalId===histAni.id).sort((a,b)=>new Date(a.data)-new Date(b.data)).map(p=>({data:fmtDate(p.data),v:u==="arroba"?parseFloat(kg2arr(p.peso,rend).toFixed(1)):parseFloat(Number(p.peso).toFixed(1))})):[];
  const histMeta=histAni?(u==="arroba"?parseFloat(kg2arr(histAni.pesoMeta||(histAni.sexo==="M"?cfg.metaMachoKg:cfg.metaFemeaKg),rend).toFixed(1)):(histAni.pesoMeta||(histAni.sexo==="M"?cfg.metaMachoKg:cfg.metaFemeaKg))):null;

  if(loading) return <div style={{minHeight:"100vh",background:G2,display:"flex",alignItems:"center",justifyContent:"center",flexDirection:"column",gap:12}}><Beef size={40} color="#8bc34a"/><div style={{color:"#8bc34a",fontFamily:"Georgia,serif",fontSize:15}}>Carregando dados...</div></div>;

  return (
    <div style={{display:"flex",height:"100vh",background:CREAM,overflow:"hidden"}}>
      <Sidebar tab={tab} setTab={setTab} alerts={alerts} animais={animais} prontos={prontos} isAdmin={isAdmin} sideOpen={sideOpen} setSideOpen={setSideOpen}/>
      <div style={{flex:1,display:"flex",flexDirection:"column",overflow:"hidden",marginLeft:sideOpen?SIDEBAR_W:0,transition:"margin-left .25s"}}>
        <TopBar tab={tab} user={user} userProfile={userProfile} online={online} cfg={cfg} setCfg={setCfg} sideOpen={sideOpen} setSideOpen={setSideOpen} onPdf={()=>setPdfM(true)}/>
        <main style={{flex:1,overflowY:"auto",padding:20}}>

          {/* ═══ DASHBOARD ═══ */}
          {tab==="dashboard"&&<div>
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(160px,1fr))",gap:12,marginBottom:20}}>
              {[
                {icon:<Beef size={18} color="#fff"/>,label:"Total Animais",   value:animais.length,         color:G,       sub:animais.filter(a=>a.status==="Ativo").length+" ativos"},
                {icon:<ShoppingCart size={18} color="#fff"/>,label:"Prontos p/Venda", value:prontos.length,         color:"#16a34a",sub:"atingiram a meta"},
                {icon:<AlertCircle size={18} color="#fff"/>,label:"Alertas Urgentes",value:urgente.length,         color:"#dc2626",sub:atencao.length+" atenções"},
                {icon:<DollarSign size={18} color="#fff"/>, label:"Custo Total",      value:fmtBRL(totalC),         color:"#d97706",sub:custos.length+" lançamentos"},
              ].map((c,i)=><div key={i} style={{background:"#fff",borderRadius:10,border:"1px solid "+BRD,padding:"13px 16px",display:"flex",alignItems:"center",gap:12,boxShadow:"0 1px 4px rgba(0,0,0,.05)"}}>
                <div style={{width:40,height:40,borderRadius:9,display:"flex",alignItems:"center",justifyContent:"center",background:c.color,flexShrink:0}}>{c.icon}</div>
                <div style={{minWidth:0}}>
                  <div style={{fontSize:10,color:"#5a4f38",fontWeight:700,marginBottom:1}}>{c.label}</div>
                  <div style={{fontSize:20,fontWeight:700,color:G2,lineHeight:1.1}}>{c.value}</div>
                  {c.sub&&<div style={{fontSize:10,color:"#5a4f38",marginTop:1}}>{c.sub}</div>}
                </div>
              </div>)}
            </div>

            {urgente.length>0&&<div style={{background:"#fee2e2",border:"1px solid #fca5a5",borderRadius:8,padding:12,marginBottom:14,cursor:"pointer"}} onClick={()=>setTab("alertas")}>
              <div style={{fontWeight:700,color:"#991b1b",marginBottom:4,fontSize:13,display:"flex",alignItems:"center",gap:5}}><AlertTriangle size={14}/> {urgente.length} alerta{urgente.length>1?"s":""} urgente{urgente.length>1?"s":""} – clique para ver todos</div>
              {urgente.slice(0,2).map(a=><div key={a.id} style={{fontSize:12,color:"#7f1d1d",marginBottom:2}}>🔴 <strong>{a.nome}</strong>: {a.msg}</div>)}
              {urgente.length>2&&<div style={{fontSize:11,color:"#991b1b"}}>+{urgente.length-2} mais...</div>}
            </div>}

            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:14,marginBottom:14}}>
              <div style={{background:"#fff",borderRadius:10,border:"1px solid "+BRD,padding:16,boxShadow:"0 1px 4px rgba(0,0,0,.05)"}}>
                <div style={{fontWeight:700,color:G2,fontSize:13,marginBottom:10,display:"flex",alignItems:"center",gap:6}}><TrendingUp size={14}/> Custos por Mês (6 meses)</div>
                <CustosChart custos={custos}/>
              </div>
              <div style={{background:"#fff",borderRadius:10,border:"1px solid "+BRD,padding:16,boxShadow:"0 1px 4px rgba(0,0,0,.05)"}}>
                <div style={{fontWeight:700,color:G2,fontSize:13,marginBottom:10,display:"flex",alignItems:"center",gap:6}}><Activity size={14}/> Animais por Status</div>
                <StatusChart animais={animais}/>
              </div>
            </div>

            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:14,marginBottom:14}}>
              <div style={{background:"#fff",borderRadius:10,border:"1px solid "+BRD,padding:16,boxShadow:"0 1px 4px rgba(0,0,0,.05)"}}>
                <div style={{fontWeight:700,color:G2,fontSize:13,marginBottom:10,display:"flex",alignItems:"center",gap:6}}><ShoppingCart size={14}/> Ranking de Venda – Top 8</div>
                <RankingChart venda={venda} cfg={cfg}/>
              </div>
              <div style={{background:"#fff",borderRadius:10,border:"1px solid "+BRD,padding:16,boxShadow:"0 1px 4px rgba(0,0,0,.05)"}}>
                <div style={{fontWeight:700,color:G2,fontSize:13,marginBottom:10,display:"flex",alignItems:"center",gap:6}}><Syringe size={14}/> Conformidade de Vacinas (%)</div>
                <VacinasChart animais={animais} vacinas={vacinas}/>
              </div>
            </div>

            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:14,marginBottom:14}}>
              <div style={{background:"#fff",borderRadius:10,border:"1px solid "+BRD,padding:16,boxShadow:"0 1px 4px rgba(0,0,0,.05)"}}>
                <div style={{fontWeight:700,color:G2,fontSize:13,marginBottom:10,display:"flex",alignItems:"center",gap:6}}><Scale size={14}/> Peso Médio por Raça {u==="arroba"?"(@)":"(kg)"}</div>
                <PesoRacaChart animais={animais} pesagens={pesagens} cfg={cfg}/>
              </div>
              <div style={{background:"#fff",borderRadius:10,border:"1px solid "+BRD,padding:16,boxShadow:"0 1px 4px rgba(0,0,0,.05)"}}>
                <div style={{fontWeight:700,color:G2,fontSize:13,marginBottom:10,display:"flex",alignItems:"center",gap:6}}><TrendingUp size={14}/> Evolução Peso Médio do Rebanho (kg)</div>
                <PesoMedioChart pesagens={pesagens}/>
              </div>
            </div>

            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:14}}>
              <div style={{background:"#fff",borderRadius:10,border:"1px solid "+BRD,padding:16,boxShadow:"0 1px 4px rgba(0,0,0,.05)"}}>
                <div style={{fontWeight:700,color:G2,fontSize:13,marginBottom:10,display:"flex",alignItems:"center",gap:6}}><DollarSign size={14}/> Custos por Categoria</div>
                <CustosCatChart custos={custos}/>
              </div>
              <div style={{background:"#fff",borderRadius:10,border:"1px solid "+BRD,padding:16,boxShadow:"0 1px 4px rgba(0,0,0,.05)"}}>
                <div style={{fontWeight:700,color:G2,fontSize:13,marginBottom:10}}>📅 Calendário Sanitário</div>
                <div style={{display:"flex",flexDirection:"column",gap:6,maxHeight:200,overflowY:"auto"}}>
                  {VACINAS.filter(v=>v.id!=="outra").map(v=><div key={v.id} style={{fontSize:12,padding:"5px 10px",background:"#faf9f5",borderRadius:6,borderLeft:"3px solid "+v.cor,color:"#2a2015"}}><strong>{v.nome}</strong>{v.obrig?<span style={{fontSize:10,background:"#fee2e2",color:"#991b1b",borderRadius:10,padding:"1px 6px",marginLeft:6}}>Obrig.</span>:null}<div style={{fontSize:10,color:"#5a4f38",marginTop:1}}>{v.obs}</div></div>)}
                </div>
              </div>
            </div>
          </div>}

          {/* ═══ VENDA ═══ */}
          {tab==="venda"&&<div>
            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:14,flexWrap:"wrap",gap:8}}>
              <div style={{fontSize:13,color:"#5a4f38"}}>Meta: machos {u==="arroba"?kg2arr(cfg.metaMachoKg,rend).toFixed(1)+" @":cfg.metaMachoKg+" kg"}, fêmeas {u==="arroba"?kg2arr(cfg.metaFemeaKg,rend).toFixed(1)+" @":cfg.metaFemeaKg+" kg"} — Rendimento: {rend}%</div>
            </div>
            {prontos.length>0&&<div style={{background:"#f0fdf4",border:"1.5px solid #86efac",borderRadius:9,padding:"11px 14px",marginBottom:12}}>
              <div style={{fontWeight:700,color:"#166534",fontSize:13,marginBottom:5}}>✅ {prontos.length} animal(is) pronto(s) para venda!</div>
              <div style={{display:"flex",gap:7,flexWrap:"wrap"}}>{prontos.map(({a,sp})=><span key={a.id} style={{background:"#dcfce7",borderRadius:20,padding:"3px 11px",fontSize:13,fontWeight:600,color:"#166534"}}>{a.brinco}{a.nome?" – "+a.nome:""} {u==="arroba"?sp.arr.toFixed(1)+" @":sp.kg.toFixed(0)+" kg"}</span>)}</div>
            </div>}
            {venda.length===0?<div style={{background:"#fff",borderRadius:10,border:"1px solid "+BRD,padding:36,textAlign:"center"}}><Scale size={36} color="#9ca3af" style={{marginBottom:10}}/><div style={{color:"#5a4f38",fontSize:13}}>Registre pesagens para ver o ranking.</div></div>
            :<div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(300px,1fr))",gap:10}}>
              {venda.map(({a,sp},i)=>{const pronto=sp.pct>=100,quase=sp.pct>=85&&!pronto;return(
                <div key={a.id} style={{background:pronto?"#f0fdf4":quase?"#fffbeb":"#fff",border:"1.5px solid "+(pronto?"#86efac":quase?"#fcd34d":"#e5dcc8"),borderRadius:10,padding:"13px 14px"}}>
                  <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:8}}>
                    <div style={{display:"flex",alignItems:"center",gap:8}}>
                      <div style={{width:24,height:24,borderRadius:"50%",background:pronto?"#16a34a":quase?"#d97706":"#9ca3af",color:"#fff",display:"flex",alignItems:"center",justifyContent:"center",fontSize:11,fontWeight:700}}>{i+1}</div>
                      <div>
                        <div style={{fontWeight:700,fontSize:13,color:G2}}>{a.brinco}{a.nome?" – "+a.nome:""}</div>
                        <div style={{fontSize:11,color:"#5a4f38"}}>{a.raca} · {a.sexo==="M"?"Macho":"Fêmea"} · {fmtIdade(a.dataNascimento)}</div>
                      </div>
                    </div>
                    {badge(pronto?"verde":quase?"amar":"cin",pronto?"✅ PRONTO":quase?"⏳ Quase":"Em engorda")}
                  </div>
                  <div style={{marginBottom:8}}>
                    <div style={{display:"flex",justifyContent:"space-between",fontSize:11,color:"#5a4f38",marginBottom:3}}><span>Progresso</span><span style={{fontWeight:700}}>{sp.pct}%</span></div>
                    <ProgressBar pct={sp.pct}/>
                  </div>
                  <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:5,marginBottom:8}}>
                    {[{lbl:"Atual",val:u==="arroba"?sp.arr.toFixed(1)+" @":sp.kg.toFixed(0)+" kg"},{lbl:"Meta",val:u==="arroba"?sp.arrMeta.toFixed(1)+" @":sp.meta+" kg"},{lbl:"Falta",val:pronto?"–":u==="arroba"?(sp.arrMeta-sp.arr).toFixed(1)+" @":sp.faltaKg.toFixed(0)+" kg"}].map(x=><div key={x.lbl} style={{background:"#faf9f5",borderRadius:6,padding:"5px 8px",textAlign:"center"}}><div style={{fontSize:10,color:"#5a4f38",fontWeight:600}}>{x.lbl}</div><div style={{fontSize:13,fontWeight:700,color:G2}}>{x.val}</div></div>)}
                  </div>
                  <div style={{display:"flex",gap:7,justifyContent:"flex-end"}}>
                    <button style={{...btnS("g"),padding:"4px 9px",fontSize:11}} onClick={()=>setHistAni(a)}>📈 Histórico</button>
                    <button style={{...btnS("p"),padding:"4px 9px",fontSize:11}} onClick={()=>{setFAni(a.id);openPA(a.id);}}>+ Pesagem</button>
                  </div>
                </div>);
              })}
            </div>}
          </div>}

          {/* ═══ ANIMAIS ═══ */}
          {tab==="animais"&&<div>
            <div style={{display:"flex",gap:10,marginBottom:12,alignItems:"center",flexWrap:"wrap"}}>
              <div style={{flex:1,position:"relative",minWidth:170}}><Search size={14} style={{position:"absolute",left:9,top:9,color:"#5a4f38"}}/><input style={{...INP,paddingLeft:29}} placeholder="Buscar brinco, nome ou raça..." value={search} onChange={e=>setSearch(e.target.value)}/></div>
              <button style={btnS("p")} onClick={openAA}><Plus size={13}/> Novo Animal</button>
            </div>
            <div style={{background:"#fff",borderRadius:10,border:"1px solid "+BRD,padding:0,overflow:"hidden",boxShadow:"0 1px 4px rgba(0,0,0,.05)"}}>
              <div style={{overflowX:"auto"}}>
                <table style={{width:"100%",borderCollapse:"collapse",minWidth:680}}>
                  <thead><tr><th style={TH}>Brinco</th><th style={TH}>Nome</th><th style={TH}>Raça</th><th style={TH}>Sexo</th><th style={TH}>Idade</th><th style={TH}>Lote/Pasto</th><th style={TH}>Status</th><th style={TH}>Peso atual</th><th style={TH}>%Venda</th><th style={TH}>Ações</th></tr></thead>
                  <tbody>
                    {aniFilt.length===0?<tr><td colSpan={10} style={{...TD,textAlign:"center",padding:28,color:"#5a4f38"}}>{animais.length===0?"Nenhum animal – clique em + Novo Animal":"Sem resultados."}</td></tr>
                    :aniFilt.map(a=>{const ws=pesoSt(a,pesagens);const sp=saleProgress(a,pesagens,cfg);const al=alerts.filter(x=>x.animalId===a.id);return(
                      <tr key={a.id} style={{background:al.some(x=>x.prio===1)?"#fff5f5":undefined}}>
                        <td style={TD}><strong>{a.brinco}</strong>{al.length>0&&<span style={{marginLeft:3}}>{al.some(x=>x.prio===1)?"🔴":"🟡"}</span>}</td>
                        <td style={TD}>{a.nome||"–"}</td>
                        <td style={TD}>{a.raca||"–"}</td>
                        <td style={TD}>{badge(a.sexo==="M"?"azul":"roxo",a.sexo==="M"?"Macho":"Fêmea")}</td>
                        <td style={TD}>{fmtIdade(a.dataNascimento)}</td>
                        <td style={TD}>{[a.lote,a.pasto].filter(Boolean).join("/")||"–"}</td>
                        <td style={TD}>{badge(a.status==="Ativo"?"verde":a.status==="Vendido"?"azul":"cin",a.status||"Ativo")}</td>
                        <td style={TD}>{ws?<span style={{fontSize:12,fontWeight:600,color:ws.st==="ideal"?"#166534":ws.st==="baixo"?"#991b1b":"#854d0e"}}>{fmtPeso(ws.kg,u,rend,0)} {ws.st==="ideal"?"✓":ws.st==="baixo"?"⬇":"⬆"}</span>:<span style={{color:"#9ca3af",fontSize:11}}>Sem pesagem</span>}</td>
                        <td style={TD}>{sp?<div style={{display:"flex",alignItems:"center",gap:5,minWidth:70}}><ProgressBar pct={sp.pct}/><span style={{fontSize:11,fontWeight:700,color:sp.pct>=100?"#16a34a":sp.pct>=85?"#d97706":"#6b7280",flexShrink:0}}>{sp.pct}%</span></div>:"–"}</td>
                        <td style={TD}><div style={{display:"flex",gap:4}}>
                          <button style={{...btnS("g"),padding:"3px 6px"}} onClick={()=>openAE(a)}><Edit2 size={11}/></button>
                          <button style={{...btnS("g"),padding:"3px 6px"}} onClick={()=>{setFAni(a.id);setTab("vacinas");}} title="Vacinas"><Syringe size={11}/></button>
                          <button style={{...btnS("g"),padding:"3px 6px"}} onClick={()=>{setFAni(a.id);setTab("pesagens");}} title="Pesagens"><Scale size={11}/></button>
                          <button style={{...btnS("d"),padding:"3px 6px"}} onClick={()=>delA(a.id)}><Trash2 size={11}/></button>
                        </div></td>
                      </tr>);
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>}

          {/* ═══ VACINAS ═══ */}
          {tab==="vacinas"&&<div>
            <div style={{display:"flex",gap:10,marginBottom:12,alignItems:"center",flexWrap:"wrap"}}>
              <select style={{...INP,width:"auto",minWidth:190}} value={fAni} onChange={e=>setFAni(e.target.value)}><option value="">Todos os animais</option>{animais.map(a=><option key={a.id} value={a.id}>{a.brinco}{a.nome?" – "+a.nome:""}</option>)}</select>
              <button style={btnS("p")} onClick={()=>openVA(fAni)}><Plus size={13}/> Registrar Vacina</button>
              {fAni&&<button style={btnS("g")} onClick={()=>setFAni("")}>✕ Limpar</button>}
            </div>
            <div style={{background:"#fff",borderRadius:10,border:"1px solid "+BRD,overflow:"hidden",boxShadow:"0 1px 4px rgba(0,0,0,.05)"}}>
              <div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",minWidth:560}}>
                <thead><tr><th style={TH}>Animal</th><th style={TH}>Vacina</th><th style={TH}>Data</th><th style={TH}>Dose</th><th style={TH}>Veterinário</th><th style={TH}>Lote</th><th style={TH}>Próxima</th><th style={TH}>Ações</th></tr></thead>
                <tbody>
                  {vacFilt.length===0?<tr><td colSpan={8} style={{...TD,textAlign:"center",padding:26,color:"#5a4f38"}}>Nenhuma vacina registrada.</td></tr>
                  :vacFilt.map(v=>{const tp=VACINAS.find(t=>t.id===v.tipo);return(<tr key={v.id}>
                    <td style={TD}><strong>{aniNome(v.animalId)}</strong></td>
                    <td style={TD}><span style={{display:"flex",alignItems:"center",gap:5}}><span style={{width:8,height:8,borderRadius:"50%",background:tp?.cor||"#6b7280",display:"inline-block"}}/>{tp?.nome||v.tipo}</span></td>
                    <td style={TD}>{fmtDate(v.data)}</td>
                    <td style={TD}>{v.dose||"–"}</td>
                    <td style={TD}>{v.veterinario||"–"}</td>
                    <td style={TD}>{v.lote||"–"}</td>
                    <td style={TD}>{v.proxima?fmtDate(v.proxima):"–"}</td>
                    <td style={TD}><div style={{display:"flex",gap:4}}>
                      <button style={{...btnS("g"),padding:"3px 6px"}} onClick={()=>openVE(v)}><Edit2 size={11}/></button>
                      <button style={{...btnS("d"),padding:"3px 6px"}} onClick={()=>delV(v.id)}><Trash2 size={11}/></button>
                    </div></td>
                  </tr>);})}
                </tbody>
              </table></div>
            </div>
          </div>}

          {/* ═══ PESAGENS ═══ */}
          {tab==="pesagens"&&<div>
            <div style={{display:"flex",gap:10,marginBottom:12,alignItems:"center",flexWrap:"wrap"}}>
              <select style={{...INP,width:"auto",minWidth:190}} value={fAni} onChange={e=>setFAni(e.target.value)}><option value="">Todos os animais</option>{animais.map(a=><option key={a.id} value={a.id}>{a.brinco}{a.nome?" – "+a.nome:""}</option>)}</select>
              <button style={btnS("p")} onClick={()=>openPA(fAni)}><Plus size={13}/> Registrar Pesagem</button>
              {fAni&&<button style={btnS("g")} onClick={()=>setFAni("")}>✕ Limpar</button>}
            </div>
            {fAni&&pesFilt.length>1&&<div style={{background:"#fff",borderRadius:10,border:"1px solid "+BRD,padding:16,marginBottom:12,boxShadow:"0 1px 4px rgba(0,0,0,.05)"}}>
              <div style={{fontWeight:700,color:G2,fontSize:13,marginBottom:8}}>📈 Evolução – {aniNome(fAni)} ({u==="arroba"?"@":"kg"})</div>
              <ResponsiveContainer width="100%" height={180}><LineChart data={pesFilt.slice().reverse().map(p=>({data:fmtDate(p.data),v:u==="arroba"?parseFloat(kg2arr(p.peso,rend).toFixed(1)):parseFloat(Number(p.peso).toFixed(1))}))}><CartesianGrid strokeDasharray="3 3" stroke="#e5dcc8"/><XAxis dataKey="data" style={{fontSize:9}}/><YAxis style={{fontSize:9}} unit={u==="arroba"?" @":" kg"}/><Tooltip formatter={v=>v+(u==="arroba"?" @":" kg")}/><Line type="monotone" dataKey="v" stroke={G} strokeWidth={2} dot={{fill:G,r:3}}/></LineChart></ResponsiveContainer>
            </div>}
            <div style={{background:"#fff",borderRadius:10,border:"1px solid "+BRD,overflow:"hidden",boxShadow:"0 1px 4px rgba(0,0,0,.05)"}}>
              <div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",minWidth:540}}>
                <thead><tr><th style={TH}>Animal</th><th style={TH}>Data</th><th style={TH}>kg</th><th style={TH}>Arrobas (@)</th><th style={TH}>Idade</th><th style={TH}>Crescimento</th><th style={TH}>Obs</th><th style={TH}>Ações</th></tr></thead>
                <tbody>
                  {pesFilt.length===0?<tr><td colSpan={8} style={{...TD,textAlign:"center",padding:26,color:"#5a4f38"}}>Nenhuma pesagem registrada.</td></tr>
                  :pesFilt.map(p=>{const ani=animais.find(a=>a.id===p.animalId);const m=ani?Math.floor((new Date(p.data)-new Date(ani.dataNascimento))/(1000*60*60*24*30.44)):null;const ref=m!=null?PESO_REF.find(r=>m>=r.min&&m<r.max):null;const st=ref?(p.peso<ref.minP?"baixo":p.peso>ref.maxP?"alto":"ideal"):null;return(<tr key={p.id}>
                    <td style={TD}><strong>{aniNome(p.animalId)}</strong></td>
                    <td style={TD}>{fmtDate(p.data)}</td>
                    <td style={TD}><strong>{Number(p.peso).toFixed(1)} kg</strong></td>
                    <td style={TD}><strong style={{color:G}}>{kg2arr(p.peso,rend).toFixed(2)} @</strong></td>
                    <td style={TD}>{m!=null?m+" m":"–"}</td>
                    <td style={TD}>{st?badge(st==="ideal"?"verde":st==="baixo"?"verm":"amar",st==="ideal"?"✓ Ideal":st==="baixo"?"⬇ Abaixo":"⬆ Acima")+(ref?" ("+ref.minP+"-"+ref.maxP+" kg)":""):"–"}</td>
                    <td style={TD}>{p.observacoes||"–"}</td>
                    <td style={TD}><div style={{display:"flex",gap:4}}>
                      <button style={{...btnS("g"),padding:"3px 6px"}} onClick={()=>openPE(p)}><Edit2 size={11}/></button>
                      <button style={{...btnS("d"),padding:"3px 6px"}} onClick={()=>delP(p.id)}><Trash2 size={11}/></button>
                    </div></td>
                  </tr>);})}
                </tbody>
              </table></div>
            </div>
          </div>}

          {/* ═══ CUSTOS ═══ */}
          {tab==="custos"&&<div>
            <div style={{display:"flex",gap:10,marginBottom:12,alignItems:"center"}}>
              <div style={{flex:1}}/>
              <div style={{background:"#fff",border:"1px solid "+BRD,borderRadius:7,padding:"7px 14px",fontWeight:700,color:G,fontSize:13}}>Total: {fmtBRL(totalC)}</div>
              <button style={btnS("p")} onClick={openCA}><Plus size={13}/> Novo Lançamento</button>
            </div>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:14,marginBottom:14}}>
              <div style={{background:"#fff",borderRadius:10,border:"1px solid "+BRD,padding:16,boxShadow:"0 1px 4px rgba(0,0,0,.05)"}}><div style={{fontWeight:700,color:G2,fontSize:13,marginBottom:8}}>Custos por Mês</div><CustosChart custos={custos}/></div>
              <div style={{background:"#fff",borderRadius:10,border:"1px solid "+BRD,padding:16,boxShadow:"0 1px 4px rgba(0,0,0,.05)"}}><div style={{fontWeight:700,color:G2,fontSize:13,marginBottom:8}}>Por Categoria</div><CustosCatChart custos={custos}/></div>
            </div>
            <div style={{background:"#fff",borderRadius:10,border:"1px solid "+BRD,overflow:"hidden",boxShadow:"0 1px 4px rgba(0,0,0,.05)"}}>
              <div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",minWidth:480}}>
                <thead><tr><th style={TH}>Data</th><th style={TH}>Categoria</th><th style={TH}>Descrição</th><th style={TH}>Animal</th><th style={TH}>Valor</th><th style={TH}>Ações</th></tr></thead>
                <tbody>
                  {custos.length===0?<tr><td colSpan={6} style={{...TD,textAlign:"center",padding:26,color:"#5a4f38"}}>Nenhum custo registrado.</td></tr>
                  :custos.sort((a,b)=>new Date(b.data)-new Date(a.data)).map(c=><tr key={c.id}>
                    <td style={TD}>{fmtDate(c.data)}</td>
                    <td style={TD}>{badge("verde",c.categoria)}</td>
                    <td style={TD}>{c.descricao}</td>
                    <td style={TD}>{c.animalId?aniNome(c.animalId):<span style={{color:"#9ca3af"}}>Geral</span>}</td>
                    <td style={TD}><strong style={{color:G}}>{fmtBRL(c.valor)}</strong></td>
                    <td style={TD}><div style={{display:"flex",gap:4}}>
                      <button style={{...btnS("g"),padding:"3px 6px"}} onClick={()=>openCE(c)}><Edit2 size={11}/></button>
                      <button style={{...btnS("d"),padding:"3px 6px"}} onClick={()=>delC(c.id)}><Trash2 size={11}/></button>
                    </div></td>
                  </tr>)}
                </tbody>
              </table></div>
            </div>
          </div>}

          {/* ═══ ALERTAS ═══ */}
          {tab==="alertas"&&<div>
            {alerts.length===0?<div style={{background:"#fff",borderRadius:10,border:"1px solid "+BRD,textAlign:"center",padding:44}}><Check size={40} color="#22c55e" style={{marginBottom:10}}/><h3 style={{color:"#166534",margin:"0 0 6px"}}>Tudo em dia! 🎉</h3><p style={{color:"#5a4f38",fontSize:13}}>Nenhum alerta pendente.</p></div>
            :<div>
              {urgente.length>0&&<div style={{marginBottom:16}}><div style={{fontWeight:700,color:"#dc2626",marginBottom:8,fontSize:14,display:"flex",alignItems:"center",gap:5}}><AlertTriangle size={15}/> Urgentes ({urgente.length})</div>
                {urgente.map(a=><div key={a.id} style={{background:"#fff",border:"1px solid #fca5a5",borderLeft:"4px solid #dc2626",borderRadius:8,padding:"10px 13px",marginBottom:6,display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,boxShadow:"0 1px 3px rgba(0,0,0,.05)"}}>
                  <div><span style={{fontWeight:700,color:G2}}>{a.nome}</span><span style={{color:"#991b1b",marginLeft:7,fontSize:12}}>{a.msg}</span></div>
                  <button style={{...btnS("g"),fontSize:11,padding:"3px 8px",flexShrink:0}} onClick={()=>{setFAni(a.animalId);setTab(a.msg.includes("Peso")?"pesagens":"vacinas");}}>Ver →</button>
                </div>)}
              </div>}
              {atencao.length>0&&<div><div style={{fontWeight:700,color:"#d97706",marginBottom:8,fontSize:14,display:"flex",alignItems:"center",gap:5}}><Bell size={15}/> Atenção ({atencao.length})</div>
                {atencao.map(a=><div key={a.id} style={{background:"#fff",border:"1px solid #fcd34d",borderLeft:"4px solid #d97706",borderRadius:8,padding:"10px 13px",marginBottom:6,display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,boxShadow:"0 1px 3px rgba(0,0,0,.05)"}}>
                  <div><span style={{fontWeight:700,color:G2}}>{a.nome}</span><span style={{color:"#92400e",marginLeft:7,fontSize:12}}>{a.msg}</span></div>
                  <button style={{...btnS("g"),fontSize:11,padding:"3px 8px",flexShrink:0}} onClick={()=>{setFAni(a.animalId);setTab(a.msg.includes("Peso")?"pesagens":"vacinas");}}>Ver →</button>
                </div>)}
              </div>}
            </div>}
          </div>}

          {/* ═══ USUÁRIOS (Admin) ═══ */}
          {tab==="usuarios"&&isAdmin&&<div>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:14}}>
              <div style={{fontSize:13,color:"#5a4f38"}}>Gerencie os membros da família com acesso ao sistema.</div>
              <button style={btnS("p")} onClick={()=>{setUF({name:"",email:"",password:"",role:"viewer"});setUM(true);}}><UserPlus size={13}/> Adicionar Usuário</button>
            </div>
            <div style={{background:"#fff",borderRadius:10,border:"1px solid "+BRD,overflow:"hidden",boxShadow:"0 1px 4px rgba(0,0,0,.05)"}}>
              <div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",minWidth:400}}>
                <thead><tr><th style={TH}>Nome</th><th style={TH}>E-mail</th><th style={TH}>Perfil</th><th style={TH}>Cadastro</th></tr></thead>
                <tbody>
                  {allUsers.length===0?<tr><td colSpan={4} style={{...TD,textAlign:"center",padding:26,color:"#5a4f38"}}>Nenhum usuário encontrado.</td></tr>
                  :allUsers.map(u2=><tr key={u2.uid}>
                    <td style={TD}><strong>{u2.name}</strong>{u2.uid===user.uid&&<span style={{marginLeft:6,fontSize:10,background:"#dbeafe",color:"#1e40af",borderRadius:10,padding:"1px 7px"}}>Você</span>}</td>
                    <td style={TD}>{u2.email}</td>
                    <td style={TD}>{badge(u2.role==="admin"?"verde":"cin",u2.role==="admin"?"Administrador":"Visualizador")}</td>
                    <td style={TD}>{u2.createdAt?new Date(u2.createdAt).toLocaleDateString("pt-BR"):"–"}</td>
                  </tr>)}
                </tbody>
              </table></div>
            </div>
            <div style={{marginTop:14,padding:"12px 16px",background:"#f0f9f0",border:"1px solid #bbf7d0",borderRadius:8,fontSize:12,color:"#166534"}}>
              💡 Para <strong>alterar senhas ou excluir usuários</strong>, acesse o Console Firebase → Authentication. Para mudar o <strong>perfil de Admin/Visualizador</strong>, edite o campo "role" no Firestore → users → (uid do usuário).
            </div>
          </div>}

        </main>
      </div>

      {/* ═══ MODALS ═══ */}
      {aM&&<Modal title={aE?"Editar Animal":"Novo Animal"} onClose={()=>setAM(false)}>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
          <FF label="Brinco *"><input style={INP} value={aF.brinco||""} onChange={e=>setAF({...aF,brinco:e.target.value})} placeholder="Ex: 001"/></FF>
          <FF label="Nome"><input style={INP} value={aF.nome||""} onChange={e=>setAF({...aF,nome:e.target.value})}/></FF>
          <FF label="Sexo"><select style={INP} value={aF.sexo||"M"} onChange={e=>setAF({...aF,sexo:e.target.value})}><option value="M">Macho</option><option value="F">Fêmea</option></select></FF>
          <FF label="Raça"><select style={INP} value={aF.raca||"Nelore"} onChange={e=>setAF({...aF,raca:e.target.value})}>{RACAS.map(r=><option key={r}>{r}</option>)}</select></FF>
          <FF label="Nascimento"><input type="date" style={INP} value={aF.dataNascimento||""} onChange={e=>setAF({...aF,dataNascimento:e.target.value})}/></FF>
          <FF label="Status"><select style={INP} value={aF.status||"Ativo"} onChange={e=>setAF({...aF,status:e.target.value})}>{["Ativo","Vendido","Morto","Reprodução"].map(s=><option key={s}>{s}</option>)}</select></FF>
          <FF label="Lote"><input style={INP} value={aF.lote||""} onChange={e=>setAF({...aF,lote:e.target.value})}/></FF>
          <FF label="Pasto"><input style={INP} value={aF.pasto||""} onChange={e=>setAF({...aF,pasto:e.target.value})}/></FF>
        </div>
        <FF label={"Meta venda personalizada ("+( u==="arroba"?"@":"kg")+") — deixe vazio p/ usar o padrão"}><input type="number" style={INP} value={aF._meta||""} onChange={e=>setAF({...aF,_meta:e.target.value})}/></FF>
        <FF label="Obs"><textarea style={{...INP,minHeight:48,resize:"vertical"}} value={aF.observacoes||""} onChange={e=>setAF({...aF,observacoes:e.target.value})}/></FF>
        <div style={{display:"flex",gap:9,justifyContent:"flex-end"}}><button style={btnS("g")} onClick={()=>setAM(false)}>Cancelar</button><button style={btnS("p")} onClick={saveA}><Check size={13}/> Salvar</button></div>
      </Modal>}

      {vM&&<Modal title={vE?"Editar Vacina":"Registrar Vacina"} onClose={()=>setVM(false)}>
        <FF label="Animal *"><select style={INP} value={vF.animalId||""} onChange={e=>setVF({...vF,animalId:e.target.value})}><option value="">Selecione...</option>{animais.map(a=><option key={a.id} value={a.id}>{a.brinco}{a.nome?" – "+a.nome:""}</option>)}</select></FF>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
          <FF label="Vacina *"><select style={INP} value={vF.tipo||"aftosa"} onChange={e=>setVF({...vF,tipo:e.target.value})}>{VACINAS.map(v=><option key={v.id} value={v.id}>{v.nome}</option>)}</select></FF>
          <FF label="Data *"><input type="date" style={INP} value={vF.data||""} onChange={e=>setVF({...vF,data:e.target.value})}/></FF>
          <FF label="Dose"><select style={INP} value={vF.dose||"1ª dose"} onChange={e=>setVF({...vF,dose:e.target.value})}>{["1ª dose","2ª dose","Reforço","Dose única","Revacinação"].map(d=><option key={d}>{d}</option>)}</select></FF>
          <FF label="Veterinário"><input style={INP} value={vF.veterinario||""} onChange={e=>setVF({...vF,veterinario:e.target.value})}/></FF>
          <FF label="Lote Vacina"><input style={INP} value={vF.lote||""} onChange={e=>setVF({...vF,lote:e.target.value})}/></FF>
          <FF label="Próxima aplicação"><input type="date" style={INP} value={vF.proxima||""} onChange={e=>setVF({...vF,proxima:e.target.value})}/></FF>
        </div>
        <FF label="Obs"><textarea style={{...INP,minHeight:48,resize:"vertical"}} value={vF.observacoes||""} onChange={e=>setVF({...vF,observacoes:e.target.value})}/></FF>
        <div style={{display:"flex",gap:9,justifyContent:"flex-end"}}><button style={btnS("g")} onClick={()=>setVM(false)}>Cancelar</button><button style={btnS("p")} onClick={saveV}><Check size={13}/> Salvar</button></div>
      </Modal>}

      {pM&&<Modal title={pE?"Editar Pesagem":"Registrar Pesagem"} onClose={()=>setPM(false)}>
        <FF label="Animal *"><select style={INP} value={pF.animalId||""} onChange={e=>setPF({...pF,animalId:e.target.value})}><option value="">Selecione...</option>{animais.map(a=><option key={a.id} value={a.id}>{a.brinco}{a.nome?" – "+a.nome:""}</option>)}</select></FF>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
          <FF label="Data *"><input type="date" style={INP} value={pF.data||""} onChange={e=>setPF({...pF,data:e.target.value})}/></FF>
          <FF label={u==="arroba"?"Peso (arrobas) *":"Peso (kg) *"}><input type="number" step={u==="arroba"?"0.1":"1"} min="0" style={INP} value={pF._peso||""} onChange={e=>setPF({...pF,_peso:e.target.value})} placeholder={u==="arroba"?"Ex: 16.5":"Ex: 480"}/></FF>
        </div>
        {pF.animalId&&pF._peso&&(()=>{const ani=animais.find(a=>a.id===pF.animalId);if(!ani)return null;const kg=parseInp(pF._peso,u,rend);if(!kg)return null;const m=idadeMeses(ani.dataNascimento),ref=PESO_REF.find(r=>m>=r.min&&m<r.max);const st=ref?(kg<ref.minP?"baixo":kg>ref.maxP?"alto":"ideal"):null;const meta=ani.pesoMeta||(ani.sexo==="M"?cfg.metaMachoKg:cfg.metaFemeaKg);const pct2=Math.min(Math.round((kg/meta)*100),100);return <div style={{display:"flex",flexDirection:"column",gap:7,marginBottom:10}}>{st&&<div style={{background:st==="ideal"?"#f0fdf4":st==="baixo"?"#fee2e2":"#fffbeb",borderRadius:7,padding:"8px 11px",fontSize:12,color:st==="ideal"?"#166534":st==="baixo"?"#991b1b":"#854d0e"}}>{st==="ideal"?"✅ Peso ideal para a idade!":"⚠️ Peso "+st+" do esperado"+(ref?" – ref "+m+"m: "+ref.minP+"-"+ref.maxP+" kg":"")}</div>}<div style={{background:"#f0f9f0",borderRadius:7,padding:"8px 11px",fontSize:12,color:G2}}><div style={{marginBottom:4}}>{pct2}% do peso de venda</div><ProgressBar pct={pct2}/></div></div>;})()}
        <FF label="Obs"><textarea style={{...INP,minHeight:48,resize:"vertical"}} value={pF.observacoes||""} onChange={e=>setPF({...pF,observacoes:e.target.value})}/></FF>
        <div style={{display:"flex",gap:9,justifyContent:"flex-end"}}><button style={btnS("g")} onClick={()=>setPM(false)}>Cancelar</button><button style={btnS("p")} onClick={saveP}><Check size={13}/> Salvar</button></div>
      </Modal>}

      {cM&&<Modal title={cE?"Editar Lançamento":"Novo Lançamento"} onClose={()=>setCM(false)}>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
          <FF label="Data *"><input type="date" style={INP} value={cF.data||""} onChange={e=>setCF({...cF,data:e.target.value})}/></FF>
          <FF label="Categoria"><select style={INP} value={cF.categoria||"Vacinas"} onChange={e=>setCF({...cF,categoria:e.target.value})}>{CAT_CUSTO.map(c=><option key={c}>{c}</option>)}</select></FF>
        </div>
        <FF label="Descrição *"><input style={INP} value={cF.descricao||""} onChange={e=>setCF({...cF,descricao:e.target.value})}/></FF>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
          <FF label="Valor (R$) *"><input type="number" step="0.01" style={INP} value={cF.valor||""} onChange={e=>setCF({...cF,valor:e.target.value})}/></FF>
          <FF label="Animal (opcional)"><select style={INP} value={cF.animalId||""} onChange={e=>setCF({...cF,animalId:e.target.value})}><option value="">Custo geral</option>{animais.map(a=><option key={a.id} value={a.id}>{a.brinco}{a.nome?" – "+a.nome:""}</option>)}</select></FF>
        </div>
        <div style={{display:"flex",gap:9,justifyContent:"flex-end"}}><button style={btnS("g")} onClick={()=>setCM(false)}>Cancelar</button><button style={btnS("p")} onClick={saveC}><Check size={13}/> Salvar</button></div>
      </Modal>}

      {uM&&<Modal title="Adicionar Usuário" onClose={()=>setUM(false)}>
        <div style={{background:"#f0f9f0",borderRadius:8,padding:"10px 12px",marginBottom:12,fontSize:12,color:"#166534"}}>O novo usuário poderá fazer login com e-mail e senha. O <strong>primeiro cadastro</strong> é automaticamente administrador.</div>
        <FF label="Nome completo *"><input style={INP} value={uF.name||""} onChange={e=>setUF({...uF,name:e.target.value})}/></FF>
        <FF label="E-mail *"><input type="email" style={INP} value={uF.email||""} onChange={e=>setUF({...uF,email:e.target.value})}/></FF>
        <FF label="Senha temporária *"><input type="password" style={INP} value={uF.password||""} onChange={e=>setUF({...uF,password:e.target.value})} placeholder="Mínimo 6 caracteres"/></FF>
        <FF label="Perfil">
          <select style={INP} value={uF.role||"viewer"} onChange={e=>setUF({...uF,role:e.target.value})}>
            <option value="viewer">Visualizador (pode ver e editar)</option>
            <option value="admin">Administrador (acesso total)</option>
          </select>
        </FF>
        <div style={{display:"flex",gap:9,justifyContent:"flex-end"}}><button style={btnS("g")} onClick={()=>setUM(false)}>Cancelar</button>
          <button style={btnS("p")} onClick={async()=>{
            if(!uF.name||!uF.email||!uF.password)return alert("Preencha todos os campos");
            if(uF.password.length<6)return alert("Senha: mínimo 6 caracteres");
            try{
              const cred=await createUserWithEmailAndPassword(auth,uF.email,uF.password);
              await setDoc(doc(db,"users",cred.user.uid),{uid:cred.user.uid,name:uF.name.trim(),email:uF.email,role:uF.role||"viewer",active:true,createdAt:new Date().toISOString()});
              setAllUsers(prev=>[...prev,{uid:cred.user.uid,name:uF.name.trim(),email:uF.email,role:uF.role||"viewer",active:true,createdAt:new Date().toISOString()}]);
              setUM(false);
              alert("Usuário criado com sucesso! Compartilhe o e-mail e senha com ele.");
            }catch(e){alert("Erro: "+(e.code==="auth/email-already-in-use"?"E-mail já cadastrado.":"Verifique os dados e tente novamente."));}
          }}><Check size={13}/> Criar Usuário</button>
        </div>
      </Modal>}

      {pdfM&&<Modal title="📄 Exportar Relatório PDF" onClose={()=>setPdfM(false)}>
        <p style={{fontSize:13,color:"#5a4f38",marginBottom:14}}>Escolha o tipo de relatório. Use <strong>Ctrl+P → Salvar como PDF</strong> na janela que abrir.</p>
        <div style={{display:"flex",flexDirection:"column",gap:10,marginBottom:12}}>
          <div style={{background:"#f7f3eb",border:"1px solid "+BRD,borderRadius:9,padding:14}}>
            <div style={{fontWeight:700,color:G2,fontSize:14,marginBottom:4}}>📋 Relatório Geral</div>
            <div style={{fontSize:12,color:"#5a4f38",marginBottom:10}}>Todos os animais, ranking de venda, alertas e custos.</div>
            <button style={btnS("p")} onClick={()=>{openPrint(genFull(),"GadoGest – Relatório Geral");setPdfM(false);}}><FileDown size={13}/> Gerar Relatório Geral</button>
          </div>
          <div style={{background:"#f7f3eb",border:"1px solid "+BRD,borderRadius:9,padding:14}}>
            <div style={{fontWeight:700,color:G2,fontSize:14,marginBottom:4}}>🐄 Ficha Individual</div>
            <div style={{fontSize:12,color:"#5a4f38",marginBottom:10}}>Relatório detalhado: peso, vacinas e custos do animal.</div>
            <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
              <select style={{...INP,width:"auto",flex:1,minWidth:180}} id="pdf-sel" defaultValue=""><option value="">Selecione o animal...</option>{animais.map(a=><option key={a.id} value={a.id}>{a.brinco}{a.nome?" – "+a.nome:""}</option>)}</select>
              <button style={btnS("p")} onClick={()=>{const sel=document.getElementById("pdf-sel");const ani=animais.find(a=>a.id===sel.value);if(!ani)return alert("Selecione um animal.");openPrint(genAnimal(ani),"GadoGest – "+ani.brinco);setPdfM(false);}}><FileDown size={13}/> Gerar Ficha</button>
            </div>
          </div>
        </div>
        <div style={{background:"#fef9c3",borderRadius:7,padding:"9px 12px",fontSize:11,color:"#854d0e"}}>💡 Papel A4, margens mínimas e ativar "Gráficos de fundo".</div>
      </Modal>}

      {histAni&&<Modal title={"📈 Histórico – "+histAni.brinco+(histAni.nome?" ("+histAni.nome+")":"")} onClose={()=>setHistAni(null)} wide>
        {histData.length<2?<p style={{color:"#5a4f38",fontSize:13}}>Necessárias ao menos 2 pesagens.</p>
        :<ResponsiveContainer width="100%" height={260}><LineChart data={histData}><CartesianGrid strokeDasharray="3 3" stroke="#e5dcc8"/><XAxis dataKey="data" style={{fontSize:9}}/><YAxis style={{fontSize:9}} domain={["auto","auto"]} unit={u==="arroba"?" @":" kg"}/><Tooltip formatter={v=>v+(u==="arroba"?" @":" kg")}/><Line type="monotone" dataKey="v" name="Peso" stroke={G} strokeWidth={2} dot={{fill:G,r:3}}/>{histMeta&&<Line type="monotone" dataKey={()=>histMeta} name="Meta" stroke="#dc2626" strokeDasharray="5 5" dot={false}/>}</LineChart></ResponsiveContainer>}
        <div style={{display:"flex",justifyContent:"flex-end",marginTop:12}}><button style={btnS("p")} onClick={()=>{setHistAni(null);openPA(histAni.id);}}>+ Nova Pesagem</button></div>
      </Modal>}

      {confirm&&<Confirm msg={confirm.msg} ok={confirm.ok} no={()=>setConfirm(null)}/>}
    </div>
  );
}
