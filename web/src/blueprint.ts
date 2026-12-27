import type {Topology,DeviceDTO,IPAMReport,EventDTO,ConfigsReport,ServiceDTO,Rack} from "./api";
import type {Snapshot} from "./SOCPage";
export type Planned={ID:string;Name:string;Kind:string;IP:string;VLAN:string;Parent:string;Port:string;Details:string;X:number;Y:number};
export type Plan={Version:number;Items:Planned[]};
export type Lab={topo:Topology;devices:DeviceDTO[];ip?:IPAMReport;events:EventDTO[];configs?:ConfigsReport;services:ServiceDTO[];racks:Rack[];soc?:Snapshot;missing:string[]};
export type Box={id:string;name:string;kind:string;ip:string;state:string;via:string;vlan:string;parent:string;planned:boolean;x:number;y:number;detail:string};
export function blank():Planned{return {ID:"planned:"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2),Name:"",Kind:"Server",IP:"",VLAN:"",Parent:"",Port:"",Details:"",X:0,Y:0}}
export const ports=(ip?:IPAMReport)=>(ip?.switches??[]).flatMap(sw=>(sw.ports??[]).map(p=>({...p,sw:sw.name,swid:sw.id})));
export const tags=(p:{all?:boolean;tagged?:number[]})=>p.all?"all":p.tagged?.join(",")||"";
export function member(ip:IPAMReport|undefined,id:string){
 const vs=new Set<string>();
 for(const v of ip?.vlans??[])if(v.devices?.some(d=>d.id===id))vs.add(String(v.id));
 for(const n of ip?.subnets??[])if(n.vlan&&n.ips?.some(i=>i.devices?.some(d=>d.id===id)))vs.add(String(n.vlan));
 return [...vs].join(", ");
}
export function layout(l:Lab,plans:Planned[],clients=true){
 const boxes=new Map<string,Box>(),adj=new Map<string,{id:string;label:string}[]>();
 const link=(a:string,b:string,label:string)=>{const list=adj.get(a)??[];list.push({id:b,label});adj.set(a,list)};
 const base={via:"",parent:"",planned:false,x:0,y:0,detail:""};
 const rank=(k:string)=>["router","switch","server","nas","ap"].indexOf(k)<0?6:["router","switch","server","nas","ap"].indexOf(k);
 const visible=[...l.topo.nodes].sort((a,b)=>rank(a.kind)-rank(b.kind));
 for(const d of visible){
  if(!clients&&d.kind==="client"&&!plans.some(p=>p.Parent===d.id)&&!l.devices.some(g=>g.parent_id===d.id))continue;
  boxes.set(d.id,{...base,id:d.id,name:d.name||d.id,ip:d.mgmt_ip||"",kind:d.kind,state:d.no_data?"stale":d.status||"unknown",vlan:member(l.ip,d.id),detail:d.model_name||d.model||""});
 }
 for(const e of l.topo.links??[]){
  link(e.a.device_id,e.b.device_id,e.a.interface||e.b.interface);
  link(e.b.device_id,e.a.device_id,e.b.interface||e.a.interface);
 }
 for(const w of l.topo.wireless??[])link(w.ap_id,w.device_id,"Wi-Fi "+(w.band||""));
 const seen=new Set<string>();
 for(const root of boxes.values()){
  if(seen.has(root.id))continue;
  const queue=[root];seen.add(root.id);
  for(const node of queue)for(const edge of adj.get(node.id)??[]){
   const child=boxes.get(edge.id);if(!child||seen.has(edge.id))continue;
   seen.add(edge.id);child.parent=node.id;child.via=edge.label;queue.push(child);
  }
 }
 for(const g of l.devices)if(g.parent_id&&g.guest_kind&&!boxes.has(g.id))boxes.set(g.id,{...base,id:g.id,name:g.name,kind:g.guest_kind,state:g.status||"unknown",ip:g.mgmt_ip||"",vlan:member(l.ip,g.id),parent:g.parent_id,via:g.guest_id||"Guest"});
 for(const p of plans)boxes.set(p.ID,{...base,id:p.ID,name:p.Name,kind:p.Kind,ip:p.IP,state:"planned",parent:p.Parent,via:p.Port,vlan:p.VLAN,detail:p.Details,planned:true});
 const children=new Map<string,Box[]>();
 for(const b of boxes.values()){
  if(!boxes.has(b.parent))b.parent="";
  const group=children.get(b.parent)??[];group.push(b);children.set(b.parent,group);
 }
 let col=0,depth=0;
 const placed=new Set<string>();
 function place(b:Box,row:number){
  if(placed.has(b.id))return;
  placed.add(b.id);depth=Math.max(depth,row);
  const start=col;
  for(const c of children.get(b.id)??[])place(c,row+1);
  if(start===col)col++;
  b.x=28+(start+col-1)*119;b.y=row*175;
 }
 for(const root of children.get("")??[])place(root,0);
 for(const b of boxes.values())if(!placed.has(b.id)){b.parent="";place(b,0)}
 const width=Math.max(1500,col*238+30);
 for(const b of boxes.values())b.x+=(width-col*238-30)/2;
 return {nodes:[...boxes.values()],boxes,width,height:(depth+1)*175};
}

