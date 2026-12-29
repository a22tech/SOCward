import {useState} from "react";
import type {Snapshot} from "./SOCPage";
import {lookupKind} from "./triage";

export function DNSControl({s,initial}:{s:Snapshot;initial:string}){
 const [domain,set]=useState(initial),[operation,choose]=useState("block"),[confirm,type]=useState(""),[busy,wait]=useState(false),[result,show]=useState("");
 const valid=lookupKind(domain)==="domain";
 const trusted=location.protocol==="https:"||(location.protocol==="http:"&&s.dnsLocal===true);
 async function apply(){
  if(!s.dnsEnabled||!trusted||busy||!valid||confirm!==domain)return;
  wait(true);show("");
  try{
   const r=await fetch("/api/soc/dns",{method:"POST",headers:{"X-Lab-Action":"dns","Content-Type":"application/json"},body:JSON.stringify({Domain:domain,Operation:operation,Confirm:confirm})});
   if(!r.ok)throw Error();
   const data=await r.json();
   show(operation+" / "+domain+" / "+data.Result+". Check the resolver and refresh Documentation.");
  }catch{show("Request failed or outcome unknown. Verify the router before retrying.")}
  finally{type("");wait(false);window.dispatchEvent(new Event("socward:dns-change"))}
 }
 return <details><summary>OpenWrt DNS controls &middot; {s.dnsEnabled?"Configured":"Disabled"}</summary>
 <p>Uses the configured dnsmasq resolver. A block covers this domain and all its subdomains. A restart can briefly interrupt DNS. Unblock only removes SOCward-managed entries.</p>
 {!s.dnsEnabled&&<p>Read-only mode. Configure the separate OpenWrt DNS account using deploy/DNS.md to enable changes.</p>}
 {s.dnsEnabled&&!trusted&&<p>Read-only on this connection. Use your local network or HTTPS to change DNS.</p>}
 <div className="lab-tools">
 <select aria-label="DNS action" disabled={busy} value={operation} onChange={ev=>{choose(ev.target.value);type("")}}><option value="block">Block</option><option value="unblock">Unblock</option></select>
 <input aria-label="DNS domain" maxLength={253} placeholder="Domain only" disabled={busy} value={domain} onChange={ev=>{set(ev.target.value.trim().toLowerCase());type("")}}/>
 </div>
 {valid&&<p>Rule <code>/{domain}/</code> &middot; {operation==="block"?"Add":"Remove"} on the configured router</p>}
 {s.dnsEnabled&&trusted&&valid&&<div className="lab-tools">
 <input aria-label="Confirm DNS domain" autoComplete="off" disabled={busy} placeholder="Retype the exact domain" value={confirm} onChange={ev=>type(ev.target.value)}/>
 <button disabled={busy||confirm!==domain} onClick={apply}>{busy?"Applying...":"Confirm "+operation}</button></div>}
 <p role="status">{result} {result&&<a href="#/security?tab=DNS%20controls">View DNS changes →</a>}</p></details>
}
