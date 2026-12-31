import {useEffect,useMemo,useState} from "react";
import {usePiSources} from "./PiSecurity";
import {blocked,type Question} from "./piEvidence";
import type {Incident} from "./Operations";
import {evaluateDNS,defaults,thresholds,ruleLabels,ruleIds,cleanName,type Policy,type Finding,type RuleId,type AuditRow} from "./detectionRules";
import "./detections.css";

type Batch={name:string;now:number;rows:Question[];total:number;audit:AuditRow[];complete:boolean;auditError:boolean};
const timeOf=(t:number)=>new Date(t*1000).toLocaleTimeString("en-GB");
const policyKey="socward.local.dns.rules.v1";
function loadPolicy():Policy{
 const p=defaults();
 try{
  const saved=JSON.parse(localStorage.getItem(policyKey)||"null") as Policy|null;
  if(saved){
   for(const key of ruleIds){
    const value=saved.limits[key],bounds=thresholds[key];
    if(Number.isInteger(value)&&value>=bounds[1]&&value<=bounds[2])p.limits[key]=value;
   }
   p.excluded=saved.excluded.filter(x=>typeof x==="string");
   p.disabled=ruleIds.filter(x=>saved.disabled.includes(x));
  }
 }catch{return defaults()}
 return p;
}

async function sampleDNS(name:string,signal:AbortSignal):Promise<Batch>{
 const sample:Batch={name,now:Math.floor(Date.now()/1000),rows:[],total:0,audit:[],complete:false,auditError:false};
 // Bound the preview to ten sequential pages. Never claim a new domain on a truncated baseline.
 for(let offset=0;offset<1000;offset+=100){
  const q=new URLSearchParams({source:name,hours:"24",offset:String(offset)});
  const res=await fetch("/api/soc/pihole?"+q,{signal,cache:"no-store"});
  if(!res.ok)throw Error("Read failed");
  const x=await res.json();
  if(!Array.isArray(x.data?.Queries)||x.source!==name)throw Error("Invalid sample");
  if(offset===0){
   sample.total=x.data.RecordsFiltered;
   sample.audit=x.audit??[];
   sample.auditError=!!x.auditError;
  }
  sample.rows.push(...x.data.Queries);
  if(x.data.RecordsFiltered!==sample.total)break;
  if(sample.rows.length>=sample.total){sample.complete=true;break}
  if(x.data.Queries.length<100)break;
 }
 return sample;
}

function RuleEditor({value,save,close}:{value:Policy;save:(p:Policy)=>void;close:()=>void}){
 const [draft,setDraft]=useState(value);
 const [names,edit]=useState(value.excluded.join("\n"));
 function toggle(k:RuleId){
  setDraft({...draft,disabled:draft.disabled.includes(k)?draft.disabled.filter(v=>v!==k):[...draft.disabled,k]});
 }
 return <form className="card det-settings" onSubmit={e=>{
  e.preventDefault();
  save({...draft,excluded:[...new Set(names.split(/[\s,]+/).map(cleanName).filter(Boolean))]});close();
 }}>
 <header><h3>Detection rules</h3><button type="button" onClick={close}>Cancel</button></header>
 <p>Changes apply to this browser. Exclusions affect detections only. DNS filtering stays unchanged.</p>
 {ruleIds.map(k=><div key={k} className="det-rule">
  <label><input type="checkbox" checked={!draft.disabled.includes(k)} onChange={()=>toggle(k)}/> {ruleLabels[k]}</label>
  <input type="number" required aria-label={ruleLabels[k]+" threshold"} min={thresholds[k][1]} max={thresholds[k][2]} value={draft.limits[k]||""}
    onChange={e=>setDraft({...draft,limits:{...draft.limits,[k]:Number(e.target.value)}})}/>
  <small>{thresholds[k][3]}</small>
 </div>)}
 <label>Excluded domains or client IPs · exact matches<textarea rows={3} value={names} onChange={e=>edit(e.target.value)} placeholder="updates.example"/></label>
 <header><button type="button" onClick={()=>{setDraft(defaults());edit("")}}>Reset defaults</button><button type="submit" className="primary">Apply rules</button></header>
 </form>;
}