export function records(l:Lab,plans:Planned[]){
 const lines:string[]=[];
 function table(title:string,columns:string[],rows:(string|number|undefined)[][]){
  lines.push("## "+title,"",columns.join(" | "),columns.map(()=>"---").join(" | "),...rows.map(row=>row.map(x=>String(x??"").replaceAll("|","/").replace(/[<>\r\n]/g," ")).join(" | ")),"");
 }
 lines.push("# Home lab inventory","",new Date().toISOString(),"",l.missing.length?"Unavailable: "+l.missing.join(", "):"Snapshot of reporting sources",""); 
 table("Inventory",["Name","Type","Management IP","VLAN","State","Source"],l.devices.map(d=>[d.name,d.guest_kind||d.kind,d.mgmt_ip,member(l.ip,d.id),d.status,d.source]));
 table("VLAN and IP plan",["VLAN","Name","Network","Gateway","DHCP"],(l.ip?.subnets??[]).map(n=>[n.vlan,n.name,n.cidr,n.gateway,n.pools?.map(p=>p.start+" - "+p.end).join(", ")]));
 table("Addresses",["IP","Assignment","Device","Last seen"],[...(l.ip?.subnets??[]).flatMap(n=>n.ips??[]),...(l.ip?.outside??[])].map(i=>[i.ip,i.use,i.devices?.map(d=>d.name).join(", ")||i.lease?.hostname,i.last_seen]));
 table("Ports",["Switch","Port","Native","Tagged","Peer"],ports(l.ip).map(p=>[p.sw,p.name,p.native,tags(p),p.peer_name||p.label]));
 table("Cables",["From","Port","To","Port","Evidence"],(l.topo.links??[]).map(e=>[l.topo.nodes.find(d=>d.id===e.a.device_id)?.name,e.a.interface,l.topo.nodes.find(d=>d.id===e.b.device_id)?.name,e.b.interface,e.source]));
 table("Planned only",["Name","Role","IP","VLAN","Parent","Port","Notes"],plans.map(p=>[p.Name,p.Kind,p.IP,p.VLAN,plans.find(x=>x.ID===p.Parent)?.Name||l.topo.nodes.find(d=>d.id===p.Parent)?.name||p.Parent,p.Port,p.Details]));
 table("Services",["Host","Name","Port","State"],l.services.map(s=>[s.device_name,s.name,s.port,s.check?.status]));
 table("Rack positions",["Rack","Unit","Height","Equipment"],l.racks.flatMap(r=>(r.items??[]).map(i=>[r.name,i.position,i.height,i.label||i.model||i.kind])));
 table("Explicit firewall policy",["Router","From","To","Scope"],(l.soc?.network??[]).flatMap(n=>(n.Rules??[]).map(r=>[n.Name,r.From,r.To,r.Scope])));
 table("Configuration history",["Source","Name","Versions","Checked"],(l.configs?.configs??[]).map(c=>[c.source,c.name,c.versions,c.checked]));
 table("Recent events",["Date","Change"],l.events.map(e=>[e.ts,e.summary]));
 return lines.join("\n");
}
export function download(data:Blob,name:string){
 const url=URL.createObjectURL(data),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000)
}

export async function planRequest(body?:Plan):Promise<Plan>{
 const r=await fetch("/api/soc/plan",{cache:"no-store",...(body?{method:"PUT",headers:{"X-Lab-Action":"plan","Content-Type":"application/json"},body:JSON.stringify(body)}:{})});
 if(!r.ok)throw Error(r.status===409?"Plan changed in another tab. Reload before editing.":r.status===400?"Check the IP and parent. Circular connections are not allowed.":r.status===403?"Planning requires a password session.":"Plan unavailable ("+r.status+")");
 return r.json();
}
