import {useEffect,useLayoutEffect,useRef,useState} from "react";
import {chooseSource,checkedRows} from "./dnsSample";
import type {Incident} from "./Operations";
import {blocked,matches,top,type Question} from "./piEvidence";
import {PiSummary,type ResolverSummary} from "./PiSummary";
import "./pi-security.css";

type Audit={At:string;Operation:string;Domain:string;User:string;Result:string};
type Report={probe:string;source:string;elapsed:number;write:boolean;audit:Audit[]|null;auditError:boolean;
 data:{Queries:Question[];RecordsFiltered:number;Rejected:number;Duplicates:number;WindowEnd:number;Partial:boolean;Blocking:string;
 Summary?:ResolverSummary}};
const endpoint="/api/soc/pihole";
const date=(t:number)=>new Date(t*1000).toLocaleString();

export function usePiSources(enabled=true){
 return useResolverList(enabled).names;
}

export function useResolverList(enabled=true){
 const [failed,fail]=useState(false),[turn,reload]=useState(0);
 const [names,set]=useState<string[]>();
 useEffect(()=>{
  if(!enabled)return;
  const a=new AbortController();
  fail(false);set(undefined);
  fetch(endpoint,{signal:a.signal,cache:"no-store"}).then(r=>{
    if(!r.ok)throw Error();
    return r.json();
  }).then(x=>{
    if(!Array.isArray(x)||!x.every(n=>typeof n==="string"&&n))throw Error();
    if(!a.signal.aborted)set(x);
  }).catch(()=>{if(!a.signal.aborted)fail(true)});
  return ()=>a.abort();
 },[enabled,turn]);
 return {names,failed,refresh:()=>reload(i=>i+1)};
}

function Response({report,domain,refresh}:{report:Report;domain:string;refresh:()=>void}){
 const [op,choose]=useState("block"),[confirm,type]=useState(""),[busy,wait]=useState(false),[message,show]=useState("");
 async function apply(){
  if(!domain||busy||confirm!==domain)return;
  wait(true);show("");
  try{
   const r=await fetch(endpoint+"?source="+encodeURIComponent(report.source),{method:"POST",
    headers:{"Content-Type":"application/json","X-Lab-Action":"dns"},
    body:JSON.stringify({Domain:domain,Operation:op,Confirm:confirm})});
   if(!r.ok)throw Error();
   show((await r.json()).Result);refresh();
  }catch{show("Unable to confirm outcome. Check Pi-hole before retrying.")}
  finally{type("");wait(false)}
 }
 return <div>
 {report.write?<details><summary>Manage exact deny rule · {report.source}</summary>
 {domain?<><p>Default group only. Removal requires an unchanged SOCward rule. Type <strong>{domain}</strong> to confirm.</p>
 <div className="pi-tools"><select aria-label="Operation" disabled={busy} value={op} onChange={e=>{choose(e.target.value);type("")}}>
 <option value="block">Block</option><option value="unblock">Unblock</option></select>
 <input aria-label="Confirm exact domain" autoComplete="off" disabled={busy} value={confirm} onChange={e=>type(e.target.value)}/>
 <button disabled={busy||confirm!==domain} onClick={apply}>{busy?"Applying…":"Apply to Pi-hole"}</button></div></>:<p>Search for one domain first.</p>}
 </details>:<small>Read only · Pi-hole actions require separate server configuration.</small>}
 <p role="status">{message}</p>
 </div>;
}

