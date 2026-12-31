import type {Incident} from "./Operations";

export type Question = {
  ID?:string; Time:number; Domain:string; Type:string; Status:string;
  Client:{IP:string;Name:string}; Reply:{Type:string};
};

export function blocked(status:string) {
  return /^(GRAVITY|DENYLIST|BLACKLIST|REGEX)(?:_CNAME)?$/.test(status);
}

export function matches(q:Question, incidents:Incident[]) {
  const name=q.Domain.toLowerCase().replace(/\.$/,"");
  if(!name || !q.Client.IP) return [];
  return incidents.filter(e => e.Src===q.Client.IP &&
    [e.Query,e.SNI].some(v=>v?.toLowerCase().replace(/\.$/,"")===name) &&
    Math.abs(Date.parse(e.Time)/1000-q.Time)<=300);
}

export function top(values:string[]) {
  const counts=new Map<string,number>();
  for(const v of values) counts.set(v,(counts.get(v)??0)+1);
  return [...counts].sort((a,b)=>b[1]-a[1]).slice(0,5);
}
