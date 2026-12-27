import {useEffect,useState} from "react";
import {api,type DeviceDTO,type Impact,type ExposureReport,type IPAMReport,type ServiceDTO,type SourceInfo,type SourceKind,type Topology,type Rack} from "./api";
import type {Snapshot} from "./SOCPage";
import {local} from "./SOCInsights";
import {member,ports} from "./blueprint";
import "./labbook.css";

function shortcuts():Record<string,string>{
 try{const data=JSON.parse(localStorage.getItem("socward.shortcuts")||"{}") as Record<string,string>;
 return Object.fromEntries(Object.entries(data).filter(([,v])=>typeof v==="string"&&/^https?:\/\//i.test(v)))}catch{return {}}
}
export function Tools({edit=false}:{edit?:boolean}){
 const [links,set]=useState(shortcuts),[error,fail]=useState("");
 function save(form:HTMLFormElement){
 const next:Record<string,string>={};
 try{for(const [k,v] of new FormData(form).entries()){
 if(!String(v).trim())continue;
 const url=new URL(String(v));if(!["http:","https:"].includes(url.protocol)||url.username||url.password||url.search||url.hash)throw Error();
 next[k]=url.href
 }
 localStorage.setItem("socward.shortcuts",JSON.stringify(next));set(next);fail("Saved to this browser.")
 }catch{fail("Use HTTP(S) addresses without credentials, fragments or query parameters and allow local storage.")}
 }
 return <><div className="lab-tools">{Object.entries(links).map(([k,url])=><a key={k} href={url} target="_blank" rel="noopener noreferrer">{k} ↗</a>)}</div>
 {edit&&<details><summary>Customize tool shortcuts</summary><form onSubmit={e=>{e.preventDefault();save(e.currentTarget)}}><p>Saved in this browser only. Use internal URLs without secrets.</p>
 <div className="lab-fields">{["Wazuh","Suricata","Proxmox","OpenWrt","Wi-Fi controller","Backup server"].map(name=><label key={name}>{name}<input name={name} type="url" defaultValue={links[name]} placeholder="https://…"/></label>)}</div><button>Save shortcuts</button> {error}</form></details>}</>
}
export function Hub(){
 const [all,set]=useState<SourceInfo[]>(),[types,provide]=useState<SourceKind[]>([]),[err,fail]=useState(""),[q,search]=useState("");
 useEffect(()=>{void api.sources().then(d=>{set(d.sources??[]);provide(d.kinds??[])}).catch(()=>fail("Source catalog unavailable"))},[]);
 return <section className="card lab-book"><div className="lab-tools"><h3>Integration hub</h3><a href="#/sources">Manage connections →</a></div>
 {err}{all?.map(a=><div key={a.name} className="lab-row"><b>{a.name}</b><span>{a.kind}</span><span>{!a.enabled?"Disabled":a.last_run?(a.last_run.ok?"Reporting":"Failed")+" · "+local(a.last_run.finished):"Waiting for scan"}</span></div>)}
 <details><summary>Add a connection · {types.length} supported sources</summary><input type="search" aria-label="Filter integrations" placeholder="Find an integration" value={q} onChange={e=>search(e.target.value)}/>
 <div className="lab-scroll">{types.filter(t=>(t.label+" "+t.category).toLowerCase().includes(q.toLowerCase())).map(t=><p key={t.kind}><a href={"#/sources/"+encodeURIComponent(t.kind)}>{t.label} →</a> {t.adds}</p>)}</div></details><Tools edit/></section>
}
export function Launch({open,devices}:{open:(k:string)=>void;devices:DeviceDTO[]}){
 return <section className="card lab-book"><div className="lab-tools"><h3>Home lab</h3><small>{devices.filter(d=>d.present).length} present · {devices.filter(d=>d.status==="down").length} down</small></div>
 <div className="lab-tools"><a href="#/map">Live map</a><button onClick={()=>open("Topology")}>Blueprint</button><button onClick={()=>open("Documentation")}>Lab journal</button><a href="#/racks">Digital rack</a><a href="#/services">Services</a><a href="#/home">Applications</a><a href="#/backups">Backups</a><a href="#/exposure">Exposure</a><button onClick={()=>open("Integrations")}>Integration hub</button></div><Tools/></section>
}
export function VLANs({ip,devices,s}:{ip?:IPAMReport;s:Snapshot;devices:DeviceDTO[]}){
 const [v,set]=useState("");
 const all=ports(ip),ids=[...new Set([...(ip?.vlans??[]).map(x=>x.id),...(ip?.subnets??[]).map(n=>n.vlan),...all.flatMap(p=>[p.native,...(p.tagged??[])])].filter((x):x is number=>!!x))].sort((a,b)=>a-b);
 const id=Number(v)||ids[0],name=ip?.vlans?.find(x=>x.id===id)?.name;
 const members=devices.filter(d=>member(ip,d.id).split(", ").includes(String(id)));
 return <section className="card lab-book"><div className="lab-tools"><h3>VLAN explorer</h3><a href="#/ipam/vlans">Full VLAN port matrix</a></div>
 {!id?<p>No VLAN membership reported.</p>:<>
 <div className="lab-tools">{ids.map(n=><button key={n} className={n===id?"primary":""} onClick={()=>set(String(n))}>VLAN {n}</button>)}</div>
 <b>{name}</b>{ip?.subnets?.filter(n=>n.vlan===id).map(n=><p key={n.cidr}>{n.name} · {n.cidr} · Gateway {n.gateway||"unknown"} · {n.used} in use</p>)}
 <div className="lab-split"><div><h4>Known members · {members.length}</h4>{members.map(d=><p key={d.id}><a href={"#/device/"+d.id}>{d.name}</a> {d.mgmt_ip}</p>)}</div>
 <div><h4>Paths</h4>{all.filter(p=>p.native===id||p.all||p.tagged?.includes(id)).map(p=><p key={p.swid+p.name}>{p.sw} · {p.name} · {p.native===id?"Native":"Tagged"} → {p.peer_name||p.label||"Unknown peer"}</p>)}</div></div>
 {(s.network??[]).flatMap(n=>Object.entries(n.ZoneVLAN??{}).filter(([,vlans])=>vlans.includes(id)).map(([zone])=>{
 const rules=(n.Rules??[]).filter(r=>[r.From,r.To].some(v=>v===zone||v==="*"));
 return <div key={n.Name+zone}><h4>{n.Name} · {zone} · Explicit permissions</h4>
 {rules.map((r,i)=><details key={i}><summary>{r.From} → {r.To} · {r.Limited?"Conditional":"Broad allow"}</summary><code>{r.Scope}</code></details>)}
 {!rules.length&&<p>No explicit forwarding grants reported for this zone.</p>}</div>
 }))}
 {!s.network?.some(n=>Object.values(n.ZoneVLAN??{}).some(v=>v.includes(id)))&&<p>Zone association unknown. Review the firewall matrix.</p>}
 <small>Port membership indicates transport. Check explicit inter-zone rules below for routing policy.</small></>}</section>
}
export function Wireless({s,t}:{s:Snapshot;t?:Topology}){
 const [ssid,select]=useState("");
 const clients=(s.network??[]).flatMap(n=>(n.Clients??[]).map(c=>({...c,At:n.At})));
 const list=clients.filter(c=>!ssid||c.SSID===ssid);
 const nodes=new Map((t?.nodes??[]).map(d=>[d.id,d]));
 const aps=(t?.nodes??[]).filter(n=>n.kind==="ap");
 const confirmed=new Set((t?.wireless??[]).map(w=>w.device_id));
 const inferred=(t?.links??[]).flatMap(l=>{
  if(l.source!=="fdb"||l.status!=="up")return [];
  const left=nodes.get(l.a.device_id),right=nodes.get(l.b.device_id);
  const [ap,host]=left?.kind==="ap"?[left,right]:[right,left];
  if(ap?.kind!=="ap"||host?.kind!=="client"||!host.present||confirmed.has(host.id)||clients.some(c=>c.IP&&host.mgmt_ip===c.IP))return [];
  return [{ap,host,link:l}];
 });
 return <>
 <section className="card lab-book"><div className="lab-tools"><h3>Access points / {aps.length}</h3><a href="#/map">Map</a><a href="#/sources">Integrations</a></div>
 {aps.map(ap=><div key={ap.id} className="lab-row"><a href={"#/device/"+ap.id}>{ap.name}</a><span>{ap.mgmt_ip||"IP not recorded"} / {ap.source}</span><span>{inferred.filter(x=>x.ap.id===ap.id).length} inferred</span></div>)}
 {!aps.length&&<p>No access points in the current topology.</p>}
 </section>
 <section className="card lab-book"><div className="lab-tools"><h3>Controller associations</h3>
 {!!clients.length&&<select value={ssid} aria-label="SSID" onChange={e=>select(e.target.value)}><option value="">All SSIDs</option>{[...new Set(clients.map(c=>c.SSID).filter(Boolean))].map(x=><option key={x}>{x}</option>)}</select>}</div>
 {list.map(c=><div className="lab-row" key={c.MAC+c.AP}><b>{c.IP||c.MAC} / {c.SSID}</b><span>{c.AP} / VLAN {c.VLAN||"?"} / {c.Band} {c.RSSI?c.RSSI+" dBm":""}</span><span>{Date.now()/1000-c.At>900?"Stale":c.In==null||c.Out==null?"Awaiting counters":"In "+c.In.toFixed(2)+" / out "+c.Out.toFixed(2)+" Mbps"}</span></div>)}
 {!ssid&&t?.wireless?.filter(w=>!clients.some(c=>c.IP&&c.IP===nodes.get(w.device_id)?.mgmt_ip)).map(w=><div className="lab-row" key={w.device_id+w.ap_id}><a href={"#/device/"+w.device_id}>{w.device_name}</a><span>{w.ap_name} / {w.band?w.band+" GHz / ":""}{w.signal_dbm} dBm</span><span>{w.quality} / {local(w.read_at)}</span></div>)}
 {!clients.length&&!t?.wireless?.length&&<p>No controller sample. SSID, signal and radio traffic require controller data.</p>}</section>
 <section className="card lab-book"><h3>Inferred clients / {inferred.length}</h3>
 <p className="muted small">Learned behind an AP by the switch. These are possible wireless clients. SSID filters apply only to controller data.</p>
 {inferred.map(({ap,host,link})=><div className="lab-row" key={link.id}><a href={"#/device/"+host.id}>{host.name}{host.mgmt_ip&&host.name!==host.mgmt_ip?" / "+host.mgmt_ip:""}</a>
 <span>{ap.name} / {link.evidence?.find(x=>x.startsWith("Likely Wi-Fi"))||"MAC table"}</span><span>{local(link.last_seen)}</span></div>)}
 {!inferred.length&&<p>{t?"No client links learned. Check the AP uplink and switch VLAN polling.":"Topology unavailable or loading."}</p>}</section></>
}
export function Asset({d,ip,s}:{d:DeviceDTO;ip?:IPAMReport;s:Snapshot}){
 const [services,set]=useState<ServiceDTO[]>(),[report,reportSet]=useState<ExposureReport>(),[racks,rackSet]=useState<Rack[]>();
 useEffect(()=>{void api.services("24h").then(x=>set(x.services??[])).catch(()=>{});void api.exposure().then(reportSet).catch(()=>{});void api.racks().then(x=>rackSet(x.racks??[])).catch(()=>{})},[]);
 const rules=(s.network??[]).flatMap(n=>n.Rules??[]).filter(r=>!!d.mgmt_ip&&r.Scope.split(/[^a-fA-F0-9:.]+/).includes(d.mgmt_ip));
 const routes=report?.items?.filter(e=>e.device_id===d.id||!!d.mgmt_ip&&e.target_ip===d.mgmt_ip);
 const owned=services?.filter(x=>x.device_id===d.id);
 return <section className="card lab-book"><div className="lab-tools"><h3>Device 360°</h3><a href={"#/racks?device="+encodeURIComponent(d.id)}>Rack</a><a href={"#/notes/new/device:"+encodeURIComponent(d.id)}>Add note</a><a href="#/exposure">Exposure</a></div>
 <p>{d.vendor} {d.model} · {d.os||d.kind} · VLAN {member(ip,d.id)||"unknown"} · Last seen {local(d.last_seen)}</p>
 {racks?.flatMap(r=>r.items?.filter(i=>i.device_id===d.id).map(i=><p key={r.id+":"+i.id}>{r.name} · U{i.position} · {i.height}U</p>))}
 <h4>Services · {owned?.length??"unavailable"}</h4>{owned?.map(x=><p key={x.id}><a href={"#/services/"+x.id}>{x.name}</a> · {x.port} {x.protocol} · {x.check.status}</p>)}
 <h4>Exposure · {routes?.length??"unavailable"}</h4>{routes?.map(x=><p key={x.key}>{x.label} · {x.protocol} {x.ext_port} → {x.target_ip} {x.target_port} · {x.level}</p>)}
 <h4>Firewall references · {rules.length}</h4>{rules.map((r,i)=><p key={i}>{r.From} → {r.To} · {r.Scope}</p>)}<small>Explicit IP matches only. Subnets, zone policy and rule order also affect access.</small>
 <Tools/></section>
}

export function Dependencies({devices}:{devices:DeviceDTO[]}){
 const [services,update]=useState<ServiceDTO[]>([]),[subject,select]=useState(""),[status,set]=useState<Impact>(),[err,fail]=useState("");
 const key=subject||(devices.length?"device:"+devices[0]!.id:"");
 useEffect(()=>{void api.services("24h").then(s=>update(s.services??[])).catch(()=>fail("Services unavailable"))},[]);
 useEffect(()=>{let active=true;set(undefined);if(key){fail("");void api.impact(key).then(d=>{if(active)set(d)}).catch(()=>{if(active)fail("Dependency data unavailable for this selection.")})}return()=>{active=false}},[key]);
 return <section className="card lab-book"><div className="lab-tools"><h3>Dependency map</h3>
 <select aria-label="Device or service" value={key} onChange={e=>select(e.target.value)}>
 <optgroup label="Devices">{devices.map(d=><option key={d.id} value={"device:"+d.id}>{d.name}</option>)}</optgroup>
 <optgroup label="Services">{services.map(s=><option key={s.id} value={"service:"+s.id}>{s.device_name} · {s.name}</option>)}</optgroup></select></div>
 <p>Potential impact of an outage based on observed links, hosting and service relationships.</p>
 {err&&<p role="alert">{err}</p>}{status&&<div className="lab-deps"><strong>{status.name||key}</strong>
 <div>{[...(status.devices??[]),...(status.degraded??[])].map(d=><button key={d.id} onClick={()=>select("device:"+d.id)}>{d.via&&d.via+" → "}{d.name} · {d.reason.replaceAll("_"," ")} {d.still?.length?" · alternate path":""}</button>)}
 {(status.services??[]).map(s=><button key={s.id} onClick={()=>select("service:"+s.id)}>{s.device_name} · {s.name}</button>)}
 {(status.apps??[]).map(a=><span key={a}>{a}</span>)}
 {(status.domains??[]).map(a=><span key={a.host}>{a.host}</span>)}
 {![status.devices,status.degraded,status.apps,status.domains,status.services].some(xs=>xs?.length)&&<span>No downstream dependencies reported</span>}</div></div>}</section>
}
