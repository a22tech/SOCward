import {DashboardBoard,type Block,type HomeBlocks} from "./DashboardBoard";
import {groupedSignals} from "./dashboardModel";
import {Icon} from "./Icons";
import {Investigate} from "./Investigation";
import type {DeviceDTO} from "./api";
import {freshAt,usablePool,securityChecks} from "./evidence";
import {useEffect,useState} from "react";
import {api,type HealthDTO} from "./api";
import {Capacity,type Host,type Snapshot,type Guest} from "./SOCPage";
import {History,Plot,local} from "./SOCInsights";
import {signals} from "./triage";
import {budget,type Allocation} from "./budget";

const gib=1073741824;
const fmt=(x?:number|null,u=" GiB")=>x==null||!Number.isFinite(x)?"Unknown":x.toLocaleString("en-GB",{maximumFractionDigits:2})+u;
const fresh=(t:string)=>freshAt(Date.parse(t)/1000,Date.now()/1000,900);
const keyOf=(g:Guest)=>g.Cluster+"/"+g.VMID;

function allocation(g:Guest):Allocation{
 return {id:g.Type+" "+g.VMID,name:g.Name||String(g.VMID),on:g.Status!=="stopped",
 ram:g.MaxMem?g.MaxMem/gib:null,cores:g.MaxCPU??null,disk:g.MaxDisk?g.MaxDisk/gib:null,used:g.Mem==null?null:g.Mem/gib};
}
function Planner({host,guests,health}:{host:Host;guests:Guest[];health:HealthDTO[]}){
 const base=guests.map(allocation);
 const [draft,set]=useState<Allocation[]>(base);
 const [selected,select]=useState(0),[reserve,keep]=useState(2),[pool,pick]=useState("");
 const pools=health.filter(h=>usablePool(h,host,Date.now()/1000));
 const chosen=pools.find(h=>JSON.stringify([h.device_id,h.name])===pool);
 const available=chosen?Number(chosen.detail?.avail)/gib:null;
 const max=host.MaxMem?host.MaxMem/gib:null;
 const pre=budget(base,max,reserve,available),post=budget(draft.map((g,i)=>({...g,used:base[i]?.used??null})),max,reserve,available);
 const guest=draft[selected];
 const modify=(patch:Partial<Allocation>)=>set(old=>old.map((g,i)=>selected===i?{...g,...patch}:g));
 const field=(k:"ram"|"cores"|"disk",label:string)=>guest&&<label>{label}<input type="number" min={k==="ram"?0.001:1} step={k==="ram"?"any":1} value={guest[k]??""} onChange={e=>{
 const n=e.currentTarget.valueAsNumber;modify({[k]:Number.isFinite(n)&&n>0&&(k==="ram"||Number.isInteger(n))?n:null});
 }}/></label>;
 return <section className="card lab27-plan">
 <div className="lab27-tools"><h3>Capacity advisor</h3><span>Simulation only · no Proxmox writes</span>
 <button onClick={()=>{set(base);select(0);keep(2);pick("")}}>Reset plan</button>
 <button onClick={()=>{select(draft.length);set([...draft,{name:"New VM",id:"Plan "+(draft.length+1),on:true,ram:2,cores:2,disk:32,used:null,planned:true}])}}>+ Plan VM</button></div>
 <div className="lab27-host"><b>{host.Node}</b> · {fmt(max)} · {fmt(host.MaxCPU," threads")}
 <div className="lab27-meter">{draft.map((g,i)=>g.on&&g.ram&&max?<span key={g.id} style={{width:100*g.ram/max+"%",background:colors[i%colors.length]}} title={g.name+" · "+fmt(g.ram)}/>:null)}</div>
 {fmt(post.ram)} assigned · {fmt(post.spare)} after reserve</div>
 <div className="lab27-nodes">{draft.map((g,i)=><button key={g.id} aria-pressed={i===selected} onClick={()=>select(i)} style={{borderTopColor:colors[i%colors.length]}}>
 <small>{g.id} · {g.on?"On":"Off"}</small><strong>{g.name}</strong><small>{fmt(g.ram)} · {fmt(g.cores," vCPU")}</small>
 <small>Disk · {fmt(g.disk)}</small></button>)}</div>
 {guest&&<><h4>{guest.name} · {guest.id}</h4><div className="lab27-tools">
 <button onClick={()=>modify({on:!guest.on})}>{guest.on?"Simulate shutdown":"Simulate start"}</button>
 {field("ram","RAM (GiB)")}{field("cores","vCPU")}{guest.planned&&field("disk","New disk (GiB)")}
 <button onClick={()=>{if(guest.planned){set(draft.filter((_,i)=>i!==selected));select(0)}else modify(base[selected]!)}}>{guest.planned?"Remove planned VM":"Restore guest"}</button></div></>}
 <div className="lab27-tools"><label>Host reserve (GiB)<input type="number" min="0" step="any" value={Number.isFinite(reserve)?reserve:""} onChange={e=>keep(e.currentTarget.valueAsNumber)}/></label>
 <label>Target storage<select value={pool} onChange={e=>pick(e.target.value)}><option value="">{pools.length?"Select a pool for this node":"No verified active storage for this node"}</option>{pools.map(h=>{
 const k=JSON.stringify([h.device_id,h.name]);return <option key={k} value={k}>{h.device_name} · {h.name} · {fmt(Number(h.detail?.avail)/gib)} free</option>
 })}</select></label></div>
 <div className="lab27-stats">{([["RAM after reserve",pre.spare,post.spare," GiB"],["Assigned vCPU",pre.cores,post.cores,""],["Free storage",available,post.remaining," GiB"]] as const).map(([label,a,b,u])=><div key={label}>{label}<strong>{fmt(a,u)} → {fmt(b,u)}</strong></div>)}</div>
 {(post.spare!=null&&post.spare<0||post.remaining!=null&&post.remaining<0)&&<p role="alert">Plan exceeds the selected resource budget.</p>}
 {post.pressure.map(g=><p key={g.id} role="alert">{g.name} · planned RAM below measured use of {fmt(g.used)}.</p>)}
 <small>Estimates use configured allocations. Only stopped guests release RAM and vCPU. Planned disks count at full size even when off. Verify pool access. This local plan resets on allocation changes or when leaving the view.</small>
 </section>;
}
const colors=["#a99afa","#50cdb9","#70aeff","#efb375","#ff89ac"];
function HostSummary({s,health}:{s:Snapshot;health:HealthDTO[]}){
 const [id,select]=useState(""),[metric,pick]=useState<"CPU"|"RAM"|"Temperature">("CPU"),[hours,range]=useState(24);
 const key=(h:Host)=>h.Cluster+"/"+h.Node;
 const hosts=s.hosts??[];
 const host=hosts.find(h=>key(h)===id)??hosts[0];
 const current=host&&fresh(host.At)&&host.Status==="online"?host:undefined;
 const now=Date.now()/1000;
 const sensor=current&&hosts.filter(h=>h.Node===current.Node).length===1&&s.pve?.HostNode===current.Node&&freshAt(s.pve.At,now)?s.pve:undefined;
 const pools=current?health.filter(h=>usablePool(h,current,now)):[];
 const issues=health.filter(h=>h.status==="degraded"||h.status==="warning").map(h=>({
   name:h.device_name+" · "+h.name, detail:h.summary||h.status,
   url:h.kind==="backup"?"#/backups":h.kind==="filesystem"?"#/health/space":"#/device/"+encodeURIComponent(h.device_id)
 }));
 for(const g of s.guests??[]){
   if(!fresh(g.At)||g.Status!=="running"||!g.MaxMem||g.Mem==null||g.Mem/g.MaxMem<.85)continue;
   issues.push({name:g.Name||"VM "+g.VMID,detail:fmt(100*g.Mem/g.MaxMem,"% RAM in use"),url:"#/health/guests"});
 }
 const series=metric==="CPU"?"hostcpu":metric==="RAM"?"hostram":"hosttemp";
 return <div className="health-landing">
  {hosts.length>1&&<label className="host-picker">Proxmox host <select value={host&&key(host)} onChange={e=>select(e.target.value)}>
   {hosts.map(h=><option key={key(h)} value={key(h)}>{h.Cluster} · {h.Node}</option>)}
  </select></label>}
  <nav className="sw-summary sw-overview" aria-label="Host summary">
   <a href="#/health/guests"><small>CPU</small><strong>{fmt(current?.CPU==null?null:current.CPU*100,"%")}</strong><span>Load · {sensor?.HostLoad?.map(n=>fmt(n,"")).join(" / ")||"Unknown"}</span></a>
   <a href="#/health/capacity"><small>Memory</small><strong>{current?.Mem!=null&&current.MaxMem?fmt(current.Mem/gib,"")+" / "+fmt(current.MaxMem/gib):"Unknown"}</strong>
    <span>{current?.Mem!=null&&current.MaxMem&&current.MaxMem>=current.Mem?fmt((current.MaxMem-current.Mem)/gib)+" available":"Capacity advisor →"}</span></a>
   <a href="#/health/checks"><small>CPU temperature</small><strong>{fmt(sensor?.HostTemp," °C")}</strong><span>{sensor?local(sensor.At):"No matching fresh sensor"}</span></a>
   <a href="#/health/space"><small>{pools[0]?.name||"Host storage"}</small><strong>{pools[0]?fmt(Number(pools[0].detail?.avail)/gib)+" free":"Unknown"}</strong><span>{pools.length>1?pools.length+" pools · View all →":"Disk space →"}</span></a>
  </nav>
  <div className="landing-pair">
   <section className="card">
    <div className="lab27-tools"><h3>Host performance</h3>
     <select value={hours} aria-label="Performance history" onChange={e=>range(+e.target.value)}>
      <option value="1">1 hour</option><option value="24">24 hours</option><option value="168">7 days</option>
     </select>
    </div>
    {host?<><div className="seg" role="group" aria-label="Host metric">
      {(["CPU","RAM","Temperature"] as const).map(m=><button key={m} aria-pressed={m===metric} onClick={()=>pick(m)}>{m==="Temperature"?"Temp":m}</button>)}
    </div>
    <Plot key={key(host)+metric} points={s.series?.[series+"/"+key(host)]??[]} label={metric} temperature={metric==="Temperature"} hours={hours}/>
    <small>{host.Cluster} · {host.Node} · {fresh(host.At)?host.Status:"Stale"} · {local(host.At)}</small></>:<p>Waiting for Proxmox inventory. <a href="#/sources">Check integrations</a></p>}
   </section>
   <section className="card">
    <div className="lab27-tools"><h3>Needs attention</h3><a href="#/health/checks">All checks →</a></div>
    {issues.slice(0,4).map((v,i)=><a key={i} href={v.url} className="sw-event sw-change"><Icon name="alerts" size={16}/><span><b>{v.name}</b><small>{v.detail}</small></span>Details →</a>)}
    {issues.length>4&&<small>{issues.length-4} more · <a href="#/health/checks">Health checks</a> · <a href="#/health/guests">Guest usage</a></small>}
    {!issues.length&&<p>{health.length?"No warnings in reported checks.":"No health checks reported yet."}</p>}
    <div className="sw-brief-links"><a href="#/health/guests">{s.guests?.length??0} guests →</a><a href="#/health/capacity">Capacity advisor →</a></div>
   </section>
  </div>
 </div>;
}

