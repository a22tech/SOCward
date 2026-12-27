import {useEffect,useState} from "react";
import {api,configTextURL,type Note,type ConfigInfo,type ConfigVersion} from "./api";
import type {Snapshot} from "./SOCPage";
import {BlueprintView} from "./BlueprintView";
import {download,member,planRequest,records,type Lab,type Plan} from "./blueprint";
import {local} from "./SOCInsights";
import "./labbook.css";

async function loadBook(plan?:Plan){
 const missing:string[]=[];
 async function read<T>(label:string,request:Promise<T>){
  try{return await request}catch{missing.push(label);return undefined}
 }
 const [topo,devices,ip,events,configs,services,racks,soc,plans,notes]=await Promise.all([
 api.topology(true),api.deviceList(),read("IPAM",api.ipam()),read("Timeline",api.events(200)),read("Configurations",api.configs()),read("Services",api.services("24h")),read("Racks",api.racks()),
 read("Sensors",fetch("/api/soc",{cache:"no-store"}).then(async r=>{if(!r.ok)throw Error();return (await r.json()) as Snapshot})),
 plan??read("Plans",planRequest()),read("Notes",api.notes())]);
 const lab:Lab={topo,devices,ip,events:events?.events??[],configs,services:services?.services??[],racks:racks?.racks??[],soc,missing};
 return {lab,plans:plans?.Items??[],notes:notes?.notes??[]}
}
type Data=Awaited<ReturnType<typeof loadBook>>;
const labels=["IP assignment","Change","Decision","Maintenance","Verification"];
function Journal({data,reload}:{data:Data;reload:()=>void}){
 const [kind,pick]=useState("Change"),[device,select]=useState(""),[address,ip]=useState(""),[was,old]=useState(""),[body,write]=useState(""),[title,name]=useState(""),[busy,set]=useState(false),[error,fail]=useState("");
 const d=data.lab.devices.find(x=>x.id===device);
 async function submit(){
 set(true);fail("");
 try{await api.addNote({kind:"note",subject:device?"device:"+device:"",title:"["+kind+"] "+title.trim(),body:[new Date().toISOString(),d&&"Asset: "+d.name,was&&"Previous: "+was,address&&"Address: "+address,d&&"Observed VLAN: "+(member(data.lab.ip,d.id)||"Unknown"),"",body.trim()].filter(v=>v!==undefined).join("\n")});
 write("");name("");old("");ip("");select("");reload()
 }catch(e){fail(String(e))}finally{set(false)}
 }
 return <form className="card" onSubmit={e=>{e.preventDefault();void submit()}}>
 <h3>Record a change</h3><div className="lab-fields">
 <label>Category<select value={kind} onChange={e=>pick(e.target.value)}>{labels.map(x=><option key={x}>{x}</option>)}</select></label>
 <label>Asset<select value={device} onChange={e=>{select(e.target.value);ip(data.lab.devices.find(a=>a.id===e.target.value)?.mgmt_ip||"")}}><option value="">Entire lab</option>{data.lab.devices.map(x=><option value={x.id} key={x.id}>{x.name}</option>)}</select></label>
 <label>Previous address / value<input maxLength={150} value={was} onChange={e=>old(e.target.value)}/></label>
 <label>Assigned IP / CIDR<input maxLength={100} value={address} onChange={e=>ip(e.target.value)}/></label>
 </div><label>Summary<input required maxLength={100} value={title} onChange={e=>name(e.target.value)}/></label>
 <label>What changed, why, verification and rollback<textarea required rows={4} maxLength={8000} value={body} onChange={e=>write(e.target.value)}/></label>
 <div className="lab-tools"><button className="primary" disabled={busy||!body.trim()||!title.trim()}>Save to Notes</button><small>Documentation only. Omit credentials.</small></div>{error&&<p role="alert">{error}</p>}</form>
}
type Revision={ts:string;source:string;name:string;text:string;url:string;key:string;before:string;after:string};
function Compare({row}:{row:Revision}){
 const [diff,set]=useState(""),[busy,wait]=useState(false);
 async function load(){
 wait(true);
 try{
 const d=await api.configDiff(row.key,row.after,row.before,2);
 set([row.before+" -> "+row.after,...(d.rows??[]).flatMap(x=>x.kind==="same"?["  "+(x.right?.text||x.left?.text||"")]:x.kind==="skip"?["..."]:[...(x.left?["- "+x.left.text]:[]),...(x.right?["+ "+x.right.text]:[])])].join("\n"))
 }catch{set("Version unavailable. Refresh and verify in Configs.")}finally{wait(false)}
 }
 return <details onToggle={e=>{if(e.currentTarget.open&&!diff&&!busy)void load()}}>
 <summary>Inspect masked changes</summary><pre className="lab-scroll">{diff||"Loading..."}</pre>
 <a href={configTextURL(row.key,row.before,true)} download>Download previous masked version</a>
 <p>Review the diff, restore secrets separately and validate the live configuration before manually reverting.</p></details>
}
function Timeline({data}:{data:Data}){
 const [q,set]=useState(""),[type,filter]=useState("");
 const [history,save]=useState<Revision[]>([]),[partial,flag]=useState(false);
 useEffect(()=>{
 let active=true;
 const configs=data.lab.configs?.configs??[];
 async function read(){
 const items:Revision[]=[];
 let incomplete=!data.lab.configs;
 for(const c of configs){
 if(!active)return;
 if(c.versions<2)continue;
 try{
 const v=[...((await api.configVersions(c.key)).versions??[])].sort((a,b)=>b.id-a.id);
 v.slice(0,-1).forEach((x,i)=>items.push({ts:x.at,source:"Revision",name:c.device_name||c.source,text:c.name+" +"+x.added+" / -"+x.removed+" "+x.hash.slice(0,10),url:"#/configs?key="+encodeURIComponent(c.key),key:c.key,before:v[i+1]!.hash,after:x.hash}))
 }catch{incomplete=true}
 }
 if(active){save(items);flag(incomplete)}
 }
 void read();return()=>{active=false}
 },[data]);
 const rows=[
 ...history,
 ...(data.lab.soc?.dnsAudit??[]).map(x=>({ts:x.At,source:"DNS",name:x.Operation+" "+x.Domain,text:x.User+" / "+x.Result,url:"#/configs"})),
 ...data.notes.map(n=>({ts:n.updated_at,source:"Notes",name:n.title,text:n.body||n.snippet||"",url:"#/notes/"+n.id})),
 ...data.lab.events.map(e=>({ts:e.ts,source:"Network",name:e.summary,text:e.kind,url:e.device_id?"#/device/"+e.device_id:"#/logs"})),
 ...(data.lab.soc?.drift??[]).map(d=>({ts:new Date(d.At*1000).toISOString(),source:"Configuration",name:d.Text,text:"Observed change",url:"#/configs"}))
 ].filter(x=>(!type||x.source===type)&&(x.name+" "+x.text+" "+x.ts).toLowerCase().includes(q.toLowerCase())).sort((a,b)=>Date.parse(b.ts)-Date.parse(a.ts));
 return <section className="card"><div className="lab-tools"><h3>Network timeline</h3><input type="search" aria-label="Filter timeline" placeholder="Search IP, host, date…" value={q} onChange={e=>set(e.target.value)}/><select aria-label="Event type" onChange={e=>filter(e.target.value)}><option value="">All changes</option><option>Network</option><option>Notes</option><option>Configuration</option><option>Revision</option><option>DNS</option></select>
 <button onClick={()=>download(new Blob([JSON.stringify(rows,null,2)],{type:"application/json"}),"SOCward-timeline.json")}>Export filtered records</button></div>
 <p className="muted small">Stockholm time. Revisions show when the collector observed a change. DNS rows record action requests and results. Network events are limited to the latest 200. Exports include private notes and addresses.</p>
 {partial&&<p>Some revision histories could not be loaded.</p>}
 <div className="lab-scroll">{rows.map((r,i)=><div className="lab-row" key={i}><small>{local(r.ts)} · {r.source}</small><a href={r.url}>{r.name}</a><div>{r.text.slice(0,200)}{"before" in r&&<Compare row={r as Revision}/>}</div></div>)}{!rows.length&&<p>No matching records.</p>}</div></section>
}
function Configuration({config}:{config:ConfigInfo}){
 const [versions,set]=useState<ConfigVersion[]>(),[err,fail]=useState(false);
 const url="#/configs?key="+encodeURIComponent(config.key);
 return <details onToggle={e=>{if(e.currentTarget.open&&!versions)void api.configVersions(config.key).then(r=>set(r.versions??[])).catch(()=>fail(true))}}>
 <summary>{config.device_name||config.source} · {config.name} · {config.versions} versions</summary>
 <div className="lab-tools"><a href={url}>Compare changes</a><a href={configTextURL(config.key,undefined,true)} download>Download current</a></div>
 {err&&<p>Version list unavailable</p>}{versions?.map(v=><div className="lab-row" key={v.id}><span>{local(v.at)}</span><span>+{v.added} / −{v.removed}</span><a href={configTextURL(config.key,v.hash,true)} download>Download version</a></div>)}</details>
}
function Archive({data}:{data:Data}){
 const [busy,set]=useState(false),[err,fail]=useState("");
 const configs=data.lab.configs?.configs??[];
 const observed=(data.lab.soc?.network??[]).map(n=>({source:n.Name,at:n.At,ports:(n.Ports??[]).map(p=>({name:p.Name,label:p.Label,speed:p.Speed})),rules:n.Rules}));
 const exportNetwork=()=>download(new Blob([JSON.stringify({observed,switches:data.lab.ip?.switches,vlans:data.lab.ip?.vlans},null,2)],{type:"application/json"}),"SOCward-network-state.json");
 async function archive(){
 set(true);fail("");try{
 const snapshots=[];for(const c of configs){
 const response=await fetch(configTextURL(c.key,c.hash),{cache:"no-store"});
 if(!response.ok||response.headers.get("content-type")?.includes("text/html"))throw Error("Read failed for "+c.name+". Refresh and retry.");
 snapshots.push({name:c.name,device:c.device_name,checked:c.checked,hash:c.hash,format:c.format,content:await response.text()})
 }
 download(new Blob([JSON.stringify({at:new Date(),snapshots},null,2)],{type:"application/json"}),"SOCward-masked-configs.json")
 }catch(e){fail(String(e))}finally{set(false)}
 }
 return <section className="card"><div className="lab-tools"><h3>Configuration backup</h3><button disabled={busy||!configs.length} onClick={archive}>{busy?"Collecting…":"Download masked set"}</button><button onClick={exportNetwork}>Export switch & firewall state</button><a href="#/configs">History & differences</a></div>
 <p>Only configurations supplied by connected sources are included. Keep exports private. Masked copies support review and reconstruction, not full restores. For other gear, attach sanitized exports to a device note.</p>
 {err&&<p role="alert">{err}</p>}{configs.map(c=><Configuration key={c.key} config={c}/>)}{!configs.length&&<small>No configuration versions reported.</small>}</section>
}
export function LabBook({section,plan}:{section:string;plan?:Plan}){
 const [data,set]=useState<Data>(),[err,fail]=useState(""),[revision,refresh]=useState(0),[busy,wait]=useState(false),[saved,show]=useState<Note>();
 const reload=()=>refresh(i=>i+1);
 useEffect(()=>{let alive=true;fail("");void loadBook(plan).then(v=>{if(alive)set(v)}).catch(e=>{if(alive)fail(String(e))});return()=>{alive=false}},[revision,plan]);
 if(!data)return <p>{err||"Building a snapshot from your map…"}</p>;
 const {lab,plans}=data;
 const text=()=>records(lab,plans);
 async function capture(){
 wait(true);fail("");
 try{const title="SOCward · Home lab inventory";
 const existing=data?.notes.find(n=>n.title===title&&!n.subject);
 const input={title,subject:"",kind:"note" as const,body:text()};
 const note=existing?await api.saveNote(existing.id,{...input,version:existing.version}):await api.addNote(input);
 show(note);reload()
 }catch(e){fail(String(e))}finally{wait(false)}
 }
 return <div className="lab-book">
 {err&&<p role="alert">{err}</p>}{lab.missing.length>0&&<p className="op-warn">Unavailable · {lab.missing.join(", ")}</p>}
 {section==="Topology"?<BlueprintView lab={lab} plans={plans}/>:<>
 <section className="card"><small className="sw-kicker">LAB RECORDS / PRIVATE</small><h2>Documentation</h2>
 <p>{lab.devices.length} assets · {lab.ip?.subnets?.length??"?"} subnets · {plans.length} planned · {lab.events.length} recent events</p>
 <div className="lab-tools"><button onClick={reload}>Refresh</button><button onClick={()=>download(new Blob([text()],{type:"text/markdown"}),"SOCward-inventory.md")}>Export Markdown</button>
 <button disabled={busy||lab.missing.includes("Notes")} onClick={capture}>Save inventory revision</button>
 <a href="#/notes">Notes & runbooks</a><a href="/api/notes/export.zip" download>Export notes</a><a href="#/recovery">Recovery plan</a></div>
 {saved&&<p><a href={"#/notes/"+saved.id}>Inventory revision {saved.version} saved</a></p>}
 <details><summary>Preview generated inventory</summary><pre className="lab-scroll">{text()}</pre></details>
 <small>Each capture updates the dedicated inventory note. Keep your own edits in separate notes. Downloads contain real addresses.</small></section>
 <div className="lab-split"><Journal data={data} reload={reload}/><Timeline data={data}/></div>
 <Archive data={data}/></>}
 </div>
}
