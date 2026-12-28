export type Allocation={id:string;name:string;on:boolean;ram:number|null;cores:number|null;disk:number|null;used:number|null;planned?:boolean};
export function budget(rows:Allocation[],memory:number|null,reserve:number,available:number|null){
 const running=rows.filter(g=>g.on);
 const total=(items:Allocation[],key:"ram"|"cores"|"disk")=>items.some(g=>g[key]==null||!Number.isFinite(g[key])||g[key]!<=0)?null:items.reduce((n,g)=>n+g[key]!,0);
 const ram=total(running,"ram"),disk=total(rows.filter(g=>g.planned),"disk");
 return {ram,cores:total(running,"cores"),disk,
 spare:memory==null||ram==null||reserve<0||!Number.isFinite(reserve)?null:memory-reserve-ram,
 remaining:available==null||disk==null?null:available-disk,
 pressure:running.filter(g=>g.used!=null&&g.ram!=null&&g.ram<g.used)};
}
