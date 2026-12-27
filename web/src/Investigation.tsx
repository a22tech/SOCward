import {DNSControl} from "./DNSControl";
import {useState} from "react";
import {createPortal} from "react-dom";
import type {DeviceDTO} from "./api";
import type {Snapshot} from "./SOCPage";
import type {Incident} from "./Operations";
import {lookupKind} from "./triage";
import {Modal} from "./ManualTools";
import "./investigation.css";

function Lookup({value}:{value:string}){
 const kind=lookupKind(value);
 if(!kind)return null;
 const encoded=encodeURIComponent(value);
 const ip=kind==="ip";
 const checks:string[][]=[
  ["VirusTotal","https://www.virustotal.com/gui/"+(ip?"ip-address":"domain")+"/"+encoded+"/detection"],
  ["urlscan.io","https://urlscan.io/search/#"+(ip?"ip":"domain")+"%3A"+encoded],
  ...(ip?[["RIPEstat / ASN","https://stat.ripe.net/app/launchpad/"+encoded]]:[])
 ];
 return <div className="ioc-tools"><code>{value}</code>
  {checks.map(([name,url])=><button type="button" key={name} onClick={()=>{
   if(url&&window.confirm("Share only "+value+" with "+name+" to look up existing records? Cancel if this identifier is private.")){
    window.open(url,"_blank","noopener,noreferrer");
   }
  }}>{name} &#8599;</button>)}
 </div>;
}

export function Investigate({e,s,devices}:{e:Incident;s:Snapshot;devices:DeviceDTO[]}){
 const [chosen,set]=useState<Incident>();
 const [manual,typeDomain]=useState("");
 const a=chosen;
 const ips=a?[a.Src,a.Dst]:[];
 const assets=devices.filter(d=>d.mgmt_ip&&ips.includes(d.mgmt_ip));
 const names=new Set([...ips,...assets.flatMap(d=>[d.name,d.hostname||""])].map(x=>x.toLowerCase()));
 const nearby=s.index?.Events?.filter(f=>a&&f.Host&&names.has(f.Host.toLowerCase())&&Math.abs(Date.parse(f.Time)-Date.parse(a.Time))<=900000)??[];
 const label=(ip:string)=>devices.find(d=>d.mgmt_ip===ip)?.name||ip;
 return <><button type="button" className="ioc-open" onClick={()=>{typeDomain("");set(e)}}>Investigate</button>
 {a&&createPortal(<Modal title="Alert investigation" onClose={()=>set(undefined)}>
 <div className="ioc">
 <small>P{a.Severity} &nbsp; / &nbsp; SURICATA &nbsp; / &nbsp; {a.Time}</small>
 <h3>{a.Signature}</h3>
 <p>{[a.Category,a.Proto,a.Action,a.SID&&"SID "+a.SID,a.Flow&&"Flow "+a.Flow].filter(Boolean).join(" / ")}</p>
 <div className="ioc-pair">{[a.Src,a.Dst].map((ip,i)=><div key={i}>
 <small>{i?"DESTINATION":"SOURCE"}</small><strong>{ip}</strong>
 <div>Port {(i?a.DstPort:a.SrcPort)||"unknown"}</div>
 <div>{(i?a.DstASN:a.SrcASN)||"ASN unavailable"}</div>
 {assets.filter(d=>d.mgmt_ip===ip).map(d=><a key={d.id} href={"#/device/"+d.id} onClick={()=>set(undefined)}>{d.name} &#8599;</a>)}
 </div>)}</div>
 <p className="muted small">Packet direction alone does not establish who started the connection.</p>
 {a.Query&&<p>DNS question ({a.QueryType}) <code>{a.Query}</code>. A request alone does not confirm a connection.</p>}
 <DNSControl s={s} initial={a.SNI||a.Query||""}/>
 <h4>TLS evidence</h4>
 <dl>{[["Server name",a.SNI],["Subject",a.Subject],["Issuer",a.Issuer],["TLS version",a.TLS],["Fingerprint",a.Fingerprint]].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v||"Not observed"}</dd></div>)}</dl>
 {!a.Flow&&<p>For flow details, update the IDS sensor and check EVE logging.</p>}
 <h4>Matching DNS queries &middot; preceding 5 min</h4>
 {a.DNS?.length?a.DNS.map((x,i)=><p key={i}>{x.Time} / {x.Client} / {x.Type} {a.SNI||a.Query}</p>):<p>No matching query in the sample.</p>}
 <h4>Same hostname &middot; sampled TLS flows</h4>
 {a.TLSCount?<><p>{a.TLSCount} flows &middot; Clients: {a.Clients?.map(x=>label(x)===x?x:label(x)+" ("+x+")").join(", ")}</p>
 {a.History?.map((x,i)=><div key={i}>{x.Time} &middot; {label(x.Client)}</div>)}</>:<p>No matching TLS flow records.</p>}
 <p className="muted small">Latest 2 MiB of EVE. Up to 12 client addresses and six recent observations. Counts are partial.</p>
 <h4>Wazuh findings &middot; within 15 min</h4>
 {nearby.length?nearby.map((x,i)=><p key={i}>{x.Time} / {x.Host} / {x.Level} &middot; {x.Title}</p>):<p>No matching host in sampled findings.</p>}
 <p className="muted small">Current inventory matches by name or IP are leads only.</p>
 <h4>External research</h4>
 <p>Review the exact indicator before sharing it. Lookups require confirmation. No automatic scans.</p>
 {[...new Set([a.SNI,a.Query,a.Src,a.Dst])].map(x=>x?<Lookup key={x} value={x}/>:null)}
 <details><summary>Look up another hostname or public IPv4</summary>
 <p className="muted small">Manual entry only. This does not associate the indicator with this alert.</p>
 <input aria-label="Manual indicator" placeholder="Hostname or public IPv4" autoComplete="off" spellCheck={false} value={manual} maxLength={253} onChange={ev=>typeDomain(ev.target.value.trim())}/>
 {manual&&!lookupKind(manual)?<p>Enter a hostname or public IPv4 only.</p>:<Lookup value={manual}/>}
 </details>
 <p>Manual tools open without any indicator. Submitting a URL can make it public or visit the site.</p>
 <div className="ioc-tools"><a href="https://any.run/" target="_blank" rel="noopener noreferrer">ANY.RUN &#8599;</a>
 <a href="https://www.browserling.com/" target="_blank" rel="noopener noreferrer">Browserling &#8599;</a></div>
 </div></Modal>,document.body)}</>;
}
