import { useMemo,useRef,useState } from "react";
import {download,layout,ports,tags,type Lab,type Planned} from "./blueprint";
const cut=(s:string,n:number)=>s.length<=n?s:s.slice(0,n-1)+"…";
const ink="#eef1f7",purple="#a49bff",muted="#a3adbe",green="#4ddbb0",blue="#72bfff";
type Sheet={title:string;rows:string[]};
function Band({sheets,width,y}:{sheets:Sheet[];width:number;y:number}){
 const w=(width-64)/3,h=bandHeight(sheets);
 return <g transform={"translate(20 "+y+")"}>{sheets.map((s,i)=><g key={s.title} transform={"translate("+i*(w+12)+" 0)"}>
 <rect width={w} height={h} rx="12" fill="#0e162a" stroke="#39486d"/>
 <text x="17" y="27" fill={purple} fontWeight="bold" fontSize="16">{s.title}</text>
 <path d={"M16 40 H"+(w-16)} stroke="#2f3c5a"/>
 {(s.rows.length?s.rows:["No data reported"]).map((text,j)=><text key={j} x="17" y={61+j*20} fontSize="12" fill={j===0?ink:muted} fontFamily="monospace" xmlSpace="preserve"><title>{text}</title>{cut(text,Math.floor((w-34)/7.4))}</text>)}</g>)}</g>
}
const bandHeight=(s:Sheet[])=>Math.max(1,...s.map(a=>a.rows.length))*20+63;
export function BlueprintView({lab,plans}:{lab:Lab;plans:Planned[]}){
 const [clients,setClients]=useState(false),[future,setFuture]=useState(true),[zoom,setZoom]=useState(false),[error,setError]=useState("");
 const ref=useRef<SVGSVGElement>(null);
 const graph=useMemo(()=>layout(lab,future?plans:[],clients),[clients,future,lab,plans]);
 const {nodes,boxes,width}=graph;
 const pad=(v:unknown,n:number)=>cut(String(v??"–"),n-1).padEnd(n);
 const head=[
 {title:"01   VLAN & IP plan",rows:["VLAN  NETWORK             GATEWAY          DHCP",...(lab.ip?.subnets??[]).map(n=>pad(n.vlan,6)+pad(n.cidr,20)+pad(n.gateway,17)+(n.pools?.map(p=>p.start+"–"+p.end).join(" ")||"–"))]},
 {title:"02   Trunks & ports",rows:["PORT           NATIVE  TAGGED          CONNECTION",...ports(lab.ip).filter(p=>p.up||p.peer_name||tags(p)).map(p=>pad(p.name,15)+pad(p.native,8)+pad(tags(p),16)+(p.peer_name||p.label||p.sw))]},
 {title:"03   Key addresses",rows:nodes.filter(n=>n.ip&&n.kind!=="client").map(b=>pad(b.name,25)+pad(b.ip,21)+(b.planned?"PLANNED":b.vlan?"VLAN "+b.vlan:""))}];
 const bottom=[
 {title:"04   Services & platforms",rows:lab.services.slice(0,10).map(s=>pad(s.check?.status,10)+pad(s.device_name,20)+s.name)},
 {title:"05   Segmentation · explicit rules",rows:(lab.soc?.network??[]).flatMap(n=>n.Rules??[]).slice(0,10).map(r=>r.From+" → "+r.To+"   "+r.Scope)},
 {title:"06   Status & legend",rows:["● Blue    Network / client","● Green   Compute / guest","┄ Dashed  Planned only","↓ Line    Primary connection · see Map for all paths",plans.length+" planned assets · "+lab.topo.links.length+" mapped links",...lab.missing.map(s=>s+" unavailable")]}];
 const top=bandHeight(head)+111,end=top+graph.height-28,height=end+bandHeight(bottom)+22;
 async function save(png:boolean){
  if(!ref.current)return;
  setError("");
  const raw=new XMLSerializer().serializeToString(ref.current),blob=new Blob([raw],{type:"image/svg+xml;charset=utf-8"});
  if(!png){download(blob,"SOCward-topology.svg");return}
  const url=URL.createObjectURL(blob);
  try{
   const img=new Image();img.src=url;await img.decode();
   const c=document.createElement("canvas"),ratio=Math.min(2,12000/width,12000/height,Math.sqrt(24000000/(height*width)));
   c.width=Math.floor(width*ratio);c.height=Math.floor(height*ratio);
   c.getContext("2d")!.drawImage(img,0,0,c.width,c.height);
   c.toBlob(b=>b?download(b,"SOCward-topology.png"):setError("Use SVG for this diagram."));
  }catch{setError("PNG unavailable. Use SVG instead.")}finally{URL.revokeObjectURL(url)}
 }
 return <><div className="lab-tools"><label><input type="checkbox" checked={clients} onChange={e=>setClients(e.target.checked)}/> Include clients</label>
 <label><input type="checkbox" checked={future} onChange={e=>setFuture(e.target.checked)}/> Include planned</label>
 <button onClick={()=>setZoom(!zoom)}>{zoom?"Fit width":"Actual size"}</button>
 <button onClick={()=>save(false)}>Download SVG</button><button className="primary" onClick={()=>save(true)}>Download PNG</button></div>
 <p className="muted small">Private export with IP addresses and hostnames. Primary paths are drawn once. The service and rule panels show up to ten rows each. Use Documentation for the full tables.</p>
 {error&&<p role="alert">{error}</p>}
 <div className={"lab-preview"+(zoom?" actual":"")}><svg ref={ref} xmlns="http://www.w3.org/2000/svg" width={width} height={height} viewBox={"0 0 "+width+" "+height} fontFamily="Arial, Helvetica, sans-serif" role="img" aria-label="Home lab topology">
 <rect width={width} height={height} fill="#070b17"/>
 <text x="22" y="40" fontSize="24" fontWeight="bold" fill={ink}>SOCward<tspan fill={purple}>.</tspan><tspan dx="18" fontWeight="normal" fontSize="18">Network architecture</tspan></text>
 <text x={width-24} textAnchor="end" y="38" fill={muted} fontSize="14">{nodes.length} nodes  /  {lab.topo.last_cycle||"No scan timestamp"}</text>
 <Band sheets={head} width={width} y={64}/>
 <g transform={"translate(0 "+top+")"}>
 {nodes.map(b=>{const a=boxes.get(b.parent);if(!a)return null;
 return <g key={b.id}><path d={"M"+(a.x+105)+" "+(a.y+94)+" V"+(b.y-55)+" H"+(b.x+105)+" V"+b.y} fill="none" stroke={b.planned?purple:"#8297bd"} strokeDasharray={b.planned?"6 5":undefined} strokeWidth="1.5"/>
 {b.via&&<><rect x={b.x+23} y={b.y-41} rx="6" width="164" height="24" fill="#121c33" stroke="#344664"/><text x={b.x+105} y={b.y-25} textAnchor="middle" fill={ink} fontSize="12">{cut(b.via,23)}</text></>}</g>})}
 {nodes.map(b=>{const color=b.planned?purple:["server","nas","vm","lxc","container"].includes(b.kind)?green:blue;
 return <g key={b.id} transform={"translate("+b.x+" "+b.y+")"}><title>{[b.name,b.ip,b.detail,b.vlan].join(" · ")}</title>
 <rect width="210" height="94" fill={b.planned?"#19182d":"#0e192c"} rx="12" stroke={color} strokeWidth="1.6" strokeDasharray={b.planned?"6 5":undefined}/>
 <text x="14" y="21" fontSize="11" fill={color} fontWeight="bold">{cut(b.kind.toUpperCase(),15)}</text>
 <text x="197" y="21" fontSize="11" textAnchor="end" fill={b.state==="down"?"#ff8b93":color}>{b.state.toUpperCase()}</text>
 <text x="14" y="44" fontSize="15" fontWeight="bold" fill={ink}>{cut(b.name,22)}</text>
 <text x="14" y="63" fontSize="13" fill={ink}>{cut(b.ip||b.detail||"—",26)}</text>
 <text x="14" y="81" fontSize="12" fill={muted}>{cut(b.vlan?"VLAN "+b.vlan:b.ip?b.detail:"",29)}</text></g>})}</g>
 <Band sheets={bottom} width={width} y={end}/></svg></div></>
}
