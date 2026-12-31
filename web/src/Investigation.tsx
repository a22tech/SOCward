import {usePiSources} from "./PiSecurity";
import {DNSControl} from "./DNSControl";
import {useState} from "react";
import {createPortal} from "react-dom";
import type {DeviceDTO} from "./api";
import type {Snapshot} from "./SOCPage";
import type {Incident} from "./Operations";
import {lookupKind} from "./triage";
import {Modal} from "./ManualTools";
import "./investigation.css";

function Lookup({value,demo=false}:{value:string;demo?:boolean}){
 const [preview,show]=useState("");
 const kind=demo?(value==="training.example.org"?"domain":value==="203.0.113.8"?"ip":""):lookupKind(value);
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
   if(demo){show(url||"");return}
   if(url&&window.confirm("Share only "+value+" with "+name+" to look up existing records? Cancel if this identifier is private.")){
    window.open(url,"_blank","noopener,noreferrer");
   }
  }}>{name} &#8599;</button>)}
 {preview&&<p role="status">Preview only / no request sent<br/><code>{preview}</code></p>}
 </div>;
}

export function Investigate({e,s,devices,demo=false}:{demo?:boolean;e:Incident;s:Snapshot;devices:DeviceDTO[]}){
 const [chosen,set]=useState<Incident>();
 const [manual,typeDomain]=useState("");
 const a=chosen;
 const piSources=usePiSources(!demo&&!!a);
 const ips=a?[a.Src,a.Dst]:[];
 const assets=a?devices.filter(d=>d.mgmt_ip&&ips.includes(d.mgmt_ip)):[];
 const names=new Set([...ips,...assets.flatMap(d=>[d.name,d.hostname||""])].map(x=>x.toLowerCase()));
 const nearby=(a?s.index?.Events:undefined)?.filter(f=>a&&f.Host&&names.has(f.Host.toLowerCase())&&Math.abs(Date.parse(f.Time)-Date.parse(a.Time))<=900000)??[];
 const label=(ip:string)=>devices.find(d=>d.mgmt_ip===ip)?.name||ip;
 return <><button type="button" className="ioc-open" onClick={()=>{typeDomain("");set(e)}}>{demo?"Run simulation":"Investigate"}</button>
 {a&&createPortal(<Modal title={demo?"Simulation / no live actions":"Alert investigation"} onClose={()=>set(undefined)}>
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
 {!demo&&<p><a href={"#/notes/new?title="+encodeURIComponent(("Incident - "+a.Signature+" - "+a.Time).slice(0,120))}>Create incident note</a></p>}
 {!demo&&!!piSources?.length&&(a.SNI||a.Query)&&<p><a href={"#/security?tab=DNS%20controls&domain="+encodeURIComponent(a.SNI||a.Query||"")}>Investigate domain in Pi-hole →</a></p>}
 {demo?<PracticeDNS/>:<DNSControl s={s} initial={a.SNI||a.Query||""}/>}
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
 {[...new Set([a.SNI,a.Query,a.Src,a.Dst])].map(x=>x?<Lookup demo={demo} key={x} value={x}/>:null)}
 {demo?<p>ANY.RUN, Browserling and ScanMalware open manual sessions in live mode. They are disabled here.</p>:<>
 <details><summary>Look up another hostname or public IPv4</summary>
 <p className="muted small">Manual entry only. This does not associate the indicator with this alert.</p>
 <input aria-label="Manual indicator" placeholder="Hostname or public IPv4" autoComplete="off" spellCheck={false} value={manual} maxLength={253} onChange={ev=>typeDomain(ev.target.value.trim())}/>
 {manual&&!lookupKind(manual)?<p>Enter a hostname or public IPv4 only.</p>:<Lookup value={manual}/>}
 </details>
 <p>Manual tools open without any indicator. Submitting a URL can make it public or visit the site.</p>
 <div className="ioc-tools"><a href="https://any.run/" target="_blank" rel="noopener noreferrer">ANY.RUN &#8599;</a>
 <a href="https://www.browserling.com/" target="_blank" rel="noopener noreferrer">Browserling &#8599;</a> <a href="https://scanmalware.com/" target="_blank" rel="noopener noreferrer">ScanMalware &#8599;</a></div>
 </>}
 </div></Modal>,document.body)}</>;
}

function PracticeDNS(){
 const [blocked,set]=useState(false);
 const [confirm,type]=useState("");
 const domain="training.example.org";
 return <section className="card">
 <h4>Practice DNS rule / {domain}</h4>
 <p role="status">Simulated answer: <strong>{blocked?"NXDOMAIN":"203.0.113.8"}</strong>. Closing resets the exercise.</p>
 <div className="lab-tools"><input aria-label="Practice domain" placeholder="Retype the domain" value={confirm} onChange={ev=>type(ev.target.value)}/>
 <button disabled={confirm!==domain} onClick={()=>{set(!blocked);type("")}}>{blocked?"Simulate unblock":"Simulate block"}</button></div>
 </section>
}

export function SecurityTools(){
 const [manual,enter]=useState("");
 const [example]=useState(()=>{
   const now=Date.now(),stamp=(ago:number)=>new Date(now-ago*1000).toISOString();
   const client="192.0.2.14",other="192.0.2.15";
   const event:Incident={Time:stamp(0),Signature:"Training / recurring TLS connection",SID:"9000001",Severity:2,
    Category:"Synthetic evidence",Src:client,Dst:"203.0.113.8",SrcPort:"54001",DstPort:"443",Proto:"TCP",DstASN:"AS64496 / Example Network",
    SNI:"training.example.org",Subject:"CN=training.example.org",Issuer:"Example Training CA",TLS:"TLS 1.2",Fingerprint:"Synthetic fingerprint",Flow:"42",
    DNS:[{Client:client,Time:stamp(2),Type:"A"}],TLSCount:4,Clients:[client,other],
    History:[0,60,120,150].map(t=>({Client:t===150?other:client,Time:stamp(t)}))};
   const sample:Snapshot={version:"Training",enabled:false,guests:[],snapshotDays:7,idleMinutes:10,
    index:{At:Math.floor(now/1000),Events:[{Host:client,Level:"medium",Title:"Training / DNS activity",Time:stamp(2)}]}};
   return {event,sample};
 });
 return <div className="soc-grid">
 <section className="card op-panel"><h3>Investigation lab</h3>
 <p>Follow a sample TLS alert, preview research links and practice DNS blocking. No external requests or router changes.</p>
 <Investigate demo s={example.sample} devices={[]} e={example.event}/></section>
 <section className="card op-panel ioc"><h3>Indicator lookup</h3>
 <input aria-label="Research indicator" value={manual} maxLength={253} placeholder="Hostname or public IPv4" autoComplete="off" spellCheck={false} onChange={ev=>enter(ev.target.value.trim())}/>
 {manual&&!lookupKind(manual)?<p>Enter a public hostname or IPv4 address only.</p>:<Lookup value={manual}/>}
 <p>Live lookups share the indicator after confirmation. Manual tools open empty.</p>
 <div className="ioc-tools"><a href="https://any.run/" target="_blank" rel="noopener noreferrer">ANY.RUN &#8599;</a>
 <a href="https://www.browserling.com/" target="_blank" rel="noopener noreferrer">Browserling &#8599;</a> <a href="https://scanmalware.com/" target="_blank" rel="noopener noreferrer">ScanMalware &#8599;</a></div>
 </section></div>
}
