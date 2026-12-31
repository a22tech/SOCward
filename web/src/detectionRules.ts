import {checkedRows} from "./dnsSample";
import type {Incident} from "./Operations";
import {blocked,matches,type Question} from "./piEvidence";

export const ruleLabels = {
 beacon:"Periodic DNS queries", retry:"Queries after blocking", alert:"Suricata correlation",
 shared:"Shared flagged domain", first:"Newly observed domain", burst:"High query volume", nx:"Excess NXDOMAIN"
} as const;
export type RuleId=keyof typeof ruleLabels;
export type Level="High"|"Medium"|"Low";
export const thresholds={
 beacon:[10,5,100,"queries per client and domain"],
 retry:[3,1,100,"queries after a confirmed block"],
 alert:[1,1,10,"matching alerts within ±5 min"],
 shared:[2,2,20,"clients querying a flagged domain"],
 first:[3,1,30,"queries for an unseen domain"],
 burst:[40,10,500,"queries per client in 5 min"],
 nx:[15,5,200,"NXDOMAIN replies per client in 5 min"]
} as const;
export const ruleIds=Object.keys(ruleLabels) as RuleId[];
export type Policy={limits:Record<RuleId,number>;disabled:RuleId[];excluded:string[]};
export function defaults():Policy{
 return {limits:Object.fromEntries(ruleIds.map(key=>[key,thresholds[key][0]])) as Record<RuleId,number>,disabled:[],excluded:[]};
}
export type AuditRow={Domain:string;At:string;Operation:string;Result:string};
export type Finding={id:string;key:RuleId;level:Level;domain:string;ip:string;rows:Question[];why:string;next:string;alerts:Incident[]};
export function cleanName(s:string){return s.trim().toLowerCase().replace(/\.$/,"")}
function group(rows:Question[],key:(q:Question)=>string){
 const map=new Map<string,Question[]>();
 for(const q of rows){const k=key(q);if(!map.has(k))map.set(k,[]);map.get(k)!.push(q)}
 return map;
}
function peak(rows:Question[]){
 let start=0,from=0,count=0;
 rows.forEach((q,i)=>{
  while(start<i&&q.Time-rows[start]!.Time>=300)start++;
  if(i-start+1>count){count=i-start+1;from=start}
 });
 return rows.slice(from,from+count);
}
export function evaluateDNS(input:Question[],alerts:Incident[],audit:AuditRow[],now:number,policy:Policy,complete=true){
 const limit=policy.limits,out:Finding[]=[];
 const excluded=new Set(policy.excluded.map(cleanName));
 const clean=checkedRows(input);
 complete=complete&&!clean.rejected&&!clean.duplicates;
 const eligible=clean.rows.filter(q=>q.Client.IP&&q.Domain&&q.Time<now+1&&q.Time>=now-86400&&!excluded.has(cleanName(q.Domain))&&!excluded.has(q.Client.IP))
 .map(q=>({...q,Domain:cleanName(q.Domain)})).sort((a,b)=>a.Time-b.Time);
 const recent=eligible.filter(q=>q.Time>=now-3600);
 const old=eligible.filter(q=>q.Time<now-3600);
 const known=new Set(old.map(q=>q.Domain));
 const changes=new Map<string,AuditRow>();
 for(const a of audit){
  const at=Date.parse(a.At)/1000,key=cleanName(a.Domain);
  if(!Number.isFinite(at)||at>now||!((a.Operation==="block"&&a.Result.startsWith("Exact deny rule confirmed."))||(a.Operation==="unblock"&&a.Result.startsWith("Exact rule removed."))))continue;
  if(!changes.has(key)||Date.parse(changes.get(key)!.At)<at*1000)changes.set(key,a);
 }
 function add(key:RuleId,level:Level,domain:string,ip:string,rows:Question[],why:string,next:string,linked:Incident[]=[]){
  if(rows.length&&!policy.disabled.includes(key))out.push({id:[key,ip,domain].join("/"),key,level,domain,ip,rows,why,next,alerts:linked});
 }
 const linkedByName=new Map<string,Set<Incident>>();
 for(const rows of group(recent,q=>q.Client.IP+"|"+q.Domain).values()){
  const {Domain:d,Client:{IP:ip}}=rows[0]!;
  const linked=new Set<Incident>();
  const correlated=rows.filter(q=>{const list=matches(q,alerts);list.forEach(e=>linked.add(e));return list.length>0});
  if(linked.size){
   if(!linkedByName.has(d))linkedByName.set(d,new Set());
   linked.forEach(e=>linkedByName.get(d)!.add(e));
  }
  if(linked.size>=limit.alert)add("alert","High",d,ip,correlated,
   linked.size+" distinct Suricata alert(s) match the client IP and DNS name or TLS SNI within five minutes.",
   "Compare the signature and alert time with the DNS reply. A query alone does not establish a connection.",[...linked]);
  const change=changes.get(d);
  if(change?.Operation==="block"){
   const after=rows.filter(q=>q.Time>Date.parse(change.At)/1000),denied=after.filter(q=>blocked(q.Status)).length;
   if(after.length>=limit.retry)add("retry",denied===after.length?"Medium":"High",d,ip,after,
    after.length+" queries after the confirmed block at "+new Date(change.At).toLocaleTimeString("en-GB")+". Pi-hole marked "+denied+" as blocked.",
    "Review the application retrying the lookup. Check group membership if replies are still forwarded.");
  }
  // Suppress A/AAAA pairs in the same second. A median makes the period robust to occasional gaps.
  const times=[...new Set(rows.map(q=>Math.floor(q.Time)))];
  if(times.length>=limit.beacon){
   const gaps=times.slice(1).map((t,i)=>t-times[i]!).sort((a,b)=>a-b);
   const period=gaps[Math.floor(gaps.length/2)]!;
   const stable=gaps.filter(n=>Math.abs(n-period)<=Math.max(1,period*.1)).length/gaps.length;
   if(period>=10&&period<=900&&stable>=.85)add("beacon",linked.size?"High":"Medium",d,ip,rows,
    times.length+" separate lookups at a median interval of "+period+" s. "+Math.round(stable*100)+"% of intervals fall within ±10%.",
    "Check for scheduled sync, telemetry or update jobs before treating periodic traffic as suspicious.",[...linked]);
  }
 }
 for(const [d,rows] of group(recent,q=>q.Domain)){
  const clients=new Set(rows.map(q=>q.Client.IP)),linked=linkedByName.get(d);
  if(linked&&clients.size>=limit.shared)add("shared","High",d,"",rows,
   clients.size+" clients queried a domain linked to a Suricata alert on at least one client.",
   "Verify each address against its DHCP lease. A match for one client does not implicate every client.",[...linked]);
  if(complete&&old.length&&!known.has(d)&&rows.length>=limit.first)add("first","Low",d,"",rows,
   rows.length+" queries in the last hour. The domain was absent from "+old.length+" earlier queries in the 24-hour sample.",
   "Check recent installs and updates. Absence from the sample does not establish the domain’s registration date.");
 }
 for(const [ip,rows] of group(recent,q=>q.Client.IP)){
  const busy=peak(rows);
  if(busy.length>=limit.burst)add("burst","Medium","",ip,busy,busy.length+" queries in a five-minute window across "+new Set(busy.map(q=>q.Domain)).size+" names.",
   "Compare with normal activity during startup, backups or software updates.");
  const misses=peak(rows.filter(q=>q.Reply.Type==="NXDOMAIN"&&!blocked(q.Status)&&q.Status!=="SPECIAL_DOMAIN"));
  if(misses.length>=limit.nx)add("nx","Medium","",ip,misses,misses.length+" NXDOMAIN replies within five minutes after excluding Pi-hole blocks and special domains.",
   "Look for incorrect search suffixes, stale configuration or repeated lookups for nonexistent names.");
 }
 const priority={High:0,Medium:1,Low:2};
 return out.sort((a,b)=>priority[a.level]-priority[b.level]||b.rows[b.rows.length-1]!.Time-a.rows[a.rows.length-1]!.Time);
}
