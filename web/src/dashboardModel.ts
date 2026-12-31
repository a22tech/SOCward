import type {Signal} from "./triage";

export type Reading = {At:number; Value:number};
export function timeline(points:Reading[], end:number, hours:number) {
  // Later readings supersede earlier values at the same instant.
  return Array.from(new Map(points.filter(p=>Number.isFinite(p.At)&&Number.isFinite(p.Value)&&p.At>=end-hours*3600&&p.At<=end)
    .map(p=>[p.At,p] as const)).values()).sort((a,b)=>a.At-b.At);
}
export function nearest(a:Reading[],time:number){
  if(!a.length)return -1;
  let lo=0,hi=a.length-1;
  while(lo<hi){
    const mid=(lo+hi)>>1;
    if(a[mid]!.At<time)lo=mid+1;else hi=mid;
  }
  return lo && time-a[lo-1]!.At<=a[lo]!.At-time ? lo-1 : lo;
}
export function groupedSignals(rows:Signal[]){
  const groups=new Map<string,Signal[]>();
  rows.forEach((r,i)=>{
    if(r.priority>2)return;
    const e=r.incident;
    const id=e?.SID&&e.Src&&e.Dst&&e.Proto ?
      JSON.stringify([r.source,r.title,r.priority,e.SID,e.Src,e.Dst,e.Proto,e.SNI,e.Query,e.Action]) : String(i);
    const group=groups.get(id);
    if(group)group.push(r);else groups.set(id,[r]);
  });
  return [...groups.values()];
}
export type BoardState={order:string[];hidden:string[];widths:Record<string,number>};
export function initialBoard():BoardState{return {order:[],hidden:["devices","posture","available","storage"],widths:{}}}
export function parseBoard(value:string|null):BoardState{
  try {
    const b=JSON.parse(value??"null");
    if(b && [b.order,b.hidden].every(a=>Array.isArray(a)&&a.every(x=>typeof x==="string")) &&
      b.widths && typeof b.widths==="object"&&!Array.isArray(b.widths)&&
      Object.values(b.widths).every(n=>typeof n==="number"&&[3,4,6,12].includes(n)))
      return {order:[...new Set<string>(b.order)],hidden:[...new Set<string>(b.hidden)],widths:b.widths};
  }catch{ /* Ignore damaged local preferences. */ }
  return initialBoard();
}
// Retain temporarily absent hosts and guests when another card moves.
export function reorder(order:string[],available:string[],from:string,to:string):string[]{
  const ids=[...new Set([...order,...available])];
  if(from===to||!available.includes(from)||!available.includes(to))return ids;
  const dst=ids.indexOf(to);
  ids.splice(ids.indexOf(from),1);
  ids.splice(dst,0,from);
  return ids;
}

export function healthSummary(tests:(boolean|null)[]){
  const passing=tests.filter(x=>x===true).length;
  const measured=tests.filter(x=>x!==null).length;
  return {passing,measured,expected:tests.length,
    score:measured===tests.length&&measured>0?Math.round(100*passing/measured):null};
}