export function PiSecurity({incidents}:{incidents:Incident[]}){
 const {names,failed,refresh}=useResolverList();
 const params=new URLSearchParams(location.hash.split("?")[1]);
 const [source,pick]=useState(params.get("source")??""),[domain,setDomain]=useState(params.get("domain")??""),[client,setClient]=useState(params.get("client")??"");
 const [hours,windowSize]=useState(params.get("hours")==="1"?"1":"24"),[filter,setFilter]=useState({domain,client,hours,offset:0});
 const table=useRef<HTMLDivElement>(null);
 const [report,set]=useState<(Report & {offset:number})>();
 const offset=report?.offset??0;
 // Only reset the inner query log after the requested page has arrived.
 useLayoutEffect(()=>{
  if(table.current) table.current.scrollTop=0;
 },[offset]);
 const [error,fail]=useState(false),[reload,retry]=useState(0),[busy,wait]=useState(false);
 const active=chooseSource(names,source);
 useEffect(()=>{
  if(!active)return;
  const a=new AbortController();
  const q=new URLSearchParams({...filter,offset:String(filter.offset),source:active});
  fail(false);wait(true);
  fetch(endpoint+"?"+q,{signal:a.signal,cache:"no-store"}).then(r=>{if(!r.ok)throw Error();return r.json()})
   .then(x=>{if(x.source!==active||!Array.isArray(x.data?.Queries)||!Number.isFinite(x.data.WindowEnd))throw Error();
    const clean=checkedRows(x.data.Queries);
    if(!a.signal.aborted)set({...x,data:{...x.data,Queries:clean.rows,Rejected:x.data.Rejected+clean.rejected,Duplicates:x.data.Duplicates+clean.duplicates},offset:filter.offset})})
   .catch(()=>{if(!a.signal.aborted)fail(true)})
   .finally(()=>{if(!a.signal.aborted)wait(false)});
  return ()=>a.abort();
 },[active,filter,reload]);
 if(failed)return <p role="alert">Cannot list Pi-hole sources. <button onClick={refresh}>Retry</button></p>;
 if(!names)return <p role="status">Loading Pi-hole sources…</p>;
 if(!names.length)return <p>No enabled Pi-hole source. Check Integrations.</p>;
 if(!active)return <p role="alert">Requested resolver unavailable. Choose a source {names.map(n=><button key={n} onClick={()=>{set(undefined);pick(n)}}>{n}</button>)}</p>;
 function search(d:string,c:string,offset=0){
  const normalized=d.trim().toLowerCase().replace(/\.$/,"");
  setDomain(normalized);setClient(c.trim());set(undefined);setFilter({domain:normalized,client:c.trim(),hours,offset});
 }
 const data=report?.data,rows=data?.Queries??[],summary=data?.Summary;
 const ranks=[top(rows.map(q=>q.Domain)),top(rows.filter(q=>blocked(q.Status)).map(q=>q.Domain)),top(rows.map(q=>q.Client.IP))];
 const times=rows.map(q=>q.Time).sort((a,b)=>a-b);
 const since=report?.audit?.find(x=>x.Domain===filter.domain&&x.Result.startsWith("Exact "));
 const after=since?rows.filter(q=>q.Time>Date.parse(since.At)/1000):[];
 const end=data?.WindowEnd??0;
 const bins=Array<number>(24).fill(0);
 for(const q of rows){const pos=23-Math.max(0,Math.min(23,Math.floor((end-q.Time)/(+filter.hours*150))));if(pos>=0&&pos<24)bins[pos]=(bins[pos]??0)+1}
 return <section className="pi-sec">
 <div className="pi-tools"><h3>DNS investigation</h3>
 <select aria-label="Pi-hole source" value={active} onChange={e=>{set(undefined);pick(e.target.value);search(domain,client)}}>{names.map(n=><option key={n}>{n}</option>)}</select>
 <button onClick={()=>retry(x=>x+1)} disabled={busy}>Refresh</button></div>
 <form className="pi-tools" onSubmit={e=>{e.preventDefault();search(domain,client)}}>
 <input aria-label="Exact domain" placeholder="Exact domain" value={domain} onChange={e=>setDomain(e.target.value)}/>
 <input aria-label="Client IP" placeholder="Client IP" value={client} onChange={e=>setClient(e.target.value)}/>
 <select aria-label="Time range" value={hours} onChange={e=>windowSize(e.target.value)}>{[1,6,24,168,720].map(h=><option key={h} value={h}>{h>24?h/24+" days":h+" hours"}</option>)}</select>
 <button type="submit">Search</button><button type="button" onClick={()=>search("","")}>Clear filters</button></form>
 {!report&&busy&&<p role="status">Reading Pi-hole…</p>}{!report&&error&&<p role="alert">Query log unavailable. Check your filters and source permissions, then refresh.</p>}
 {report&&data&&<>
 <h4>Resolver overview · {data.Blocking||"blocking status unavailable"} · {report.elapsed} ms API fetch</h4>
 <p>{report.probe}</p>
 <PiSummary summary={data.Partial?undefined:summary}/>
 {(data.Rejected>0||data.Duplicates>0)&&<p role="status">Incomplete page · {data.Rejected} invalid · {data.Duplicates} duplicates removed</p>}
 <h4>Query log · {data.RecordsFiltered} matches · last {filter.hours} hours</h4>
 <small>Charts, rankings and evidence cover this page only ({rows.length} queries). Times are local. IP assignments can change.</small>
 {!!rows.length&&<>
 <div className="pi-bars" aria-label="Queries per interval, oldest to newest">{bins.map((n,i)=><span key={i} title={n+" queries · "+date(end-(24-i)*+filter.hours*150)} style={{height:Math.max(2,100*n/Math.max(...bins,1))+"%",opacity:n?1:0.2}}/>)}</div>
 <details><summary>Interval counts</summary><table><thead><tr><th>Starting at</th><th>Queries</th></tr></thead><tbody>{bins.map((n,i)=><tr key={i}><td>{date(end-(24-i)*+filter.hours*150)}</td><td>{n}</td></tr>)}</tbody></table></details>
 <div className="pi-grid">{ranks.map((rank,i)=><div key={i}><b>{["Top domains","Top blocked","Top clients"][i]}</b>
 {rank.map(([name,n])=><button key={name} onClick={()=>i===2?search("",name):search(name,"")}>{name} · {n}</button>)}{!rank.length&&<p>None</p>}</div>)}</div>
 {filter.domain&&<p>{filter.domain} · {new Set(rows.map(q=>q.Client.IP)).size} clients · {date(times[0]!)} – {date(times[times.length-1]!)}
 {times.length>1&&filter.client&&" · mean interval "+((times[times.length-1]!-times[0]!)/(times.length-1)).toFixed(1)+" s"}</p>}
 </>}
 {since&&<p>After {since.Operation} · {after.length} observed requests, {after.filter(q=>blocked(q.Status)).length} blocked by Pi-hole. {after.length===0?"Client outcome unverified.":"Other rules may contribute."}</p>}
 <small>Suricata matches require the same client IP and domain within five minutes. A query does not prove a connection.</small>
 <div ref={table} className="pi-table" aria-busy={busy} data-paged={offset>0||data.RecordsFiltered>100}><table><thead><tr>{["Time","Client","Domain","Type","Decision","Reply","Suricata"].map(k=><th key={k}>{k}</th>)}</tr></thead>
 <tbody>{rows.map((q,i)=><tr key={i}><td>{date(q.Time)}</td><td><button onClick={()=>search(filter.domain,q.Client.IP)}>{q.Client.Name||q.Client.IP}</button>{q.Client.Name&&<small>{q.Client.IP}</small>}</td>
 <td><button onClick={()=>search(q.Domain,"")}>{q.Domain}</button></td><td>{q.Type}</td><td className={blocked(q.Status)?"pi-warn":""}>{q.Status}</td><td>{q.Reply.Type}</td>
 <td>{matches(q,incidents).map((e,j)=><div key={j}>{e.Signature} · {e.Time}</div>)}</td></tr>)}</tbody></table></div>
 {!rows.length&&<p>No queries returned for these filters.</p>}
 <div className="pi-tools" aria-label="Query pages" role="group">
  <button type="button" disabled={busy||offset===0}
    onClick={()=>setFilter({...filter,offset:offset-100})}>Previous</button>
  <span aria-live="polite">Page {offset/100+1}</span>
  <button type="button" disabled={busy||offset+100>=data.RecordsFiltered||offset>=100000}
    onClick={()=>setFilter({...filter,offset:offset+100})}>Next</button>
  {busy&&<span role="status">Reading Pi-hole…</span>}
  {error&&<span role="alert">Could not load results. Showing the previous data. <button type="button" onClick={()=>retry(x=>x+1)}>Retry</button></span>}
 </div>
 <Response key={active+filter.domain} report={report} domain={filter.domain} refresh={()=>retry(x=>x+1)}/>
 {report.auditError&&<p role="alert">Pi-hole history unavailable. Changes disabled.</p>}
 <details><summary>Pi-hole change history ({report.audit?.length??0})</summary>
 {report.audit?.map((row,i)=><p key={i}>{new Date(row.At).toLocaleString()} · {row.User} · {row.Operation} <b>{row.Domain}</b> · {row.Result}</p>)}</details>
 </>}
 </section>;
}
