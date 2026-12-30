import { Icon } from "./Icons";
import { signals } from "./triage";
import {freshAt,securityChecks,uniqueName} from "./evidence";
import { useEffect, useState, type ReactNode } from "react";
import { api, type Topology, type DeviceDTO, type IPAMReport, type BackupsReport, type ConfigsReport, type HealthDTO, type Impact } from "./api";
import { LabBook } from "./LabBook";
import { Asset,Launch,VLANs,Wireless,Hub,Dependencies } from "./LabViews";
import { Triage, Integrations } from "./Triage";
import { local } from "./SOCInsights";
import type { Snapshot } from "./SOCPage";

type Port={Name:string;Label:string;Speed:number;In:number|null;Out:number|null;Watts:number|null;Up:boolean};
type Station={MAC:string;AP:string;SSID:string;IP:string;Band:string;RSSI:number;Since:number;VLAN:number;In:number|null;Out:number|null};
type Net={Name:string;Host:string;At:number;Ports?:Port[];Clients?:Station[];Capacity?:number;Used?:number;Zones?:string[];ZoneVLAN?:Record<string,number[]>;Rules?:{From:string;To:string;Scope:string;Limited:boolean}[];Warning?:string};
import {Investigate} from "./Investigation";
type EvidencePoint={Time:string;Client:string;Type?:string};
export type Incident={Query?:string;QueryType?:string;SID?:string;Flow?:string;SrcPort?:string;DstPort?:string;Proto?:string;Action?:string;SNI?:string;Subject?:string;Issuer?:string;TLS?:string;Fingerprint?:string;SrcASN?:string;DstASN?:string;TLSCount?:number;DNS?:EvidencePoint[];History?:EvidencePoint[];Clients?:string[];Time:string;Src:string;Dst:string;Severity:number;Category:string;Signature:string};
type ExtraSensor={At:number;HostNode?:string;HostTemp?:number;HostLoad?:number[];RulesLoaded?:number;RulesFailed?:number;MonitorAlerts?:{Time:string;Host:string;Title:string;Level:string}[];Events?:{Time:string;Host:string;Title:string;Level:string}[];Incidents?:Incident[];Vulns?:Record<string,Record<string,number>>;Logs?:Record<string,number>;LastEvent?:number;Error?:string;Volumes?:{Name:string;Data:number;Metadata:number}[];Snapshots?:{Guest:string;Name:string;Created:number}[]};
export type Extra={lastTraffic?:number;network?:Net[];policy?:Record<string,string>;drift?:{At:number;Text:string}[];probe?:string;ignore?:string[];snapshotDays:number;idleMinutes:number;ids?:ExtraSensor;index?:ExtraSensor;pve?:ExtraSensor};
const now=()=>Date.now()/1000;
const fresh=(v?:{At:number},max=180)=>freshAt(v?.At,now(),max);
const fmt=(n?:number|null,u="")=>n==null?"—":n.toLocaleString("en-GB",{maximumFractionDigits:2})+u;
const heat=(p:Port)=>p.In==null||p.Out==null||!p.Speed?"#8896ab":Math.max(p.In,p.Out)/p.Speed>=.8?"#fb7185":Math.max(p.In,p.Out)/p.Speed>=.5?"#f5ba56":"#38bfaf";
const pair=(n:Net,a:string,b:string)=>(n.Rules??[]).filter(r=>[a,"*"].includes(r.From)&&[b,"*"].includes(r.To));
function Row({a,b,warn=false}:{a:ReactNode;b:ReactNode;warn?:boolean}){return <div className="soc-agent"><span>{a}</span><strong className={warn?"op-warn":""}>{b}</strong></div>}
function Posture({s}:{s:Snapshot}){
 const {missing,failed,score,total}=securityChecks(s,now());
 return <Panel title="Security posture">
  <strong className="op-big">{score==null?"Incomplete":score+" / 100"}</strong>
  <p>{total-missing.length} of {total} checks measured · equal weight</p>
  {failed.map(x=><p className="op-warn" key={x}>Failed · {x}</p>)}
  {missing.map(x=><p key={x}>Unknown · {x}</p>)}
  <small>Scored only with all five checks available. Vulnerability coverage is limited to reporting hosts.</small>
 </Panel>
}
function Panel({title,children}:{title:string;children:ReactNode}){return <section className="card op-panel"><h3>{title}</h3>{children}</section>}
function Trend({s,k,unit}:{s:Snapshot;k:string;unit:string}){
 const points=s.series?.[k]?.slice(-360)??[],last=points.at(-1);
 if(!last)return <small>Waiting for samples</small>;
 const max=Math.max(.001,...points.map(p=>p.Value));
 return <div className="op-trend"><span>{fmt(last.Value,unit)} <small>· {local(last.At)}</small></span>
 {points.length>1&&<svg viewBox="0 0 180 32" width="180" height="32" role="img" aria-label={k+" recent samples"}><path d={points.map((p,i)=>(!i||p.At-points[i-1]!.At>1500?"M":"L")+(i*178/(points.length-1))+","+(31-p.Value/max*29)).join(" ")} fill="none" stroke="#38bfaf" strokeWidth="2"/></svg>}</div>
}
export function heatFor(t:Topology|undefined,nets:Net[]){
 const out=new Map<string,string>();
 for(const link of t?.links??[])for(const side of [link.a,link.b]){
 const node=t?.nodes.find(d=>d.id===side.device_id);
 const net=nets.find(n=>fresh(n,900)&&(n.Host===node?.mgmt_ip||node?.sources?.includes(n.Name)));
 const p=net?.Ports?.find(x=>x.Name===side.interface);
 if(p&&p.Speed&&p.In!=null)out.set(link.id,heat(p));
 }
 return out;
}
export function useHeat(active:boolean){
 const [nets,set]=useState<Net[]>([]);
 useEffect(()=>{if(!active)return;let live=true;let busy=false;const load=async()=>{if(busy)return;busy=true;try{const r=await fetch("/api/soc/network",{cache:"no-store"});const data=await r.json();if(live)set(r.ok&&Array.isArray(data)?data:[])}catch{if(live)set([])}finally{busy=false}};void load();const timer=setInterval(load,60000);return()=>{live=false;clearInterval(timer)}},[active]);
 return nets;
}
function Matrix({n,s}:{n:Net;s:Snapshot}){
 const zones=n.Zones??[];const [focus,set]=useState<string[]>([]);
 return <Panel title={n.Name+" · Zone policy"}>
 <p className={fresh(n,900)?"muted small":"op-warn"}>{fresh(n,900)?"Observed":"Stale or invalid sample"} · {local(n.At)}</p>
 <small>Explicit forwarding and accept rules. Select a cell to inspect it. Defaults, rule order and custom chains can change effective access.</small>
 <div className="op-table"><table><thead><tr><th>From ↓ To →</th>{zones.map(b=><th key={b}>{b}</th>)}</tr></thead><tbody>
 {zones.map(a=><tr key={a}><th>{a}</th>{zones.map(b=>{
 const rules=pair(n,a,b),mode=rules.some(x=>!x.Limited)?"open":rules.length?"limited":"none",want=s.policy?.[a+">"+b];
 return <td key={b}>{a===b?"·":<button className={want&&mode!==want?"op-warn":"op-"+mode} onClick={()=>set([a,b])}>{mode}{want&&mode!==want?" !":""}</button>}</td>})}</tr>)}
 </tbody></table></div>
 {focus.length===2&&<><h4>{focus.join(" → ")} · expected {s.policy?.[focus.join(">")]??"unset"}</h4>{pair(n,focus[0]!,focus[1]!).map((r,i)=><p key={i}><code>{r.Scope}</code></p>)}</>}
 <small>None = no explicit allow found · limited = conditional · open = broad allow · ! = policy mismatch</small></Panel>
}
function IncidentList({rows,s,devices}:{rows?:Incident[];s:Snapshot;devices:DeviceDTO[]}){
 return <div className="soc-scroll">{!rows?.length&&<small>{rows?"No alerts in the sampled EVE tail.":"No recent EVE sample."}</small>}{rows?.map((e,i)=><Row key={i} warn={e.Severity===1} a={<><b>P{e.Severity} / {e.Signature}</b> {e.SID&&<code>SID {e.SID}</code>}<br/><small>{e.Time} · {e.Category} · {e.Src} → {e.Dst}</small></>} b={<Investigate e={e} s={s} devices={devices}/>}/>)}</div>
}
function DeviceView({s,devices,t,ip}:{ip?:IPAMReport;s:Snapshot;devices:DeviceDTO[];t?:Topology}){
 const [id,select]=useState(new URLSearchParams(location.hash.split("?")[1]).get("device")??"");
 const d=devices.find(x=>x.id===id)??devices[0];
 const [impact,show]=useState<Impact>();
 useEffect(()=>{let ok=true;show(undefined);if(d)void api.impact("device:"+d.id).then(r=>{if(ok)show(r)}).catch(()=>{});return()=>{ok=false}},[d?.id]);
 if(!d)return <p>Waiting for inventory.</p>;
 const agent=agentFor(s,d),wifi=s.network?.filter(n=>fresh(n,900)).flatMap(n=>n.Clients??[]).find(c=>d.macs?.includes(c.MAC));
 const links=t?.links.filter(l=>[l.a.device_id,l.b.device_id].includes(d.id))??[];
 const buckets=fresh(s.index)&&!s.index?.Error?s.index?.Vulns:undefined;
 const names=Object.keys(buckets??{});
 const key=agent?uniqueName(names,[agent.name]):undefined;
 const vulns=key&&Object.keys(buckets?.[key]??{}).length>0&&uniqueName(names,[d.name,d.hostname??""])===key?buckets?.[key]:undefined;
 return <><select aria-label="Device" value={d.id} onChange={e=>select(e.target.value)}>{devices.map(v=><option key={v.id} value={v.id}>{v.name} · {v.mgmt_ip}</option>)}</select>
 <Asset d={d} ip={ip} s={s}/>
 <div className="soc-grid"><Panel title={d.name}><a href={"#/device/"+d.id}>Inventory</a> · <a href={"#/map?device="+d.id}>Map</a>
 <Row a="Address" b={d.mgmt_ip??"Unknown"}/><Row a="MAC" b={d.macs?.join(", ")||"Unknown"}/>
 <Row a="Wazuh name match" b={agent?.status??"Unmatched"}/><Row a="Critical / high" b={vulns?(vulns.critical??0)+" / "+(vulns.high??0):"Unknown"}/>
 {wifi&&<><Row a={wifi.SSID} b={wifi.Band+" · VLAN "+wifi.VLAN}/><Trend s={s} k={"wifi/"+wifi.MAC} unit=" Mbps"/></>}
 {links.map(l=>{const end=l.a.device_id===d.id?l.b:l.a,node=t?.nodes.find(x=>x.id===end.device_id),src=s.network?.find(n=>n.Host===node?.mgmt_ip);
 return <div key={l.id}><Row a={node?.name} b={end.interface||l.evidence?.[0]||l.source}/>{src&&end.interface&&<><small>Shared port traffic · inbound / outbound</small>{["rx","tx"].map(k=><Trend key={k} s={s} k={k+"/"+src.Name+"/"+end.interface} unit=" Mbps"/>)}</>}</div>})}
 </Panel><Panel title="Dependency map"><small>Potential impact if {d.name} goes offline</small>
 {impact?<>{[...impact.devices,...impact.degraded].map((x,i)=><Row key={i} a={x.via||d.name} b={"→ "+x.name+" · "+x.reason.replaceAll("_"," ")}/>)}{impact.services.map(x=><Row key={x.id} a={x.device_name??"Service"} b={"→ "+x.name}/>)}{impact.apps.map(a=><p key={a}>→ {a}</p>)}{!impact.devices.length&&!impact.degraded.length&&!impact.services.length&&!impact.apps.length&&<p>No dependencies reported.</p>}</>:<p>Impact data unavailable</p>}</Panel></div>
 <Panel title="Suricata · matching IP"><IncidentList s={s} devices={devices} rows={fresh(s.ids)?s.ids?.Incidents?.filter(x=>x.Src===d.mgmt_ip||x.Dst===d.mgmt_ip):undefined}/></Panel></>
}
function agentFor(s:Snapshot,d:DeviceDTO){
 const w=s.wazuh;
 if(!w||w.error||!freshAt(w.at,now()))return;
 const name=uniqueName((w.agents??[]).map(a=>a.name),[d.name,d.hostname??""]);
 return name?w.agents?.find(a=>a.name===name):undefined;
}
export function Operations({s,tab,health,open,overviewStats,sensors,score,agentList}:{agentList:ReactNode;score:ReactNode;overviewStats:ReactNode;sensors:ReactNode;open:(tab:string)=>void;s:Snapshot;tab:string;health:HealthDTO[]}){
 const [dev,setDev]=useState<DeviceDTO[]>([]),[topo,setTopo]=useState<Topology>(),[ip,setIP]=useState<IPAMReport>(),[backup,setBackup]=useState<BackupsReport>(),[configs,setConfigs]=useState<ConfigsReport>();
 const [errors,setErrors]=useState<string[]>([]);
 useEffect(()=>{
  let live=true,loading=false;
  async function load(){
   if(loading)return;
   loading=true;
   const failures:string[]=[];
   async function read<T>(label:string,p:Promise<T>,apply:(value:T)=>void,clear:()=>void){
    try{const value=await p;if(live)apply(value)}
    catch{if(live){clear();failures.push(label)}}
   }
   await Promise.all([
    ["Overview","Devices","Dependencies","VLANs","Investigate","Alerts & findings","Security","Agents"].includes(tab)&&read("devices",api.deviceList(),setDev,()=>setDev([])),
    ["Overview","Devices","Network","Wi-Fi"].includes(tab)&&read("topology",api.topology(true),setTopo,()=>setTopo(undefined)),
    ["Overview","Network","Devices","VLANs"].includes(tab)&&read("addresses",api.ipam(),setIP,()=>setIP(undefined)),
    ["Overview","Infrastructure"].includes(tab)&&read("backups",api.backups(),setBackup,()=>setBackup(undefined)),
    ["Overview","Changes"].includes(tab)&&read("configs",api.configs(),setConfigs,()=>setConfigs(undefined)),
   ]);
   if(live)setErrors(failures);
   loading=false;
  }
  void load();const timer=setInterval(load,60000);
  return()=>{live=false;clearInterval(timer)}
 },[tab]);
 const nets=s.network??[],colors=heatFor(topo,nets),ids=fresh(s.ids)?s.ids:undefined,index=fresh(s.index)?s.index:undefined,pve=fresh(s.pve)?s.pve:undefined;
 const alerts=s.feed?.slice(0,6),hosts=dev.filter(d=>d.present&&["client","server"].includes(d.kind)&&!s.ignore?.includes(d.name)),missing=hosts.filter(d=>!agentFor(s,d));
 const uplink=nets.find(n=>fresh(n,900)&&n.Ports?.some(p=>p.Name.toLowerCase()==="wan"));
 const wan=uplink?.Ports?.find(p=>p.Name.toLowerCase()==="wan");
 const content=()=>{
 if(tab==="Topology"||tab==="Documentation")return <LabBook section={tab}/>;
 if(tab==="Integrations")return <><Hub/><Integrations s={s}/></>;
 if(tab==="Dependencies")return <Dependencies devices={dev}/>;
 if(tab==="Wi-Fi")return <><Wireless s={s} t={topo}/>
 {nets.filter(n=>n.Clients?.length||n.Name.toLowerCase().startsWith("wlc-")).map(n=><Panel key={n.Name} title={n.Name+" · station history"}>
  {n.Name.toLowerCase().startsWith("wlc-")&&!n.Clients?.length&&<p>No wireless station rows. Check support and read access.</p>}
 {n.Clients?.map(c=><details key={c.MAC}><summary>{c.SSID} · {c.IP||c.MAC} · {c.Band||"Unknown band"} · {c.RSSI?c.RSSI+" dBm":"RSSI unavailable"}</summary>
 <p>{c.MAC} · AP {c.AP} · VLAN {c.VLAN||"unknown"} · observed since {local(c.Since)}</p><Trend s={s} k={"wifi/"+c.MAC} unit=" Mbps"/></details>)}
</Panel>)}</>;
 if(tab==="Investigate")return <Triage s={s} devices={dev} compact={false} open={open}/>;
 if(tab==="Devices")return <DeviceView s={s} devices={dev} t={topo} ip={ip}/>;
 if(tab==="VLANs")return <>
 <VLANs ip={ip} devices={dev} s={s}/>
 <Panel title="DHCP and address conflicts"><a href="#/ipam">Open IPAM</a>{ip?.conflicts?.map(c=><Row key={c.ip} a={c.ip} b={c.devices.map(d=>d.name).join(" / ")} warn/>)}
 {ip?.subnets?.map(x=>{const total=x.pools?.reduce((a,p)=>a+p.count,0)??0,free=x.free?.filter(p=>p.in_pool).reduce((a,p)=>a+p.count,0)??0;
 return <Row key={x.cidr} a={x.cidr+" · "+(x.name??"")} b={total?free+" / "+total+" pool addresses free":x.used+" known addresses"} warn={total>0&&free/total<=.1}/>})}</Panel></>;
 if(tab==="Internet")return <>
 <Panel title="WAN throughput">
 {wan&&uplink?<><Row a="Download / upload" b={fmt(wan.In)+" / "+fmt(wan.Out)+" Mbps"}/>
 <small>{uplink.Name} · {local(uplink.At)}</small>
 <div className="soc-grid">{["rx","tx"].map(k=><div key={k}><h4>{k==="rx"?"Download":"Upload"}</h4>
 <Trend s={s} k={k+"/"+uplink.Name+"/"+wan.Name} unit=" Mbps"/></div>)}</div></>:<p>No current WAN sample.</p>}</Panel>
 <Panel title="Internet quality">{s.probe?<><small>ICMP · {s.probe} · four probes per check</small><div className="soc-grid">{["latency","jitter","loss"].map(k=><div key={k}><h4>{k}</h4><Trend s={s} k={k} unit={k==="loss"?"%":" ms"}/></div>)}</div>{s.feed?.filter(x=>x.Text.startsWith("Internet")).slice(0,5).map((v,i)=><Row key={i} a={local(v.At)} b={v.Text}/>)}</>:<p>Optional probe off. Set Probe in lab.json to a trusted IP.</p>}</Panel>
</>;
 if(tab==="Switch ports")return <>
 <nav className="sw-shortcuts"><a href="#/ipam/vlans">Full VLAN port matrix →</a><a href="#/map">Map ↗</a></nav>
 {!nets.some(n=>n.Ports?.length)&&<Panel title="Switch ports">No interface samples. <a href="#/sources">Check integrations</a></Panel>}
 {nets.filter(n=>n.Ports?.length||n.Capacity!=null).map(n=><Panel key={n.Name} title={n.Name+" · "+n.Host}>
 <small>{local(n.At)} · {fresh(n,900)?"Average over the last two scans":"Stale sample"} · {n.Warning}</small>
 {n.Capacity!=null&&<Row a={"PoE budget · "+fmt(n.Capacity," W")} b={n.Used==null?"Usage unavailable":fmt(n.Capacity-n.Used," W free")}/>}
 <div className="op-table"><table><thead><tr><th>Interface</th><th>State</th><th>Label</th><th>In Mbps</th><th>Out Mbps</th><th>PoE W</th><th>Load</th></tr></thead><tbody>
 {n.Ports?.map(p=><tr key={p.Name}><td>{p.Name}</td><td>{p.Up?"Up":"Down"}</td><td>{p.Label}</td><td>{fmt(p.In)}</td><td>{fmt(p.Out)}</td><td>{fmt(p.Watts)}</td><td><span style={{color:heat(p)}}>● </span>{p.Speed&&p.In!=null&&p.Out!=null?fmt(100*Math.max(p.In,p.Out)/p.Speed,"%"):"—"}</td></tr>)}</tbody></table></div>
 <details><summary>Traffic history</summary>{n.Ports?.filter(p=>p.Up).map(p=><div key={p.Name}><b>{p.Name}</b>{["rx","tx"].map(k=><div key={k}>{k==="rx"?"Inbound":"Outbound"}<Trend s={s} k={k+"/"+n.Name+"/"+p.Name} unit=" Mbps"/></div>)}</div>)}</details></Panel>)}
</>;
 if(tab==="Changes")return <Panel title="Configuration changes"><a href="#/configs">Open configuration history</a><div className="soc-scroll">{s.drift?.map((e,i)=><Row key={i} a={local(e.At)} b={e.Text}/>)}{!s.drift?.length&&<p>No observed changes since baseline.</p>}</div>
 {configs?.configs?.map(c=><Row key={c.key} a={<a href={"#/configs?key="+encodeURIComponent(c.key)}>{c.name}</a>} b={c.versions+" versions"}/>)}</Panel>;
 if(tab==="Policy matrix")return <>{nets.some(n=>n.Zones?.length)?nets.filter(n=>n.Zones?.length).map(n=><Matrix key={n.Name} n={n} s={s}/>):<p>No zone policy reported. Connect OpenWrt to populate the matrix.</p>}</>;
 if(tab==="Alerts & findings")return <>
 <Panel title="Suricata engine">
 <p>{ids?.RulesLoaded??"Unknown"} rules loaded · {ids?.RulesFailed??"Unknown"} failed</p>
 <small>Samples over 24 hours · up to 100 Suricata hits and 15 records per Wazuh stream.</small>
 {!ids&&<p>No fresh Suricata sample. <a href="#/sources/suricata">Check Suricata in Integrations →</a></p>}
 {ids?.Error&&<p className="op-warn">{ids.Error}</p>}
 {index?.Error&&<p className="op-warn">{index.Error}</p>}
 {!index?.Events&&<p>Wazuh findings unavailable. <a href="#/sources/wazuh">Check the Wazuh indexer in Integrations →</a></p>}
 {!index?.MonitorAlerts&&<p>Wazuh monitor alerts unavailable.</p>}
 </Panel>
 <Triage s={s} devices={dev} compact={false} eventsOnly open={open}/></>;
 if(tab==="Posture")return <Posture s={s}/>;
 if(tab==="Agents")return <>
 <div className="soc-grid">
 <Panel title="Wazuh agents">{agentList}</Panel>
 <Panel title="Wazuh · vulnerability records"><small>Critical / high by agent</small>{index?.Vulns?Object.entries(index.Vulns).map(([name,v])=><Row key={name} a={name} b={(v.critical??0)+" / "+(v.high??0)} warn={!!v.critical}/>):<p>Requires index access and an updated sensor.</p>}{index?.Vulns&&Object.keys(index.Vulns).length===0&&<p>No agent buckets reported.</p>}</Panel>
 <Panel title="Suricata">
  <Row a="Sensor sample" b={ids?.Error||(ids?local(ids.At):"No fresh sample")} warn={!ids||!!ids.Error}/>
  {(!ids||ids.Error)&&<a href="#/sources/suricata">Check Suricata in Integrations →</a>}
  <Row a="Last observed packet activity" b={ids&&s.lastTraffic?local(s.lastTraffic):"Unknown"} warn={!!s.lastTraffic&&now()-s.lastTraffic>60*s.idleMinutes}/>
  <div><h4>Packets per second</h4><Trend s={s} k="pps" unit=" pps"/></div>
  <div><h4>Kernel drop ratio</h4><Trend s={s} k="drop-rate" unit="%"/></div>
 </Panel>
 <Panel title="Sensor coverage">
  <Row a="Wazuh indexer" b={index?.Error||(index?local(index.At):"No fresh sample")} warn={!index||!!index.Error}/>
  {(!index||index.Error)&&<a href="#/sources/wazuh">Check Wazuh indexer in Integrations →</a>}
  <Row a="Last indexed finding" b={index?.LastEvent?local(index.LastEvent):"Unknown"} warn={!!index?.LastEvent&&now()-index.LastEvent>60*s.idleMinutes}/>
  <Row a="Proxmox host" b={pve?.Error||(pve?local(pve.At):"No fresh sample")} warn={!pve||!!pve.Error}/>
  {(!pve||pve.Error)&&<a href="#/sources/proxmox-host">Check optional host measurements in Integrations →</a>}
 </Panel>
 </div>
 <Panel title="Agent coverage"><small>Present clients and servers without a unique agent name match. Review exceptions before treating these as gaps.</small>
 {!s.wazuh||s.wazuh.error||!freshAt(s.wazuh.at,now())?<p>Waiting for a fresh agent list. <a href="#/sources/wazuh-manager">Check Wazuh manager in Integrations →</a></p>:!hosts.length?<p>No devices available for comparison.</p>:<><p>{missing.length} / {hosts.length} unmatched</p><div className="soc-scroll">{missing.map(d=><Row key={d.id} a={<a href={"#/device/"+d.id}>{d.name}</a>} b={d.mgmt_ip}/>)}</div></>}</Panel>
</>;
 if(tab==="Infrastructure")return <>
 <Panel title="Health exceptions"><a href="#/health/checks">All health checks</a>
 {health.filter(x=>x.status==="warning"||x.status==="degraded").map((x,i)=><Row key={i} warn a={<a href={"#/device/"+x.device_id}>{x.device_name} / {x.name}</a>} b={x.summary||x.status}/>)}
 {!health.length?<p>No health readings.</p>:!health.some(x=>x.status==="warning"||x.status==="degraded")&&<p>No warnings in reported checks.</p>}</Panel>
 <Panel title="Thin pools">{!pve&&<p>No fresh host measurements. <a href="#/sources/proxmox-host">Set up the optional Proxmox sender →</a></p>}{pve?.Error}
 {pve?.Volumes?.map(v=><div key={v.Name}>{["data","metadata"].map(kind=>{const k="disk/thin/"+v.Name+"/"+kind,value=kind==="data"?v.Data:v.Metadata;return <Row key={kind} a={v.Name+" · "+kind} b={fmt(value,"%")+(s.days?.[k]!=null?" · "+Math.ceil(s.days[k]!)+" days left":"")} warn={value>=80}/>})}</div>)}
 <h4>Snapshots · review after {s.snapshotDays} days</h4>{pve?.Snapshots?.map(x=><Row key={x.Guest+x.Name} a={x.Guest+" · "+x.Name} b={local(x.Created)} warn={now()-x.Created>s.snapshotDays*86400}/>)}{pve&&!pve.Error&&!pve.Snapshots?.length&&<small>No snapshots reported.</small>}</Panel>
 <div className="soc-grid"><Panel title="Backup coverage"><a href="#/backups">Jobs and verification</a>{backup?.items?.map(x=><Row key={x.key} a={x.name||x.target} b={x.status+" · "+(x.last_success?local(x.last_success):"No success reported")} warn={x.flagged}/>)}{!backup?.items?.length&&<p>No guest backup records available.</p>}{backup?.stores?.map(x=><Row key={x.name} a={x.name} b={x.verify_failed==null?"Verification unknown":x.verify_failed+" verification failures"} warn={!!x.verify_failed}/>)}</Panel>
 <Panel title="TLS certificates"><a href="#/health/checks">Health</a>{health.filter(h=>h.kind==="cert").map(h=><Row key={h.device_id+h.name} a={h.name} b={h.not_after?local(h.not_after):h.summary} warn={!!h.not_after&&Date.parse(h.not_after)<Date.now()+30*86400000}/>)}{!health.some(h=>h.kind==="cert")&&<p>No certificate samples.</p>}</Panel></div>
 <Panel title="Log growth">{Object.entries(s.series??{}).filter(([k])=>k.startsWith("log/")).map(([k,p])=>{const end=p.at(-1),start=p.find(v=>v.At>now()-86400);return <Row key={k} a={k.slice(4)} b={end&&start&&end!==start?fmt((end.Value-start.Value)/1048576," MiB since "+local(start.At)):"Collecting data"}/>})}<small>Net change over up to 24 hours, including rotation.</small></Panel></>;
 const issues=health.filter(h=>h.status==="warning"||h.status==="degraded");
 const review=backup?.items?.filter(x=>x.flagged);
 const priority=signals(s,now()).filter(event=>event.priority<=2).length;
 const priorityCard=<a href="#/security?tab=Investigate"><small><Icon name="shield" size={14}/>Priority alerts</small><strong className={priority?"warn-text":""}>{priority} {priority===1?"signal":"signals"}</strong><span>P1 &amp; P2 · last 24h</span></a>;
 const wanCard=<a href="#/network?tab=Internet"><small><Icon name="globe" size={14}/>WAN ↓ / ↑</small><strong>{fmt(wan?.In)} / {fmt(wan?.Out)} Mbps</strong><span>{uplink?local(uplink.At):"No fresh sample"}</span></a>;
 const conflictCard=<a href="#/ipam"><small><Icon name="ip" size={14}/>IP conflicts</small><strong className={ip?.conflicts?.length?"op-warn":""}>{ip?ip.conflicts?.length??0:"—"}</strong><span>Address plan</span></a>;
 const coverageCard=<a href="#/security?tab=Agents"><small><Icon name="client" size={14}/>Wazuh coverage</small><strong className={missing.length?"op-warn":""}>{s.wazuh&&!s.wazuh.error&&freshAt(s.wazuh.at,now())&&hosts.length?hosts.length-missing.length+" / "+hosts.length:"—"}</strong><span>Hosts matched by name</span></a>;
 const linkCard=<a href="#/network?tab=Switch%20ports"><small><Icon name="map" size={14}/>Network links</small><strong>{topo?.links.length??"—"} mapped</strong><span>{topo?topo.links.filter(l=>l.status==="down").length+" down":"No sample"}</span></a>;
 const linkPanel=<Panel title="Network links"><a href="#/map">Open map</a>{topo?.links.length?<> · <small>Port load · teal &lt;50% · amber ≥50% · red ≥80%</small></>:<p>No mapped links available.</p>}
 <div className="soc-scroll">{topo?.links.slice(0,24).map(l=>{const label=(id:string)=>topo.nodes.find(d=>d.id===id)?.name??id;return <div key={l.id} className="op-link"><span>{label(l.a.device_id)}</span><i style={{background:l.status==="down"?"#fb7185":colors.get(l.id)??"#738099"}}/><span>{label(l.b.device_id)}</span></div>})}</div></Panel>;
 if(tab==="Network"){
   const ports=nets.filter(n=>fresh(n,900)).flatMap(n=>n.Ports??[]);
   const hot=ports.filter(p=>p.Up&&p.Speed>0&&p.In!=null&&p.Out!=null&&Math.max(p.In,p.Out)/p.Speed>=.8);
   return <>
    <nav className="sw-summary sw-overview" aria-label="Network summary">
      {wanCard}{conflictCard}{linkCard}
      <a href="#/network?tab=VLANs"><small><Icon name="cable" size={14}/>VLANs</small>
       <strong>{ip?.vlans?.length??"—"}</strong><span>{ip?ip.subnets.length+" subnets":"No address data"}</span></a>
    </nav>
    <div className="soc-grid">
     <Panel title="Traffic">
       {uplink&&wan?<>{["rx","tx"].map(k=><div key={k}><h4>{k==="rx"?"Download":"Upload"}</h4><Trend s={s} k={k+"/"+uplink.Name+"/"+wan.Name} unit=" Mbps"/></div>)}</>:<p>Waiting for a fresh WAN sample.</p>}
       <a href="#/network?tab=Internet">Internet quality →</a>
     </Panel>
     <Panel title="Network status">
       <Row a={<a href="#/ipam">Address conflicts</a>} b={ip?.conflicts?.length??"—"} warn={!!ip?.conflicts?.length}/>
       <Row a={<a href="#/network?tab=Switch%20ports">Ports up</a>} b={ports.length?ports.filter(p=>p.Up).length+" / "+ports.length:"No fresh sample"}/>
       <Row a="Port load ≥ 80%" b={ports.some(p=>p.Up&&p.Speed&&p.In!=null&&p.Out!=null)?hot.length:"—"} warn={!!hot.length}/>
       <Row a={<a href="#/map">Mapped links down</a>} b={topo?.links.filter(l=>l.status==="down").length??"—"} warn={topo?.links.some(l=>l.status==="down")}/>
       <Row a={<a href="#/network?tab=Wi-Fi">Access points</a>} b={topo?.nodes.filter(n=>n.kind==="ap").length??"—"}/>
     </Panel>
    </div>
    {linkPanel}
   </>;
 }
 if(tab==="Security"){
   const w=s.wazuh, valid=w&&!w.error&&freshAt(w.at,now());
   return <>
     <nav className="sw-summary sw-overview" aria-label="Security summary">
      {priorityCard}{score}{coverageCard}
      <a href="#/security?tab=Agents"><small><Icon name="lock" size={14}/>Active agents</small>
      <strong>{valid?(w.agents??[]).filter(a=>a.status==="active").length+" / "+(w.agents??[]).length:"—"}</strong>
      <span>{valid?"Enrolled in Wazuh":"No fresh sample"}</span></a>
     </nav>
     {sensors}
     <Triage s={s} devices={dev} compact priorityOnly open={open}/>
   </>;
 }
 return <>
 <nav className="sw-summary sw-overview" aria-label="Monitoring overview">
   <a href="#/health"><small><Icon name="health" size={14}/>Health</small><strong className={issues.length?"op-warn":""}>{health.length?issues.length+" to review":"No sample"}</strong><span>{issues[0]?.device_name||health.length+" checks"}</span></a>
   <a href="#/backups"><small><Icon name="backup" size={14}/>Backups</small><strong className={review?.length?"op-warn":""}>{backup?.items?.length?(review?.length??0)+" flagged":"No sample"}</strong><span>{backup?.items?.length??0} records</span></a>
   <a href="#/configs"><small><Icon name="config" size={14}/>Configurations</small><strong>{configs?.configs?.length??"—"} tracked</strong><span>Review changes</span></a>
   {priorityCard}
   {overviewStats}{score}
   {wanCard}
   {conflictCard}
   {coverageCard}
   {linkCard}
 </nav>
 {sensors}
 <nav className="sw-shortcuts" aria-label="Operations shortcuts">
   <a href="#/map">Network map</a><a href="#/network?tab=Topology">Topology</a><a href="#/alerts">Alert center · rules and delivery</a>
   <a href="#/security?tab=Activity">Recent activity</a><a href="#/security">Security overview</a>
 </nav>
 <Launch open={open} devices={dev}/>

 {tab==="Overview"&&<Triage s={s} devices={dev} compact open={open}/>}
 <div className="soc-grid">{linkPanel}
 <Panel title="Recent activity">{alerts?.map((a,i)=><Row key={i} a={local(a.At)} b={a.Text}/>)}</Panel></div>
 </>
 };
 return <>{errors.length>0&&<p role="status">Unavailable · {errors.join(", ")}. Retrying automatically.</p>}{content()}</>
}
