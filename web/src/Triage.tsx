import {freshAt} from "./evidence";
import {Investigate} from "./Investigation";
import { useState } from "react";
import type { DeviceDTO } from "./api";
import type { Snapshot } from "./SOCPage";
import {local} from "./SOCInsights";
import {signals,matches} from "./triage";

const setup:Record<string,string> = {
 "Suricata":"suricata", "Wazuh indexer":"wazuh", "Wazuh manager":"wazuh-manager", "Proxmox host":"proxmox-host"
};
function explanation(name:string,at:number|undefined,error:string|undefined){
 if(!at) return name==="Proxmox host"
   ? "No host measurement received. Inventory can work without the optional host sender."
   : "No measurement received. Set up "+name+" or check its "+(name==="Wazuh manager"?"API connection.":"sender.");
 if(!freshAt(at,Date.now()/1000)) return "The last measurement is stale. Check the timer and connection.";
 return error || "Reporting · last measurement "+local(at);
}

export function Triage({s,devices,compact,open,priorityOnly=false,eventsOnly=false}:{priorityOnly?:boolean;eventsOnly?:boolean;s:Snapshot;devices:DeviceDTO[];compact:boolean;open:(tab:string)=>void}){
 const [q,query]=useState<string>(eventsOnly?"":history.state?.signalQuery??""),[src,source]=useState<string>(eventsOnly?"":history.state?.signalSource??"");
 const remember=(values:Record<string,string>)=>!eventsOnly&&history.replaceState({...history.state,...values},"");
 const now=Date.now()/1000, sources=["Suricata","Wazuh finding","Wazuh alert"];
 const signals24=signals(s,now);
 const all=priorityOnly?signals24.filter(r=>r.priority<=2):eventsOnly?signals24.filter(r=>sources.includes(r.source)).sort((a,b)=>b.at-a.at):signals24;
 const rows=compact?all.slice(0,4):matches(all,q,src);
 const [selected, select] = useState<string>();
 const integrations=[
  ["Suricata",s.ids?.At,s.ids?.Error|| (s.ids?.Running===false?"Stopped":"")],
  ["Wazuh indexer",s.index?.At,s.index?.Error],
  ["Wazuh manager",s.wazuh?.at,s.wazuh?.error],
  ["Proxmox host",s.pve?.At,s.pve?.Error],
 ] as const;
 const detail=integrations.find(([name])=>name===selected);
 return <>
 {compact&&<div className="sw-strip">{integrations.map(([name,at,error])=>{
 const state=!at?"No sample":!freshAt(at,now)?"Stale":error?"Review":"Reporting";
 return <button key={name} title={explanation(name,at,error)} aria-expanded={selected===name} onClick={()=>select(selected===name?undefined:name)}><span className={state==="Reporting"?"sw-ok":"sw-wait"}/> {name} <small>{state}</small></button>})}</div>}
 {compact&&detail&&<section className="card" aria-live="polite">
   <div className="soc-label"><strong>{detail[0]}</strong><button onClick={()=>select(undefined)}>Close</button></div>
   <p>{explanation(detail[0],detail[1],detail[2])}</p>
   {(!freshAt(detail[1],now)||detail[2])&&<a href={"#/sources/"+setup[detail[0]]}>Check {detail[0]} in Integrations →</a>}
 </section>}
 <section className="card sw-queue">
 {!compact&&<p className="muted small">Limited sample · {all.filter(r=>r.source==="Suricata").length} Suricata alerts and {all.filter(r=>r.source==="Wazuh finding").length} Wazuh findings before filtering. Older events may be missing. Numeric Wazuh levels use local priorities of P1 (12–15), P2 (7–11) and P3 (0–6).</p>}
 <div className="soc-label"><div><small className="sw-kicker">TRIAGE / SAMPLED · LAST 24 HOURS</small><h2>{compact?"Priority signals":eventsOnly?"Alerts & findings":"Investigation queue"}</h2></div>
 {compact?<button onClick={()=>open("Investigate")}>View all ({all.length}) →</button>:<div className="sw-tools"><input type="search" aria-label="Search signals" value={q} placeholder="IP, host, rule or change" onChange={e=>{query(e.target.value);remember({signalQuery:e.target.value})}}/><select aria-label="Source" value={src} onChange={e=>{source(e.target.value);remember({signalSource:e.target.value})}}><option value="">All sources</option>{(eventsOnly?sources:[...sources,"Wazuh agent","Configuration","Activity"]).map(v=><option key={v}>{v}</option>)}</select></div>}</div>
 {!rows.length&&<p>No matching signals in the available samples. Check <a href="#/sources/tools">sensor setup in Integrations</a>.</p>}
 {rows.map((r,i)=>{
 const linked=devices.filter(d=>r.entities.some(x=>x&&(d.mgmt_ip===x||d.name.toLowerCase()===x.toLowerCase())));
 return <article className="sw-row" key={i}>
 <strong className={"sw-p sw-p"+r.priority}>P{r.priority}</strong>
 <div><b>{r.title}</b><div className="sw-detail">{r.detail}</div>
 {linked.map(d=><span className="sw-links" key={d.id}><a href={"#/device/"+d.id}>{d.name}</a> <a href={"#/map?device="+d.id}>Map ↗</a></span>)}
 {r.source==="Configuration"&&<a href="#/configs">Compare configurations</a>}</div>
 <div className="sw-origin">{r.source}<br/><small>{local(r.at)}</small>{r.incident&&<div><Investigate e={r.incident} devices={devices} s={s}/></div>}</div>
 </article>})}
 {!compact&&<p className="muted small">Sampled signals, sorted by local priority and time. Asset links use current IP or name matches. Check the original source before taking action.</p>}
 </section></>
}

export function Integrations({s}:{s:Snapshot}){
 const items:[string,number|undefined,string|undefined,string][]=[
 ["Wazuh manager",s.wazuh?.at,s.wazuh?.error,"Agent status · socward-lab setup"],
 ["Wazuh indexer",s.index?.At,s.index?.Error,s.index?.Events?"Recent finding summaries and totals":"Totals only or awaiting the new sensor"],
 ["Suricata",s.ids?.At,s.ids?.Error|| (s.ids?.Running===false?"Service stopped":""),"EVE alert metadata and capture counters"],
 ["Proxmox host",s.pve?.At,s.pve?.Error,"Optional thin pool and snapshot sensor"],
 ...(s.network??[]).map((n):[string,number,string|undefined,string]=>[n.Name,n.At,n.Warning,n.Host+" · "+(n.Ports?.length??0)+" ports"])];
 return <><section className="card"><div className="soc-label"><b>Data sources</b><a href="#/sources">Manage connections →</a></div>
 <p>Connect routers, switches and hypervisors in Integrations. Sensors with missing or delayed readings include a troubleshooting link.</p>
 <a href="#/sources/tools">Tools and data collection →</a></section>
 <div className="soc-grid">{items.map(([name,at,error,desc],i)=><section className="card" key={i}><strong>{name}</strong><p>{desc}</p>
 <small>{!at?"Awaiting sample":(Date.now()/1000-at>=(i<4?180:900)?"Stale":"Last sample")+" · "+local(at)}</small>{error&&<p className="op-warn">{error}</p>}
 {i<4&&(!freshAt(at,Date.now()/1000)||error)&&<>{(!at||!freshAt(at,Date.now()/1000))&&<p className="small">{explanation(name,at,error)}</p>}<p><a href={"#/sources/"+setup[name]}>Integrations · {name} setup →</a></p></>}</section>)}</div></>
}