function Evidence({item,now,source,threshold}:{item:Finding;now:number;source:string;threshold:number}){
 const {rows,domain,ip,level,key}=item;
 const clients=[...new Set(rows.map(q=>q.Client.IP))];
 const domains=[...new Set(rows.map(q=>q.Domain))];
 const bins=Array<number>(12).fill(0),denied=Array<number>(12).fill(0);
 for(const q of rows){const pos=11-Math.min(11,Math.floor((now-q.Time)/300));bins[pos]=(bins[pos]??0)+1;if(blocked(q.Status))denied[pos]=(denied[pos]??0)+1}
 const query=new URLSearchParams({source,domain,client:ip,hours:"1"});
 return <section className="card det-view" aria-label="Detection evidence">
 <header><span className={"det-tag "+level}>{level}</span><small>Threshold · {threshold} {thresholds[key][3]}</small></header>
 <h3>{ruleLabels[key]}</h3>
 <div className="det-target">{domain||rows[0]!.Client.Name||ip}</div>
 <p>{item.why}</p>
 <div className="det-facts">{[["First seen",timeOf(rows[0]!.Time)],["Last seen",timeOf(rows[rows.length-1]!.Time)],["Queries",rows.length],["Blocked",rows.filter(q=>blocked(q.Status)).length]].map(([label,v])=><div key={label}><small>{label}</small><b>{v}</b></div>)}</div>
 <div className="det-graph" aria-label="Queries per five minutes">{bins.map((n,i)=><div key={i} title={timeOf(now-(12-i)*300)+" · "+n+" queries · "+denied[i]+" blocked"}><span>{n||""}</span><i style={{height:(n?4+44*n/Math.max(1,...bins):2)+"px",opacity:n?1:.24,background:n?"linear-gradient(to top,#f0ac62 "+(denied[i]!/n*100)+"%,#58bdb9 0)":undefined}}/></div>)}</div>
 <header><small>60 min ago</small><small>5 min intervals · orange = blocked</small><small>Now</small></header>
 <p><b>Clients</b> · {clients.slice(0,8).join(", ")}{clients.length>8?" +"+(clients.length-8):""}</p>
 {!domain&&<p><b>Domains</b> · {domains.slice(0,3).join(", ")}{domains.length>3?" +"+(domains.length-3):""}</p>}
 {item.alerts.slice(0,3).map((a,i)=><div className="det-alert" key={i}>Suricata P{a.Severity} · {a.Signature}<small>{a.Src} · {new Date(a.Time).toLocaleTimeString("en-GB")}</small></div>)}
 <strong>What to check</strong><p>{item.next}</p>
 <a className="det-link" href={"#/security?tab=DNS%20controls&"+query.toString()}>Open DNS history →</a>
 <details><summary>Matching queries ({rows.length})</summary><div className="det-rows">{rows.map((r,i)=><div key={i}>{timeOf(r.Time)} · {r.Client.IP} · {r.Domain} · {r.Type} · {r.Status} · {r.Reply.Type}</div>)}</div></details>
 </section>;
}

