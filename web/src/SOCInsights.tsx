import {IssueFeed,type ActivityEvent} from "./IssueFeed";
import {Icon} from "./Icons";
import type {Snapshot} from "./SOCPage";
import {freshAt} from "./evidence";
import {healthSummary,nearest,timeline} from "./dashboardModel";
import { useId, useState } from "react";
import type { HealthDTO } from "./api";

type Point={At:number;Value:number};
type Sensor={At:number;Running?:boolean;Drops?:number;Packets?:number;LogBytes?:number;Alerts?:number;Findings?:number;Levels?:Record<string,number>;Error?:string};
export type Insights={series?:Record<string,Point[]>;days?:Record<string,number>;feed?:ActivityEvent[];ids?:Sensor;index?:Sensor;channels?:string[];waiting?:number;last?:number};
export const local=(ts:number|string)=>new Date(typeof ts==="number"?ts*1000:ts).toLocaleString("en-GB");
const num=(n?:number)=>n==null?"—":n.toLocaleString("en-GB");
const recent=(at?:number)=>freshAt(at,Date.now()/1000);
const diskKey=(d:HealthDTO)=>"disk/"+d.device_id+"/"+d.name;

export function OperationalScore({s,guests,agents,disks,manager}:{s:Insights;guests:boolean[];agents:boolean[];disks:HealthDTO[];manager:boolean}){
 const ids=recent(s.ids?.At)?s.ids:undefined;
 const fs=disks.map(d=>d.used_pct!=null&&freshAt(Date.parse(d.read_at)/1000,Date.now()/1000,2100)?d.used_pct<80:null);
 const {score,passing,measured,expected}=healthSummary([...guests,...agents,manager,...fs,ids?.Running??null]);
 return <section className="sw-score"><small><Icon name="clock" size={14}/>SOC health</small>
 <strong style={{color:score===100?"#38bfaf":"#efbd59"}}>{score===null?"Partial":score+" / 100"}</strong>
 <div>Coverage · {measured} of {expected} checks</div>
 {ids?.Running==null&&<p role="status">Suricata unavailable or stale</p>}
 {fs.includes(null)&&<p role="status">Missing disk readings · {fs.filter(x=>x===null).length}</p>}
 <details><summary>{passing} of {measured} measured checks passed</summary>
 Includes listed guests, agents, the Wazuh API, listed file systems below 80% usage and Suricata.
 Coverage is based on the current inventory. A missing sensor or stale disk pauses the score.</details>
 {!recent(s.last)&&<p role="alert">The background check is missing or out of date.</p>}
 </section>
}

