import {useEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {useReactFlow,ViewportPortal} from "@xyflow/react";
import {blank,planRequest,type Plan,type Planned} from "./blueprint";
import type {Topology} from "./api";
import {LabBook} from "./LabBook";
import "./labbook.css";

type Position={id:string;position:{x:number;y:number};measured?:{width?:number;height?:number}};
export type Mode="add"|"diagram"|"list"|"";
export function Planning({mode,open,t,nodes}:{mode:Mode;open:(m:Mode)=>void;t:Topology|null;nodes:Position[]}){
 const flow=useReactFlow(),[plan,set]=useState<Plan>(),[error,fail]=useState(""),[busy,setBusy]=useState(false),[draft,edit]=useState<Planned>(),[hidden,hide]=useState(false);
 const drag=useRef<{item:Planned;x:number;y:number}|undefined>(undefined),[moving,move]=useState<Planned>();
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{let active=true;planRequest().then(p=>{if(active&&Array.isArray(p?.Items))set(p)}).catch(e=>{if(active)fail(String(e))});return()=>{active=false}},[]);
 useEffect(()=>{if(mode==="add"&&!draft){
 const c=flow.screenToFlowPosition({x:window.innerWidth/2,y:window.innerHeight/2});
 edit({...blank(),X:Math.round(c.x)-108,Y:Math.round(c.y)-51})
 }else if(!mode)edit(undefined);
 if(mode&&!dialog.current?.open)dialog.current?.showModal()
 },[mode,draft,flow]);
 const list=plan?.Items??[];
 const close=()=>{edit(undefined);open("")};
 async function save(items:Planned[]){
 if(!plan||busy)return;
 setBusy(true);fail("");
 try{set(await planRequest({Version:plan.Version,Items:items}));hide(false);close()}catch(e){fail(String(e));if(!mode)open("list")}finally{setBusy(false)}
 }
 const replace=(p:Planned)=>save([...list.filter(i=>i.ID!==p.ID),p]);
 const select=(p:Planned)=>{edit(p);open("add")};
 const patch=(p:Partial<Planned>)=>edit(a=>a&&({...a,...p}));
 const fields=["Name","IP","VLAN","Port","Details"] as const;
 const conflict=draft?.IP&&(list.some(i=>i.ID!==draft.ID&&i.IP===draft.IP)||t?.nodes.some(n=>n.mgmt_ip===draft.IP));
 return <>
 {list.length>0&&<div className="lab-chip nopan nodrag"><button onClick={()=>open("list")}>{list.length} planned</button><button onClick={()=>hide(!hidden)}>{hidden?"Show":"Hide"}</button></div>}
 {!hidden&&<ViewportPortal>{list.map(item=>{
 const p=moving?.ID===item.ID?moving:item;
 const live=nodes.find(d=>d.id===p.Parent),parent=moving?.ID===p.Parent?moving:list.find(d=>d.ID===p.Parent);
 const a=parent?{x:parent.X+108,y:parent.Y+100}:live?{x:live.position.x+(live.measured?.width??200)/2,y:live.position.y+(live.measured?.height??90)}:null;
 return <div key={item.ID} style={{position:"absolute",left:0,top:0,pointerEvents:"none"}}>
 {a&&<svg width="1" height="1" style={{overflow:"visible",position:"absolute"}}><path d={"M"+a.x+" "+a.y+" V"+(a.y+p.Y)/2+" H"+(p.X+108)+" V"+p.Y} fill="none" stroke="#a49bff" strokeDasharray="7 5" strokeWidth="2"/></svg>}
 <div className="plan-node nodrag nopan" style={{left:p.X,top:p.Y,pointerEvents:"auto"}}>
 <div className="plan-grip" onPointerDown={e=>{if(busy||e.button!==0)return;e.stopPropagation();e.currentTarget.setPointerCapture(e.pointerId);drag.current={item,x:e.clientX,y:e.clientY}}}
 onPointerMove={e=>{const d=drag.current;if(d?.item.ID!==item.ID)return;move({...item,X:Math.round(d.item.X+(e.clientX-d.x)/flow.getZoom()),Y:Math.round(d.item.Y+(e.clientY-d.y)/flow.getZoom())})}}
 onPointerCancel={()=>{move(undefined);drag.current=undefined}}
 onPointerUp={()=>{if(drag.current?.item.ID===item.ID&&moving)void replace(moving);move(undefined);drag.current=undefined}}>⠿ PLANNED · {p.Kind}</div>
 <button onClick={()=>select(item)} title={p.Details||"Edit plan"}><b>{p.Name}</b><span>{[p.IP,p.VLAN&&"VLAN "+p.VLAN,p.Port].filter(Boolean).join(" · ")||"Edit details"}</span></button></div></div>
 })}</ViewportPortal>}
 {mode&&createPortal(<dialog className={"lab-dialog modal "+(mode==="diagram"?"wide":"")} ref={dialog} onCancel={e=>{e.preventDefault();if(!busy)close()}} onKeyDown={e=>e.stopPropagation()}>
 <div className="lab-tools"><h2>{mode==="diagram"?"Topology generator":mode==="list"?"Planned assets":"Plan a device"}</h2><button disabled={busy} onClick={close}>Close</button></div>
 {error&&<p role="alert">{error}</p>}
 {mode==="diagram"&&<LabBook section="Topology" plan={plan}/>}
 {mode==="list"&&<><div className="lab-tools"><button onClick={()=>{edit(undefined);open("add")}}>+ Plan device</button></div>
 {list.map(i=><div key={i.ID} className="lab-tools"><b>{i.Name}</b><span>{i.IP} {i.VLAN&&"VLAN "+i.VLAN}</span><button onClick={()=>{hide(false);void flow.setCenter(i.X+108,i.Y+50,{zoom:1,duration:300});close()}}>Locate</button><button onClick={()=>select(i)}>Edit</button></div>)}</>}
 {mode==="add"&&draft&&<form onSubmit={e=>{e.preventDefault();if(draft.Name.trim())void replace({...draft,Name:draft.Name.trim(),IP:draft.IP.trim()})}}>
 <p>These cards never trigger checks or reserve an address. Drag the dotted header to position a plan.</p>
 <div className="lab-fields">
 <label>Type<select value={draft.Kind} onChange={e=>patch({Kind:e.target.value})}>{["Server","VM","Container","Switch","Router","Access point","Client","NAS","Service","Internet","Bridge","SSID","Other"].map(k=><option key={k}>{k}</option>)}</select></label>
 <label>Connect to<select value={draft.Parent} onChange={e=>patch({Parent:e.target.value})}><option value="">No connection</option>{t?.nodes.map(n=><option value={n.id} key={n.id}>{n.name}</option>)}{list.filter(i=>i.ID!==draft.ID).map(i=><option value={i.ID} key={i.ID}>{i.Name} · planned</option>)}</select></label>
 {fields.map(k=><label key={k}>{k==="Port"?"Parent port / link":k}<input maxLength={k==="Details"?480:k==="VLAN"?30:60} required={k==="Name"} value={draft[k]} onChange={e=>patch({[k]:e.target.value})}/></label>)}</div>
 {conflict&&<p className="op-warn">This address also appears on the map or another plan.</p>}
 <div className="lab-tools"><button className="primary" disabled={!plan||busy||!draft.Name.trim()}>Save plan</button>
 {list.some(p=>p.ID===draft.ID)&&<button type="button" disabled={busy} onClick={()=>{if(confirm("Remove this plan and detach its planned children?"))void save(list.filter(p=>p.ID!==draft.ID).map(i=>i.Parent===draft.ID?{...i,Parent:""}:i))}}>Remove plan</button>}</div></form>}
 </dialog>,document.body)}
 </>
}
