import type {Question} from "./piEvidence";
import type {AuditRow} from "./detectionRules";

export function validQuestion(q:Question):boolean {
 return !!q && Number.isFinite(q.Time) && q.Time>0 && typeof q.Domain==="string" &&
   q.Domain.trim().length>0 && q.Domain.length<=253 && typeof q.Client?.IP==="string" &&
   !!q.Client.IP && typeof q.Client.Name==="string" && typeof q.Reply?.Type==="string" &&
   typeof q.Status==="string" && typeof q.Type==="string" && (q.ID==null||typeof q.ID==="string");
}

export function checkedRows(input:Question[]){
 const seen=new Set<string>();
 let duplicates=0,rejected=0;
 const rows=input.filter(q=>{
   if(!validQuestion(q)){rejected++;return false}
   if(q.ID){
     if(seen.has(q.ID)){duplicates++;return false}
     seen.add(q.ID);
   }
   return true;
 });
 return {rows,duplicates,rejected};
}

export type Batch={name:string;now:number;rows:Question[];total:number;audit:AuditRow[];
 complete:boolean;auditError:boolean;duplicates:number;rejected:number};

export function readSample(name:string,x:{source:string;data:{Queries:Question[];WindowEnd:number;
 RecordsFiltered:number;Duplicates:number;Rejected:number};audit?:AuditRow[];auditError?:boolean}):Batch{
 const d=x.data;
 if(x.source!==name||!Array.isArray(d?.Queries)||d.Queries.length>1000||
    !Number.isSafeInteger(d.WindowEnd)||d.WindowEnd<=0||
    ![d.RecordsFiltered,d.Rejected,d.Duplicates].every(n=>Number.isSafeInteger(n)&&n>=0))
   throw Error("Invalid DNS sample");
 const clean=checkedRows(d.Queries);
 const rows=clean.rows.filter(q=>q.Time>=d.WindowEnd-86400&&q.Time<d.WindowEnd+1);
 const rejected=d.Rejected+clean.rejected+clean.rows.length-rows.length;
 const duplicates=d.Duplicates+clean.duplicates;
 const audit=(x.audit??[]).filter(a=>a&&[a.Operation,a.Domain,a.Result,a.At].every(v=>typeof v==="string"));
 return {name,now:d.WindowEnd,rows,total:d.RecordsFiltered,audit,
   auditError:!!x.auditError||audit.length!==(x.audit?.length??0),duplicates,rejected,
   complete:!duplicates&&!rejected&&rows.length===d.RecordsFiltered};
}

export function chooseSource(names:string[]|undefined, requested:string){
 return requested ? (names?.includes(requested)?requested:"") : (names?.[0]??"");
}
export function policyKey(user:string){
 return "socward.local.dns.rules.v2."+encodeURIComponent(user);
}
