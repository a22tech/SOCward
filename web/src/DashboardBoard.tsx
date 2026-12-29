import {useEffect,useRef,useState,type ReactNode,type PointerEvent} from "react";
import {initialBoard,parseBoard,reorder,type BoardState} from "./dashboardModel";

export type Block={id:string; title:string; body:ReactNode; width?:number; app?:boolean; optional?:boolean};
export type HomeBlocks={keyName:string;edit:boolean;info:ReactNode;apps:(split:boolean)=>ReactNode;groups:Block[];compact:boolean;toggle:ReactNode};

export function DashboardBoard({home,blocks}:{home:HomeBlocks;blocks:Block[]}){
 const {keyName,edit}=home;
 const [prefs,setPrefs]=useState(()=>{
   try{return parseBoard(localStorage.getItem(keyName))}catch{return initialBoard()}
 });
 const [warning,warn]=useState(false);
 const [undo,setUndo]=useState<BoardState[]>([]);
 const [drag,setDrag]=useState<{id:string;target:string}>();
 const board=useRef<HTMLDivElement>(null);
 const active=useRef<{id:string;target:string;pointer:number;x:number;y:number}|undefined>(undefined);
 const frame=useRef(0);
 useEffect(()=>()=>{cancelAnimationFrame(frame.current)},[]);
 const split=prefs.widths["split"]===3;
 const all:Block[]=[...blocks,
   ...(home.info?[{id:"info",title:"Welcome & information",body:home.info,app:true}]:[]),
   {id:"apps",title:split?"Favorites & layout controls":"Applications & favorites",body:home.apps(split),app:true},
   ...(split?home.groups:[])];
 const byId=new Map(all.map(b=>[b.id,b]));
 const order=[...new Set([...prefs.order,...byId.keys()])];
 const hidden=all.filter(b=>!b.app&&prefs.hidden.includes(b.id));
 const visible=order.map(k=>byId.get(k)).filter((b):b is Block=>!!b&&!hidden.includes(b)&&(!home.compact||!!b.app||edit));
 const ids=visible.map(b=>b.id);
 function save(next:BoardState,back=false){
   setUndo(back?undo.slice(0,-1):[...undo.slice(-29),prefs]);
   setPrefs(next);
   try{localStorage.setItem(keyName,JSON.stringify(next));warn(false)}catch{warn(true)}
 }
 function move(id:string,to?:string){
   if(!to||id===to||!ids.includes(to)||!ids.includes(id))return;
   save({...prefs,order:reorder(order,ids,id,to)});
   requestAnimationFrame(()=>{
    const el=Array.from(board.current?.querySelectorAll<HTMLElement>("[data-board]")??[]).find(n=>n.dataset.board===id);
    el?.querySelector<HTMLButtonElement>(".board-grip")?.focus({preventScroll:true});
    el?.scrollIntoView({block:"nearest"});
   });
 }
 function start(e:PointerEvent<HTMLButtonElement>,id:string){
   if(e.button!==0||active.current)return;
   e.currentTarget.setPointerCapture(e.pointerId);
   active.current={id,target:id,x:e.clientX,y:e.clientY,pointer:e.pointerId};
   setDrag({id,target:id});
   function tick(){
     const p=active.current;
     const root=board.current;
     if(!root||!p)return;
     const scroller=root.closest(".page-body");
     if(scroller){
      const r=scroller.getBoundingClientRect();
      if(p.y<r.top+90)scroller.scrollTop-=10;
      else if(p.y>r.bottom-56)scroller.scrollTop+=10;
     }
     const el=document.elementFromPoint(p.x,p.y)?.closest<HTMLElement>("[data-board]");
     const target=el&&root.contains(el)?el.dataset.board??"":"";
     if(target!==p.target){p.target=target;setDrag({id,target})}
     frame.current=requestAnimationFrame(tick);
   }
   tick();
 }
 function end(e:PointerEvent<HTMLButtonElement>){
   const p=active.current;
   if(!p||e.pointerId!==p.pointer)return;
   cancelAnimationFrame(frame.current);active.current=undefined;setDrag(undefined);
   if(e.type==="pointerup"){
     const el=document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>("[data-board]");
     if(el&&board.current?.contains(el))move(p.id,el.dataset.board);
   }
 }
 return <>
 {edit?<div className="lab27-tools board-tools">
  <small>Drag panels or use the arrows. Panel positions save in this browser.</small>
  <button type="button" onClick={()=>save({...prefs,widths:{...prefs.widths,split:split?12:3}})}>{split?"Keep app groups together":"Move app groups separately"}</button>
  <button type="button" disabled={!undo.length} onClick={()=>save(undo[undo.length-1]!,true)}>Undo panel change</button>
  <button type="button" onClick={()=>save(initialBoard())}>Reset panels</button>
  {!!hidden.length&&<details><summary>Add hidden panels ({hidden.length})</summary><div className="lab27-tools">{hidden.map(b=><button type="button" key={b.id} onClick={()=>save({...prefs,hidden:prefs.hidden.filter(id=>id!==b.id)})}>+ {b.title}</button>)}</div></details>}
 </div>:home.toggle}
 {warning&&<p role="status">Panel changes are available only for this session.</p>}
 <div className={"sw-board"+(edit?" arranging":"")} ref={board}>
 {visible.map((b,i)=>{
  const width=prefs.widths[b.id]??b.width??12;
  return <div key={b.id} data-board={b.id} className={"board-block"+(b.app?" native":" lab27")+(drag?.id===b.id?" moving":drag?.target===b.id?" receiving":"")}
    style={{flexBasis:"calc("+width/12*100+"% - "+(1-width/12)*16+"px)"}}>
   {edit&&<div className="board-handle">
    <button className="board-grip" type="button" aria-label={"Move "+b.title} title="Drag or use arrow keys"
     onPointerDown={e=>start(e,b.id)} onPointerMove={e=>{const p=active.current;if(p&&p.pointer===e.pointerId){p.x=e.clientX;p.y=e.clientY}}}
     onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
     onKeyDown={e=>{if(["ArrowUp","ArrowLeft","ArrowRight","ArrowDown"].includes(e.key)){e.preventDefault();move(b.id,ids[i+(e.key==="ArrowLeft"||e.key==="ArrowUp"?-1:1)])}}}>⠿ {b.title}</button>
    <button type="button" aria-label={"Move "+b.title+" earlier"} disabled={!i} onClick={()=>move(b.id,ids[i-1])}>↑</button>
    <button type="button" aria-label={"Move "+b.title+" later"} disabled={i===ids.length-1} onClick={()=>move(b.id,ids[i+1])}>↓</button>
    <select aria-label={b.title+" width"} value={width} onChange={e=>save({...prefs,widths:{...prefs.widths,[b.id]:Number(e.target.value)}})}>{[3,4,6,12].map((w,n)=><option value={w} key={w}>{["¼","⅓","½","Full"][n]}</option>)}</select>
    {!b.app&&<button type="button" aria-label={"Hide "+b.title} onClick={()=>save({...prefs,hidden:[...prefs.hidden,b.id]})}>Hide</button>}
   </div>}
   <div className="board-body" inert={edit&&!b.app}>{b.body}</div>
  </div>
 })}
 </div>
 </>;
}
