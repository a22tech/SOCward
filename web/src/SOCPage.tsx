import {Detections} from "./Detections";
import {PiSecurity} from "./PiSecurity";
import {DNSHistory} from "./DNSHistory";
import {capacityStats,freshAt} from "./evidence";
import {sectionReturn} from "./route";
import {pages} from "./pages";
import {Icon} from "./Icons";
import {SecurityTools} from "./Investigation";
import {networkTabs,securityTabs,sectionLink} from "./sections";
const tabs=["Overview","Devices","Dependencies","Documentation","Infrastructure","Integrations"];
import {DNSControl} from "./DNSControl";
import { useState, useCallback, useEffect, useRef } from "react";
import { api, type HealthDTO } from "./api";
import { PageBar, PageHeader } from "./Shell";
import { useStream } from "./useStream";
import "./soc.css";
import { Overview, OperationalScore, Activity, History, local, type Insights } from "./SOCInsights";

export type Guest = { MaxCPU?:number|null; MaxDisk?:number|null; Name:string; VMID:number; Cluster:string; Node:string; Type:string; Status:string; CPU:number|null; Mem:number|null; MaxMem:number|null; At:string };
type Agent = { id:string; name:string; status:string; lastKeepAlive?:string };
import { Operations, type Extra } from "./Operations";
export type Host = {Cluster:string; Node:string; Status:string; At:string; MaxMem?:number|null; Mem?:number|null; CPU?:number|null; MaxCPU?:number|null};
export type Snapshot = Insights & Extra & {hosts?:Host[];dbBytes?:number;historyError?:boolean;eventsError?:boolean;dnsAuditError?:boolean;dropped?:number;dnsEnabled?:boolean;dnsLocal?:boolean;dnsAudit?:{At:string;Operation:string;Domain:string;User:string;Result:string}[]; version:string; enabled:boolean; guests:Guest[]; wazuh?:{at:number;error?:string;agents:Agent[]}; update?:{at:number;message:string;busy:boolean} };
const age = (at:string) => Math.max(0, Math.floor((Date.now()-Date.parse(at))/60000));
function Meter({value, label, warn=80, high=90}:{value?:number;label:string;warn?:number;high?:number}){
 const c=value==null?"#8192a8":value>=high?"#ef7180":value>=warn?"#efbd59":"#38bfaf";
 return <div><div className="soc-label">{label}<strong style={{color:c}}>{value==null?"Unknown":value.toFixed(1)+"%"}</strong></div>
 <div className="soc-track"><div style={{background:c,width:Math.max(0,Math.min(100,value??0))+"%"}}/></div></div>;
}
const related:Record<string,string[]>={
 Devices:["assets","racks","health","services"],
 Dependencies:["services","power","backups","recovery"],
 Documentation:["notes","configs","recovery","assets"],Infrastructure:["health","backups","power","services","updates"],
 Integrations:["sources","start"]
};
function readTab(security:boolean,network:boolean){
 const params=new URLSearchParams(location.hash.split("?")[1]);
 const value=params.get("tab")||"";
 if(security)return securityTabs.some(([key])=>key===value)&&value!=="exposure"?value:"Security";
 if(network)return networkTabs.some(([key])=>key===value)&&!["ipam","domains","floors"].includes(value)?value:"Network";
 return tabs.includes(value)?value:params.has("device")?"Devices":"Overview";
}
export function SOCPage({user="",onLoggedOut,security=false,network=false}:{user?:string;onLoggedOut:()=>void;security?:boolean;network?:boolean}){
 const [snap,setSnap]=useState<Snapshot>();
 const [health,setHealth]=useState<HealthDTO[]>([]);
 const [err,setErr]=useState("");
 const tab=readTab(security,network);
 const dnsHistory=tab==="DNS controls"&&new URLSearchParams(location.hash.split("?")[1]).get("view")==="history";
 const switchTab=(v:string)=>{location.hash=sectionLink(v)};
 const [healthMissing,setHealthMissing]=useState(false);
 const current=useRef<AbortController|null>(null);
 const needsHealth=["Overview","Security","Infrastructure"].includes(tab);
 const main=useRef<HTMLElement>(null);
 useEffect(()=>{main.current?.closest(".content")?.scrollTo(0,0)},[tab,dnsHistory]);
 const omitSeries=["Detections","Activity","DNS controls","Investigate","Alerts & findings","Incident notebook","Policy matrix","Dependencies","Topology","Documentation"].includes(tab);
 const load=useCallback(async()=>{
 current.current?.abort();
 const request=new AbortController();
 current.current=request;
 try{
 const res=await fetch(omitSeries?"/api/soc?series=0":"/api/soc",{cache:"no-store",signal:request.signal});
 if(res.status===401){onLoggedOut();return}
 if(!res.ok)throw Error("SOC requires a password session.");
 const data:Snapshot=await res.json();
 const h=needsHealth?await api.health().catch(()=>null):null;
 if(request.signal.aborted)return;
 setHealthMissing(needsHealth&&!h);setHealth(h?.items??[]);setSnap(data);setErr("");
 }catch(e){if(!request.signal.aborted)setErr(String(e))}
 },[onLoggedOut,omitSeries,needsHealth]);
 useEffect(()=>{void load();const timer=setInterval(load,30000);return ()=>{clearInterval(timer);current.current?.abort()}},[load,dnsHistory]);
 useEffect(()=>{
  const refresh=()=>void load();
  window.addEventListener("socward:dns-change",refresh);
  return ()=>window.removeEventListener("socward:dns-change",refresh);
 },[load]);
 const stream=useStream({onCycle:load,onEvents:()=>undefined,onError:()=>undefined});
 const w=snap?.wazuh;
 const status=!w?"Manager not configured":!freshAt(w.at,Date.now()/1000)?"Stale data":w.error;
 const agents=status?[]:w?.agents??[];
 const offline=agents.filter(a=>a.status==="disconnected");
 const guests=snap?.guests??[];
 const disks=health.filter(h=>h.kind==="filesystem" && h.detail?.vmid!=null);
 const measured=disks.filter(h=>h.used_pct!=null && age(h.read_at)<35).length;
 const warnings=disks.filter(h=>age(h.read_at)<35 && (h.status==="warning"||h.status==="degraded"||(h.used_pct??0)>=80));
 return <div className="page"><PageBar stream={stream} current={security?"security":network?"network":"soc"}/><main ref={main} className="page-body soc" onClick={e=>{
  if(e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
  const link=e.target instanceof Element?e.target.closest("a"):null;
  if(link&&!link.closest(".section-tabs,.op-tabs")&&!link.target&&!link.hasAttribute("download")){
    const dest=link.getAttribute("href")||"";
    if(dest!==location.hash)sectionReturn.follow(dest,tab==="Overview"?"Command center":tab==="Agents"?"Agents & sensors":tab==="Changes"?"Config changes":tab);
  }
 }}>
 <PageHeader title={security?"Security":network?"Network":"Command center"} activeTab={tab}>
 {network?<><a href="#/map">Map ↗</a><a href="#/security?tab=Policy%20matrix">Zone policy</a><a href="#/security?tab=DNS%20controls">DNS controls</a></>:<a href="#/map">Network map</a>}
 <button onClick={load}>Refresh</button></PageHeader>
 {!security&&!network&&<nav className="op-tabs" aria-label="Operations">
 {tabs.map(v=><button key={v} aria-pressed={tab===v} onClick={()=>switchTab(v)}>{v}</button>)}
 <a href="#/network">Network ↗</a><a href="#/health">Health ↗</a><a href="#/security">Security ↗</a><a href="#/security?tab=Investigate">Investigate ↗</a>
 </nav>}
 {snap?.historyError&&<p role="alert">Monitoring history unavailable. Check storage and restore the history file before relying on trends.</p>}
 {snap?.eventsError&&<p role="alert">Inventory activity unavailable.</p>}
 {!!snap?.dropped&&<p role="status">Notification queue overflow · {snap.dropped} deliveries skipped in saved history. Check destinations.</p>}
 {healthMissing&&!err&&<p role="status">Disk readings unavailable. Retrying automatically.</p>}
 {err && <p role="alert" className="error">{err}</p>}
 {!network&&!security&&related[tab]&&<nav aria-label="Related pages" className="sw-related">{related[tab]?.map(k=>{
 const page=pages.find(x=>x.page===k);
 return page&&<a key={k} href={"#/"+k}><Icon name={page.icon} size={15}/>{page.label}</a>
 })}</nav>}
 {snap && !err && <>
 {tab==="Investigation lab"&&<SecurityTools/>}
 {tab==="Investigate"&&<div className="sw-tools"><a href="#/security?tab=Investigation%20lab">Indicator lookup &amp; investigation lab →</a></div>}
 {tab==="DNS controls"&&<section className="card">
 <div hidden={dnsHistory}><h2>DNS controls</h2>{!dnsHistory&&<PiSecurity key={location.hash} incidents={snap.ids?.Incidents??[]}/>}<DNSControl s={snap} initial="" /></div>
 <DNSHistory s={snap} focused={dnsHistory}/>
 </section>}
 {tab==="Detections"&&<Detections key={JSON.stringify([user,location.hash])} user={user} incidents={snap.ids?.Incidents??[]}/>}
 {tab==="Activity"&&<Activity s={snap}/>}
 {tab==="Incident notebook"&&<section className="card"><h2>Incident notebook</h2>
 <p>Incident records use your existing Notes history and exports. Keep “Incident” in the title to find them here.</p>
 <div className="lab27-tools"><a href="#/notes/new?title=Incident%20-%20">New incident</a><a href="#/notes?q=Incident">Browse incidents</a></div></section>}
 {!["Detections","Incident notebook","DNS controls","Activity","Investigation lab"].includes(tab)&&<Operations agentList={tab==="Agents"&&<>
  {status||(!agents.length?"No enrolled agents":null)}
   {[...agents].sort((a,b)=>Number(a.status==="active")-Number(b.status==="active")).map(a=><div key={a.id} className="soc-agent"><span>{a.id} · {a.name}</span><small>{a.lastKeepAlive?local(a.lastKeepAlive):'-'}</small><strong style={{color:a.status==="active"?"#38bfaf":"#efbd59"}}>{a.status}</strong></div>)}
   </>} s={snap} tab={tab} health={health} open={switchTab}
   overviewStats={<>
     <a href="#/soc?tab=Infrastructure"><small><Icon name="rack" size={14}/>Running guests</small>
       <strong className={guests.length&&guests.every(g=>g.Status==="running"&&age(g.At)<15)?"good":""}>{guests.filter(g=>g.Status==="running"&&age(g.At)<15).length} / {guests.length}</strong><span>Fresh samples</span></a>
     <a href="#/health/space"><small><Icon name="device" size={14}/>Disk warnings</small>
       <strong className={warnings.length?"op-warn":""}>{healthMissing?"Unknown":measured?warnings.length+" / "+measured:warnings.length?warnings.length+" flagged":"No sample"}</strong><span>Measured file systems</span></a>
     <a href="#/security?tab=Agents"><small><Icon name="lock" size={14}/>Disconnected agents</small>
       <strong className={offline.length?"op-warn":agents.length?"good":""}>{status?"—":offline.length+" / "+agents.length}</strong><span>{status?"Manager unavailable":"Enrolled in Wazuh"}</span></a>
   </>}
   score={<OperationalScore s={snap} guests={guests.map(g=>g.Status==="running"&&age(g.At)<15)} agents={agents.map(a=>a.status==="active")} disks={disks} manager={!status}/>}
   sensors={<Overview s={snap} disks={disks} agents={status?undefined:agents.filter(a=>a.status==="active").length}/>}
 />}

 {tab==="Infrastructure"&&<><h2>Guest resources</h2><Capacity s={snap}/>
 {!guests.length && <p>Waiting for a Proxmox inventory scan.</p>}
 <div className="soc-grid">{guests.map(g=>{
 const live=g.Status==="running"&&age(g.At)<15;
 const fs=disks.filter(h=>Number(h.detail?.vmid)===g.VMID && h.detail?.node===g.Node && !guests.some(x=>x.Cluster!==g.Cluster&&x.Node===g.Node&&x.VMID===g.VMID));
 const diskRow=(d:HealthDTO)=><Meter key={d.name} label={d.name+" · "+age(d.read_at)+" min ago"} value={age(d.read_at)<35?d.used_pct:undefined}/>;
 const other=fs.filter(d=>d.name!=="/"&&d.used_pct!=null);
 return <section className="card" key={g.Cluster+":"+g.VMID}>
 <div className="soc-label"><b>{g.Name||g.VMID}</b><span>{age(g.At)>=15?"Stale":g.Status}</span></div>
 <small>{g.Cluster} / {g.Node} · {g.Type} {g.VMID} · {age(g.At)} min ago</small>
 {live && <><Meter label="CPU" value={g.CPU==null?undefined:g.CPU*100}/>
 <Meter label={g.MaxMem?"RAM · "+(g.MaxMem/1073741824).toFixed(1)+" GiB total":"RAM"} value={g.MaxMem && g.Mem!=null?100*g.Mem/g.MaxMem:undefined}/>
 {fs.filter(d=>d.name==="/").map(diskRow)}
 {other.length>0&&<details><summary>Other file systems ({other.length})</summary>{other.map(diskRow)}</details>}
 <Advice s={snap} id={g.Cluster+"/"+g.VMID}/><History s={snap} id={g.Cluster+"/"+g.VMID} fs={fs}/>
 {(!fs.length||fs.some(d=>d.used_pct==null||age(d.read_at)>=35))&&<p><a href="#/health/space">Disk unknown · check guest agent and health</a></p>}</>}
 </section>})}</div>
 </>}
</>}
 </main></div>
}

function Advice({s,id}:{s:Snapshot;id:string}){
 const hints:string[]=[];
 for(const metric of ["cpu","ram"]){
 const peak=capacityStats(s.series?.[metric+"/"+id]??[],Date.now()/1000)?.p;
 if(peak==null)continue;
 if(peak>=90||peak<20)hints.push(metric.toUpperCase()+" p95 "+peak.toFixed(1)+"% · "+(peak>=90?"Review capacity and sustained load":"Review allocation before downsizing"))
 }
 return <>{hints.map(x=><p key={x}>{x}</p>)}</>
}

export function Capacity({s}:{s:Snapshot}){
 const limit=Date.now()/1000;
 const guests=s.guests.filter(g=>g.Status==="running"&&age(g.At)<15);
 const known=guests.filter(g=>g.Mem!=null&&g.MaxMem!=null);
 const gib=(n:number)=>(n/1073741824).toFixed(2)+" GiB";
 return <section className="card"><h3>Capacity review &middot; 24 hours</h3>
 <p>{known.length} of {guests.length} fresh running guests report RAM. {gib(known.reduce((n,g)=>n+(g.Mem??0),0))} used across {gib(known.reduce((n,g)=>n+(g.MaxMem??0),0))} assigned. Host overhead and free host RAM are excluded.</p>
 <div className="lab-scroll"><table><thead><tr><th>Guest</th><th>Assigned</th><th>CPU p95</th><th>RAM p95</th><th>RAM peak</th><th>Review</th></tr></thead><tbody>
 {guests.map(g=>{
 const stats=(metric:string)=>capacityStats(s.series?.[metric+"/"+g.Cluster+"/"+g.VMID]??[],limit);
 const cpu=stats("cpu"),ram=stats("ram");
 const pct=(n?:number)=>n===undefined?"Pending":n.toFixed(1)+"%";
 return <tr key={g.Cluster+":"+g.VMID}><td>{g.Name} ({g.VMID})</td><td>{g.MaxMem?gib(g.MaxMem):"Unknown"}</td><td>{pct(cpu?.p)}</td><td>{pct(ram?.p)}</td><td>{pct(ram?.max)}</td><td>{!ram?"Collecting samples":ram.p>=90?"Check guest swap and memory pressure":cpu&&cpu.p<5&&ram.max<50?"Review allocation and dependencies":"Monitor trend"}</td></tr>
 })}</tbody></table></div>
 <p className="muted small">Requires 100 samples spanning 20 hours with no gap over one hour. Review backups and workloads before changing any VM.</p>
 <p>Local SOCward database and SQLite side files: {s.dbBytes?(s.dbBytes/1048576).toFixed(1)+" MiB":"Unknown"}. This excludes backups and sensor logs.</p></section>
}
