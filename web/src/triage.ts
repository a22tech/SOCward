import type { Snapshot } from "./SOCPage";

import type { Incident } from "./Operations";
export type Signal = {incident?:Incident;source:string; title:string; detail:string; at:number; priority:number; entities:string[]};
export function signals(s:Snapshot,now:number) {
 const rows:Signal[]=[];
 const fresh=(at?:number)=>!!at && at<=now+60 && now-at<180;
 if(fresh(s.ids?.At)) for(const e of s.ids?.Incidents??[]){
   rows.push({source:"Suricata",incident:e,title:e.Signature,detail:(e.SID?"SID "+e.SID+" / ":"")+e.Src+" → "+e.Dst+" · "+e.Category+(e.SNI?" / "+e.SNI:"")+(e.Query?" / DNS "+e.Query:""),
    at:Date.parse(e.Time.replace(/([+-]\d\d)(\d\d)$/,"$1:$2"))/1000,priority:e.Severity===1?1:e.Severity===2?2:3,entities:[e.Src,e.Dst]});
 }
 if(fresh(s.index?.At)) for(const kind of ["MonitorAlerts","Events"] as const)for(const f of s.index?.[kind]??[]){
   rows.push({source:kind==="Events"?"Wazuh finding":"Wazuh alert",title:f.Title==="Wazuh finding"?"Title unavailable / refresh index sensor":f.Title,detail:[f.Host,f.Level].filter(Boolean).join(" · "),
    at:Date.parse(f.Time)/1000,priority:/critical|high|^P1\b/i.test(f.Level)?1:/low|informational|^P[345]\b/i.test(f.Level)?3:2,entities:[f.Host]});
 }
 if(fresh(s.wazuh?.at)&&!s.wazuh?.error)for(const a of s.wazuh?.agents??[]){
   if(a.status!=="active")rows.push({source:"Wazuh agent",title:"Agent "+a.status,detail:a.name+" · current status",
    at:s.wazuh!.at,priority:2,entities:[a.name]});
 }
 for(const e of s.drift??[]) rows.push({source:"Configuration",title:e.Text,detail:"Observed change",at:e.At,priority:2,entities:[]});
 for(const e of s.feed??[]) rows.push({source:"Activity",title:e.Text,detail:"Lab activity",at:e.At,priority:3,entities:[]});
 return rows.filter(r=>Number.isFinite(r.at)&&r.at>=now-86400&&r.at<=now+60).sort((a,b)=>a.priority-b.priority||b.at-a.at);
}
export function matches(rows:Signal[],q:string,source:string){
 const key=q.toLowerCase().trim();
 return rows.filter(r=>(!source||r.source===source)&&[r.title,r.detail,r.source].join(" ").toLowerCase().includes(key));
}

// Only canonical public IPv4 or hostname candidates. Never forward a URL.
export function lookupKind(value:string){
 if(/^\d+\.\d+\.\d+\.\d+$/.test(value)){
  const parts=value.split(".").map(Number);
  if(parts.some(n=>n>255)||parts.join(".")!==value)return "";
  const [a=0,b=0,c=0]=parts;
  if(!a||a===10||a===127||a>=224||a===169&&b===254||a===172&&b>=16&&b<=31||
    a===100&&b>=64&&b<=127||a===192&&(b===168||b===0||b===88&&c===99)||
    a===198&&(b===18||b===19||b===51&&c===100)||a===203&&b===0&&c===113)return "";
  return "ip";
 }
 if(value.length>253||!/\.[a-z]{2,63}$/i.test(value)||
    /(^|\.)(local|internal|lan|home|localdomain|private|corp|intranet|arpa|invalid|localhost|test|example|onion|alt|example\.(org|com|net))$/i.test(value))return "";
 return value.split(".").every(x=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(x))?"domain":"";
}