function HostCard({host,s,health,dashboard}:{host:Host;s:Snapshot;health:HealthDTO[];dashboard:boolean}){
 const [hours,set]=useState(24);
 const guests=(s.guests??[]).filter(g=>g.Cluster===host.Cluster&&g.Node===host.Node).sort((a,b)=>a.VMID-b.VMID);
 const id=host.Cluster+"/"+host.Node;
 const sensor=s.pve as (Snapshot["pve"] & {HostNode?:string;HostTemp?:number;HostLoad?:number[]})|undefined;
 const sample=sensor&&sensor.HostNode===host.Node&&s.hosts?.filter(h=>h.Node===host.Node).length===1&&freshAt(sensor.At,Date.now()/1000)?sensor:undefined;
 if(!fresh(host.At)||host.Status!=="online")return <p>{id} · {host.Status} · last sample {local(host.At)} · planning unavailable</p>;
 if(!dashboard)return <section className="capacity-host"><h3>{host.Cluster} · {host.Node}</h3>
 {guests.every(g=>fresh(g.At))?<Planner key={JSON.stringify(guests.map(g=>[g.VMID,g.Status,g.MaxMem,g.MaxCPU,g.MaxDisk]))} host={host} guests={guests} health={health}/>:<p>Waiting for fresh guest inventory.</p>}
 </section>;
 return <><section className="card sw-host"><div className="lab27-tools"><h3><Icon name="rack" size={17}/>{host.Cluster} · {host.Node}</h3>{dashboard&&<a href="#/health">Health →</a>}<small>{local(host.At)}</small>
 <select aria-label="Performance history" value={hours} onChange={e=>set(+e.target.value)}><option value="1">1 hour</option><option value="24">24 hours</option><option value="168">7 days</option></select></div>
 <div className="lab27-stats"><div>CPU<strong>{fmt(host.CPU==null?null:host.CPU*100,"%")}</strong><Plot points={s.series?.["hostcpu/"+id]??[]} label="CPU" hours={hours}/></div>
 <div>RAM in use<strong>{host.Mem!=null&&host.MaxMem?<>{Math.round(host.Mem/host.MaxMem*100)}% <span>{fmt(host.Mem/gib,"")} / {fmt(host.MaxMem/gib)}</span></>:<>{fmt(host.Mem==null?null:host.Mem/gib)} / {fmt(host.MaxMem?host.MaxMem/gib:null)}</>}</strong><Plot points={s.series?.["hostram/"+id]??[]} label="RAM" hours={hours}/></div>
 <div>CPU package<strong>{fmt(sample?.HostTemp," °C")}</strong><Plot points={s.series?.["hosttemp/"+id]??[]} label="Temperature" hours={hours} temperature/><small className="host-load">Load · 1 / 5 / 15 min</small><strong className="load-value">{sample?.HostLoad?.map(n=>fmt(n,"")).join(" / ")||"Unknown"}</strong>{(!sample||sample.HostTemp==null||!sample.HostLoad?.length)&&<small>{!sensor?"No host sample":!freshAt(sensor.At,Date.now()/1000)?"Check sample age or clock":sensor.HostNode!==host.Node?"Sensor node does not match":!sample?"Ambiguous node name":sample.Error||"Sensor omitted temperature or load"}</small>}</div></div></section>
 </>;
}
function Gauge({label,n}:{label:string;n?:number|null}){
 return <div>{label} · {fmt(n,"%")}{n!=null&&<div className="lab27-meter"><span style={{width:Math.min(100,Math.max(0,n))+"%",background:n>=90?"#f08392":n>=80?"#e6ae60":"#47bda8"}}/></div>}</div>
}
export function LabOverview({dashboard=false,health=[],board,view="overview"}:{view?:"overview"|"capacity"|"guests";dashboard?:boolean;health?:HealthDTO[];board?:HomeBlocks}){
 const [healthMissing,setHealthMissing]=useState(false);
 const [homeHealth,setHomeHealth]=useState<HealthDTO[]>([]);
 if(dashboard)health=homeHealth;
 const [s,update]=useState<Snapshot>(),[unavailable,error]=useState(false);
 const [inventory,inventorySet]=useState<DeviceDTO[]>();
 const [period,periodSet]=useState(24);
 const collapsed=!!board?.compact&&!board.edit;
 useEffect(()=>{
  if(collapsed)return;
  let live=true;
  const abort=new AbortController();
  let loading=false;
  const load=async()=>{if(loading)return;loading=true;try{
   const r=await fetch("/api/soc",{cache:"no-store",signal:abort.signal});
   if(!r.ok)throw Error();
   const body:Snapshot=await r.json();
   if(live){update(body);error(false)}
   if(dashboard){const [h,list]=await Promise.all([api.health().catch(()=>null),api.deviceList().catch(()=>undefined)]);if(live){inventorySet(list);setHomeHealth(h?.items??[]);setHealthMissing(!h)}}
  }catch{if(live)error(true)}finally{loading=false}};
  void load();const timer=setInterval(load,60000);
  return ()=>{live=false;clearInterval(timer);abort.abort()};
 },[dashboard,collapsed]);
 const content=(s:Snapshot)=>{
 const guests=s.guests??[],now=Date.now()/1000;
 const changes=[...(s.feed??[]),...(s.drift??[])].filter(r=>r.At>=now-period*3600).sort((a,b)=>b.At-a.At);
 const events=signals(s,now);

 const cards=guests.map(g=>{
 const fs=health.filter(h=>h.kind==="filesystem"&&h.detail?.node===g.Node&&Number(h.detail?.vmid)===g.VMID&&!guests.some(v=>v.Node===g.Node&&v.VMID===g.VMID&&g.Cluster!==v.Cluster));
 return <section className="card" key={keyOf(g)}><h3><Icon name="device" size={16}/>{g.Name||g.VMID}</h3><small>{g.Node} · {g.Type} {g.VMID} · {fresh(g.At)?g.Status:"Stale"}</small>
 {fresh(g.At)&&g.Status==="running"&&<><Gauge label="CPU" n={g.CPU==null?null:g.CPU*100}/><Gauge label="RAM" n={g.Mem!=null&&g.MaxMem?100*g.Mem/g.MaxMem:null}/>
 {fs.map(h=><Gauge key={h.name} label={h.name} n={Math.abs(Date.now()-Date.parse(h.read_at))<2100000?h.used_pct:null}/>)}
 {!fs.length&&<a href="#/health/space">{dashboard?"Disk health":"Disk unknown"}</a>}
 <History s={s} id={keyOf(g)} fs={fs}/></>}</section>

 });
 const hosts=s.hosts??[];
 if(!board){
  if(view==="overview")return <div className="lab27"><HostSummary s={s} health={health}/></div>;
  if(view==="guests")return <div className="lab27"><div className="lab27-tools"><h3>Guest health</h3><a href="#/health/capacity">Capacity advisor →</a></div>
   {guests.length?<div className="lab27-stats">{cards}</div>:<p>No guest inventory yet.</p>}</div>;
  return <div className="lab27">
   {!hosts.length&&<p>No Proxmox host inventory yet. <a href="#/sources">Check integrations</a></p>}
   {hosts.map(h=><HostCard key={JSON.stringify([h.Cluster,h.Node])} host={h} s={s} dashboard={false} health={health}/>)}
   {!!guests.length&&<Capacity s={s}/>}</div>;
 }
 const groups=groupedSignals(events);
 const clock=(at:number)=>new Date(at*1000).toLocaleTimeString("en-GB", {hour:"2-digit",minute:"2-digit"});
 const activeAgents=s.wazuh&&!s.wazuh.error&&freshAt(s.wazuh.at,now)?s.wazuh.agents??[]:null;
 const briefing=<section className="card sw-briefing">
 <div className="lab27-tools"><h2><Icon name="sun" size={17}/>Daily briefing</h2>
 <small>{hosts.length} {hosts.length===1?"host":"hosts"} · {guests.length} {guests.length===1?"guest":"guests"}</small></div>
 <div className="lab27-stats">
 <a href="#/health"><Icon name="rack" size={17}/>Running guests<strong>{guests.filter(g=>fresh(g.At)&&g.Status==="running").length}<span> / {guests.length}</span></strong><small>Fresh samples</small></a>
 <a href="#/security?tab=Investigate"><Icon name="shield" size={17}/>Priority signals<strong>{events.filter(e=>e.priority<=2).length}<span> in 24h</span></strong><small>P1 &amp; P2 · sampled events</small></a>
 <a href="#/security"><Icon name="health" size={17}/>Active agents<strong>{activeAgents?<>{activeAgents.filter(a=>a.status==="active").length}<span> / {activeAgents.length}</span></>:"Unknown"}</strong><small>Wazuh · {activeAgents?"reporting":"no fresh data"}</small></a>
 </div>
 <nav className="sw-brief-links" aria-label="Dashboard shortcuts">
 <a href="#/soc">Command center</a><a href="#/map">Network map</a><a href="#/health">Health</a><a href="#/security">Security</a><a href="#/network?tab=Topology">Topology</a>
 </nav></section>;
 const signalsCard=<section className="card"><div className="lab27-tools"><h3><Icon name="shield" size={17}/>Priority signals</h3><a href="#/security?tab=Alerts%20%26%20findings">All alerts &amp; findings →</a></div>
 {!groups.length&&<small>No P1 or P2 signals in the available 24-hour sample.</small>}
 {groups.slice(0,4).map((rows,index)=>{
 const row=rows[0]!;
 return <details className="sw-hits" key={JSON.stringify([row.source,row.at,row.title,row.detail,index])}>
 <summary className="sw-event">
  <span className={"sw-p sw-p"+row.priority}>P{row.priority}</span>
  <span><b>{row.title}</b><small>{row.source} · {rows.length} {rows.length===1?"hit":"hits"}</small></span>
  <time dateTime={new Date(row.at*1000).toISOString()} title={local(row.at)}>{clock(row.at)} ›</time>
 </summary>
 {rows.map((r,j)=><div key={j}><small>{local(r.at)} · {r.detail}{r.incident?.Flow?" · Flow "+r.incident.Flow:""}</small>
 {r.incident?<Investigate e={r.incident} s={s} devices={inventory??[]}/>:<a href="#/security?tab=Investigate">Investigate →</a>}</div>)}
 </details>})}
 {groups.length>4&&<small>Showing 4 of {groups.length} groups in the sample.</small>}</section>;
 const activity=<section className="card"><div className="lab27-tools"><h3><Icon name="clock" size={17}/>Recent activity</h3>
 <select aria-label="Activity period" value={period} onChange={e=>periodSet(+e.target.value)}><option value="24">24 hours</option><option value="168">7 days</option></select></div>
 {changes.slice(0,4).map((r,i)=><a key={i} href="#/security?tab=Activity" className="sw-event sw-change">
   <Icon name="logs" size={17}/><span><b>{r.Text}</b><small>{new Date(r.At*1000).toLocaleDateString("en-GB")}</small></span>
   <time title={local(r.At)}>{clock(r.At)} ›</time></a>)}
 {!changes.length&&<p>No changes in the available sample.</p>}</section>;
 const blocks:Block[]=[
 {id:"brief",title:"Daily briefing",body:briefing},
 {id:"priority",title:"Priority signals",body:signalsCard,width:6},
 {id:"activity",title:"Recent activity",body:activity,width:6},
 ...hosts.map(h=>({id:"host:"+JSON.stringify([h.Cluster,h.Node]),title:h.Cluster+" / "+h.Node,body:<HostCard host={h} s={s} dashboard health={health}/>})),
 ...guests.map((g,i)=>({id:"guest:"+JSON.stringify([g.Cluster,g.Type,g.VMID]),title:g.Name||String(g.VMID),body:cards[i],width:3}))];
 const posture=securityChecks(s,now);
 const active=hosts.filter(h=>fresh(h.At)&&h.Status==="online");
 const spare=active.length===hosts.length&&active.length&&active.every(h=>h.Mem!=null&&h.MaxMem!=null&&h.MaxMem>=h.Mem)
  ?fmt(active.reduce((sum,h)=>sum+h.MaxMem!-h.Mem!,0)/gib):"Unknown";
 const pools=health.filter(item=>active.some(h=>usablePool(item,h,now)));
 const storage=pools.map(item=>item.name+" · "+fmt(Number(item.detail?.avail)/gib)+" free").join(" / ");
 for(const [id,title,value,path] of [
  ["devices","Devices",inventory?String(inventory.length):"Unknown","#/map"],
  ["posture","Security posture",posture.score==null?"Incomplete":posture.score+" / 100","#/security"],
  ["available","Available RAM",spare,"#/health"],
  ["storage","Storage pool",storage||"Unknown","#/health/space"]
 ] as const)blocks.push({id,title,width:3,body:<section className="card"><h3>{title}</h3><a href={path}>{value}</a></section>});
 return blocks;
 };
 const panels=s&&!unavailable&&!collapsed?content(s):null;
 if(!board){
  if(unavailable)return <p>Monitoring sample unavailable. <a href="#/sources">Check integrations</a></p>;
  return Array.isArray(panels)?null:panels;
 }
 const blocks=Array.isArray(panels)?panels:[];
 return <>
 {healthMissing&&!collapsed&&<p role="status">Disk readings unavailable. Retrying automatically.</p>}
 {unavailable&&!collapsed&&<p role="status">Monitoring sample unavailable. <a href="#/sources">Check integrations</a></p>}
 <DashboardBoard key={board.keyName} home={{...board,compact:collapsed}} blocks={blocks}/>
 </>;
}
