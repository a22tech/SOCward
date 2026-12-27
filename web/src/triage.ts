import type { Snapshot } from "./SOCPage";

export type Signal = {source:string; title:string; detail:string; at:number; priority:number; entities:string[]};
export function signals(s:Snapshot,now:number) {
 const rows:Signal[]=[];
 const fresh=(at?:number)=>!!at && at<=now+60 && now-at<180;
 if(fresh(s.ids?.At)) for(const e of s.ids?.Incidents??[]){
   rows.push({source:"Suricata",title:e.Signature,detail:e.Src+" → "+e.Dst+" · "+e.Category,
    at:Date.parse(e.Time.replace(/([+-]\d\d)(\d\d)$/,"$1:$2"))/1000,priority:e.Severity===1?1:e.Severity===2?2:3,entities:[e.Src,e.Dst]});
 }
 if(fresh(s.index?.At)) for(const f of s.index?.Events??[]){
   rows.push({source:"Wazuh",title:f.Title,detail:[f.Host,f.Level].filter(Boolean).join(" · "),
    at:Date.parse(f.Time)/1000,priority:/critical|high/i.test(f.Level)?1:2,entities:[f.Host]});
 }
 if(fresh(s.wazuh?.at)&&!s.wazuh?.error)for(const a of s.wazuh?.agents??[]){
   if(a.status!=="active")rows.push({source:"Wazuh",title:"Agent "+a.status,detail:a.name+" · current status",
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