export function Detections({incidents}:{incidents:Incident[]}){
 const names=usePiSources();
 const [chosen,pick]=useState(new URLSearchParams(location.hash.split("?")[1]).get("source")||"");
 const source=names?.includes(chosen)?chosen:names?.[0]||"";
 const [batch,set]=useState<Batch>(),[err,fail]=useState(false),[turn,refresh]=useState(0);
 const [policy,apply]=useState(loadPolicy),[editing,edit]=useState(false),[saved,persist]=useState(true);
 const [level,filter]=useState("All"),[term,search]=useState(""),[selected,select]=useState("");
 useEffect(()=>{
  if(!source)return;
  const controller=new AbortController();
  set(undefined);fail(false);
  sampleDNS(source,controller.signal).then(result=>{if(!controller.signal.aborted)set(result)}).catch(()=>{if(!controller.signal.aborted)fail(true)});
  return ()=>controller.abort();
 },[source,turn]);
 const findings=useMemo(()=>batch?evaluateDNS(batch.rows,incidents,batch.audit,batch.now,policy,batch.complete):[],[batch,incidents,policy]);
 const visible=findings.filter(f=>(level==="All"||level===f.level)&&[ruleLabels[f.key],f.domain,f.ip,...f.rows.map(q=>q.Client.IP+" "+q.Client.Name+" "+q.Domain)].join(" ").toLowerCase().includes(term.trim().toLowerCase()));
 const current=visible.find(f=>f.id===selected)??visible[0];
 function save(p:Policy){
  apply(p);filter("All");search("");
  try{localStorage.setItem(policyKey,JSON.stringify(p));persist(true)}catch{persist(false)}
 }
 return <div className="det">
 <header><div><h2>DNS detections</h2><small>Last hour · on demand · no automated blocking</small></div>
 <div className="det-tools">{!!names?.length&&<select aria-label="Detection source" value={source} onChange={e=>pick(e.target.value)}>{names.map(n=><option key={n}>{n}</option>)}</select>}
 <button aria-expanded={editing} onClick={()=>edit(!editing)}>Rules ({ruleIds.length-policy.disabled.length}/{ruleIds.length})</button>
 <button className="primary" disabled={!source||(!batch&&!err)} onClick={()=>refresh(t=>t+1)}>Run again</button></div></header>
 {!saved&&<p role="status">Browser storage unavailable. Settings apply to this session only.</p>}
 {editing&&<RuleEditor value={policy} save={save} close={()=>edit(false)}/>}
 {err?<p role="alert">Could not read the Pi-hole query log. Check the source and retry.</p>:!batch||batch.name!==source?<p role="status">{names&&!names.length?"No enabled Pi-hole source found.":"Reading the Pi-hole sample…"}</p>:<>
 <div className="det-status">{batch.rows.length} of {batch.total} queries read · 24 h sample · {timeOf(batch.now)} · {policy.excluded.length} exclusions</div>
 {(!batch.complete||!batch.rows.some(q=>q.Time<batch.now-3600))&&<p role="status">Limited baseline. Newly observed domain checks are paused.</p>}
 {batch.auditError&&<p role="status">Block history unavailable. Post-block evidence may be incomplete.</p>}
 <div className="det-cols">
 <section className="card det-list">
 <div className="det-filters">{["All","High","Medium","Low"].map(l=><button key={l} aria-pressed={level===l} onClick={()=>filter(l)}>{l} {findings.filter(f=>l==="All"||l===f.level).length}</button>)}</div>
 <input type="search" placeholder="Search domain, device or rule" aria-label="Filter detections" value={term} onChange={e=>search(e.target.value)}/>
 {visible.map(f=><button key={f.id} className="det-item" data-rule={f.key} aria-pressed={f===current} onClick={()=>select(f.id)}>
 <span><b>{ruleLabels[f.key]}</b><span className={"det-tag "+f.level}>{f.level}</span></span>
 <span>{f.domain||f.ip}</span><small>{f.ip?f.rows[0]!.Client.Name||f.ip:new Set(f.rows.map(q=>q.Client.IP)).size+" clients"} · {f.rows.length} queries · {timeOf(f.rows[f.rows.length-1]!.Time)}</small>
 </button>)}
 {!visible.length&&<p>No detections match the current filters and rules.</p>}
 </section>
 {current&&<Evidence key={current.id} item={current} threshold={policy.limits[current.key]} now={batch.now} source={source}/>}
 </div></>}
 </div>;
}