export function Overview({s,disks,agents}:{s:Snapshot;disks:HealthDTO[];agents?:number}){
 const ids=recent(s.ids?.At)?s.ids:undefined;
 const ix=recent(s.index?.At)?s.index:undefined;
 const fs=disks.filter(d=>d.used_pct!=null && Date.now()-Date.parse(d.read_at)<2100000);
 const old=s.series?.logs?.find(p=>p.At>Date.now()/1000-86400);
 const delta=old && ids?.LogBytes!=null && ids.At-old.At>82800?(ids.LogBytes-old.Value)/1073741824:null;
 return <>
 <div className="soc-grid sw-sensors">
 <section className="card">
   <h3>Suricata <a href="#/security?tab=Alerts%20%26%20findings">Alerts &amp; findings →</a></h3>
   <div className="sw-reading"><b>{ids?.RulesLoaded==null?"Rules unavailable":num(ids.RulesLoaded)+" rules loaded"}</b>
   <span className={ids?.Running?"good":"muted"}>{ids?.Running==null?"Unknown":ids.Running?"Running":"Stopped"}</span></div>
   <small>{ids?.RulesFailed!=null&&num(ids.RulesFailed)+" failed · "}{ids?local(ids.At):"No recent sample"}</small>
   {(!ids || ids.Error) && <p className="small"><a href="#/sources/suricata">Check Suricata in Integrations →</a></p>}
   <hr/>
 <div>Kernel drops <b>{num(ids?.Drops)}</b> · packets <b>{num(ids?.Packets)}</b></div>
 <small>Counters since startup · logs {ids?.LogBytes==null?"—":(ids.LogBytes/1073741824).toFixed(2)+" GiB"}{delta!=null?" · "+(delta>=0?"+":"")+delta.toFixed(2)+" GiB/day":""}</small>
 {ids?.Error&&<p>{ids.Error}</p>}</section>
 <section className="card">
   <h3>Wazuh · last 24 hours <a href="#/security?tab=Investigate">View evidence →</a></h3>
   <div className="sw-reading"><b>{num(ix?.Alerts)} {ix?.Alerts===1?"alert":"alerts"} · {num(ix?.Findings)} {ix?.Findings===1?"rule finding":"rule findings"}</b></div>
 {Object.entries(ix?.Levels??{}).map(([k,v])=><span className="soc-tag" key={k}>{k} {num(v)}</span>)}
 <small>{ix?.Error|| (ix?local(ix.At):"No recent indexer sample")}</small>{(!ix || ix.Error) && <p className="small"><a href="#/sources/wazuh">Check the indexer in Integrations →</a></p>}<hr/>
   <div className="sw-reading"><b>{agents==null?"Active agents unknown":agents+(agents===1?" active agent":" active agents")}</b><a href="#/security?tab=Agents">Coverage →</a></div>
   <small>Wazuh manager</small>
   {agents==null && <p className="small">No current agent list. <a href="#/sources/wazuh-manager">Check manager setup in Integrations →</a></p>}</section>
 </div>
 {fs.filter(d=>d.used_pct!>=80).map(d=><div role="alert" key={diskKey(d)} className="soc-warning">{d.used_pct!>=90?"Critical":"Warning"} · {d.device_name} {d.name} · {d.used_pct!.toFixed(1)} %</div>)}
 </>
}
export function Plot({points,label,hours,temperature=false}:{points:Point[];label:string;hours:number;temperature?:boolean}){
 const fillId=useId();
 const [chosen,set]=useState<{at:number;hours:number;locked:boolean}>();
 const end=Date.now()/1000,span=hours*3600,start=end-span;
 const p=timeline(points,end,hours);
 if(p.length===1)return <small>{label} · {p[0]!.Value}{temperature?" °C":"%"} · {local(p[0]!.At)} · one sample</small>;
 if(!p.length)return <small className="sw-collecting">{label} · collecting samples</small>;
 const peak=p.reduce((best,v)=>v.Value>best.Value?v:best);
 const low=temperature?Math.min(0,...p.map(x=>x.Value)):0;
 const high=Math.max(100,peak.Value);
 const x=(v:Point)=>(v.At-start)/span*300;
 const y=(v:Point)=>49-46*(v.Value-low)/(high-low);
 const line=p.map((v,i)=>(i===0||v.At-p[i-1]!.At>2100?"M":"L")+x(v).toFixed(2)+","+y(v).toFixed(2)).join(" ");
 // Close each contiguous run separately so gaps in telemetry stay empty.
 const area=line.split("M").slice(1).map(run=>{
   const coords=run.split("L");
   return "M"+run+"L"+coords.at(-1)!.split(",")[0]+",49L"+coords[0]!.split(",")[0]+",49Z";
 }).join(" ");
 const idx=chosen?.hours===hours?p.findIndex(v=>v.At===chosen.at):-1;
 const index=idx<0?p.length-1:idx;
 const point=p[index]!;
 const fmt=(v:number)=>Number(v.toFixed(2))+(temperature?" °C":"%");
 const readout=fmt(point.Value)+" · "+local(point.At);
 function pick(el:SVGSVGElement,cx:number,locked:boolean){
   const b=el.getBoundingClientRect();
   if(!b.width)return;
   const at=p[nearest(p,start+(cx-b.left)/b.width*span)]!.At;
   set(old=>old?.at===at&&old.locked===locked&&old.hours===hours?old:{at,hours,locked});
 }
 return <div className="sw-plot" data-series={label}>
 <div><small>{label}</small><button type="button" aria-label={"Show "+label+" peak"} onClick={()=>set({at:peak.At,hours,locked:true})}>Peak {fmt(peak.Value)}</button></div>
 <output>{readout}</output>
 <svg viewBox="0 0 300 52" width="100%" role="slider" tabIndex={0} aria-label={label+" history"} aria-valuemin={0} aria-valuemax={p.length-1} aria-valuenow={index} aria-valuetext={readout}
 onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);e.currentTarget.focus();pick(e.currentTarget,e.clientX,true)}}
 onPointerMove={e=>{if(e.buttons||idx<0||!chosen?.locked)pick(e.currentTarget,e.clientX,!!e.buttons)}}
 onPointerLeave={()=>{if(!chosen?.locked)set(undefined)}}
 onBlur={()=>set(undefined)}
 onKeyDown={e=>{
   const offset:Record<string,number>={ArrowLeft:-1,ArrowRight:1,ArrowUp:1,ArrowDown:-1,Home:-index,End:p.length-1-index};
   if(e.key==="Escape"){set(undefined);return}
   const d=offset[e.key];if(d===undefined)return;
   e.preventDefault();set({at:p[Math.max(0,Math.min(p.length-1,index+d))]!.At,hours,locked:true});
 }}>
 <title>Move to inspect · press to pin · arrows to step · Escape to reset</title>
 <path d="M0 3H300 M0 26H300 M0 49H300" stroke="#8595ac38"/>
 <defs><linearGradient id={fillId} x1="0" x2="0" y1="0" y2="1">
 <stop stopColor="var(--chart-ink)" stopOpacity=".24"/><stop offset="1" stopColor="var(--chart-ink)" stopOpacity="0"/>
 </linearGradient></defs>
 <path d={area} fill={"url(#"+fillId+")"}/>
 <path d={line} stroke="var(--chart-ink)" strokeWidth="1.6" fill="none"/>
 <path d={"M"+x(point)+" 0v52"} stroke="currentColor" opacity=".45" strokeDasharray="2 2"/>
 <circle cx={x(point)} cy={y(point)} r="3" fill="var(--chart-ink)" stroke="var(--panel)"/></svg>
 <small>{local(p[0]!.At)} → {local(p[p.length-1]!.At)}</small></div>
}
export function History({s,id,fs}:{s:Insights;id:string;fs:HealthDTO[]}){
 const [hours,set]=useState(24);
 const root=fs.find(d=>d.name==="/");
 const days=root?s.days?.[diskKey(root)]:undefined;
 const lines=[["CPU","cpu/"+id],["RAM","ram/"+id],...fs.map(d=>[d.name,diskKey(d)])];
 return <>{root && <p><small>{days==null?"Root disk forecast needs at least 24 hours of growth":"Root disk full in about "+(days<1?"<1":Math.round(days))+" days"}</small></p>}
 <details><summary>History & forecast</summary>
 <select aria-label="Period" value={hours} onChange={e=>set(+e.target.value)}><option value="1">1 h</option><option value="24">24 h</option><option value="168">7 days</option></select>
 {lines.map(([label,k])=><div key={k}><Plot hours={hours} label={label!} points={s.series?.[k!]??[]}/>{s.days?.[k!]!=null && <small>About {Math.ceil(s.days[k!]!)} days left at the current rate</small>}</div>)}
 </details></>
}
export function Activity({s}:{s:Insights}){
 return <div className="soc-grid"><section className="card"><h2>Activity</h2>
 <IssueFeed rows={s.feed??[]}/></section>
 <section className="card"><h2>Notifications</h2>
 {["ntfy","discord","telegram"].map(k=><div key={k} className="soc-agent"><b>soc-{k}</b>{s.channels?.includes("soc-"+k)?"Configured":"Not configured"}</div>)}
 <p>Use the exact names above when adding destinations under <a href="#/alerts">Alerts</a>. Get notified when agents disconnect, the API fails, Suricata stops, disk usage reaches 80% or 90%, or a service recovers.</p>
 <small>Queue · {s.waiting??0} messages</small></section></div>
}
