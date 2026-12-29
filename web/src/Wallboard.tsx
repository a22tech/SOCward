import {useCallback,useLayoutEffect,useRef,useState,type ReactNode} from "react";

// Keep the same mounted widgets, data subscriptions and order. Fit the actual
// content each time a new reading, layout or display size changes its bounds.
export function useWallboard(){
 const screen=useRef<HTMLDivElement>(null);
 const [active,set]=useState(false);
 const [windowed,fallback]=useState(false);
 const enter=()=>{
   const el=screen.current;
   if(!el)return;
   set(true);
   fallback(false);
   if(!document.fullscreenEnabled||!el.requestFullscreen){fallback(true);return}
   void el.requestFullscreen().catch(()=>fallback(true));
 };
 const exit=useCallback(()=>{
   set(false);
   if(document.fullscreenElement && document.fullscreenElement===screen.current)
     void document.exitFullscreen().catch(()=>{});
 },[]);
 useLayoutEffect(()=>{
   if(!active)return;
   const change=()=>{if(document.fullscreenElement!==screen.current)set(false)};
   const key=(e:KeyboardEvent)=>{if(e.key==="Escape")exit()};
   window.addEventListener("keydown",key);
   document.addEventListener("fullscreenchange",change);
   window.addEventListener("hashchange",exit);
   return ()=>{
     window.removeEventListener("keydown",key);
     document.removeEventListener("fullscreenchange",change);
     window.removeEventListener("hashchange",exit);
   };
 },[active,exit]);
 return {screen,active,windowed,enter,exit};
}

export function Wallboard({wall,children}:{wall:ReturnType<typeof useWallboard>;children:ReactNode}){
 const frame=useRef<HTMLDivElement>(null),canvas=useRef<HTMLDivElement>(null);
 const {screen,active,windowed,exit}=wall;
 useLayoutEffect(()=>{
   const box=frame.current,board=canvas.current;
   if(!active||!box||!board)return;
   let raf=0;
   function fit(){
     if(!box||!board||!box.clientWidth||!box.clientHeight)return;
     // Measure several responsive layouts and choose the largest readable scale.
     let best=0,width=0;
     for(const w of [box.clientWidth,1280,1536,1920,2560]){
       board.style.width=w+"px";
       const scale=Math.min(box.clientWidth/Math.max(w,board.scrollWidth),
                            box.clientHeight/Math.max(1,board.scrollHeight));
       if(scale>best){best=scale;width=w}
     }
     board.style.width=width+"px";
     board.style.transform="scale("+best+")";
     board.style.left=Math.max(0,(box.clientWidth-board.scrollWidth*best)/2)+"px";
     board.style.top=Math.max(0,(box.clientHeight-board.scrollHeight*best)/2)+"px";
   }
   const observer=new ResizeObserver(()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(fit)});
   observer.observe(box);observer.observe(board);fit();
   return ()=>{
     observer.disconnect();cancelAnimationFrame(raf);
     board.removeAttribute("style");
   };
 },[active]);
 return <div ref={screen} className={active?"wall-screen":"board-normal"}>
   <div className="wall-toolbar" hidden={!active}>
     <strong>SOCward · Dashboard</strong>
     {windowed&&<small>Fitted to window · Fullscreen unavailable</small>}
     <button type="button" onClick={exit}>Exit wallboard</button>
   </div>
   <div ref={frame} className="wall-frame"><div ref={canvas} className="wall-canvas">{children}</div></div>
 </div>;
}
