import {useEffect,useState} from "react";
import "./issue-feed.css";

type Issue={ID:string;Source:string;Reason:string;Latest:string;Start:number;End:number;Changes:number};
export type ActivityEvent={At:number;Text:string;ID?:string;Issue?:Issue};
const when=(time:number)=>new Date(time*1000).toLocaleString("en-GB");
const selected=()=>new URLSearchParams(location.hash.split("?")[1]).get("issue");
const title=(name:string)=>name==="ids"?"Suricata · IDS sensor":name==="index"?"Wazuh · Indexer":name==="pve"?"Proxmox · Host sensor":name;
function advice(issue:Issue){
 if(issue.Source==="ids") return issue.Latest.includes("kernel_drops")
  ?"Check the timestamp and kernel_drops counter in /var/log/suricata/stats.log. Review the sensor journal around the first observation."
  :"Check /var/log/suricata/eve.json and the sensor journal for read or rotation errors.";
 if(issue.Source==="index")return "Check the Wazuh indexer connection, certificate and read permissions.";
 if(issue.Source==="pve")return "Check the Proxmox sensor journal and storage status.";
 if(issue.Source==="Suricata")return "Review the Suricata service log around the first observation.";
 return "Review the source in Integrations and test its connection.";
}

export function IssueFeed({rows}:{rows:ActivityEvent[]}){
 const [id,select]=useState(selected);
 useEffect(()=>{
  const update=()=>select(selected());
  window.addEventListener("hashchange",update);
  return ()=>window.removeEventListener("hashchange",update);
 },[]);
 const issue=rows.find(row=>row.Issue?.ID===id)?.Issue;
 const seconds=issue?Math.max(0,issue.End-issue.Start):0;
 return <>
  {id&&<section className="issue-panel" aria-live="polite">
   <div className="issue-head">
    <strong>{issue?title(issue.Source):"Event no longer in history"}</strong>
    <a href="#/security?tab=Activity">Close</a>
   </div>
   {issue&&<>
    <span className={issue.End?"issue-good":"issue-bad"}>{issue.End?"Recovered":"Open"}</span>
    <p className="issue-reason">{issue.Reason}</p>
    {issue.Changes>0&&<p>Last reported issue · {issue.Latest}</p>}
    <dl>{[["First observed",when(issue.Start)],["Recovered",issue.End?when(issue.End):"Pending"],
      ["Observed duration",issue.End?Math.floor(seconds/60)+"m "+seconds%60+"s":"Ongoing"]].map(([key,value])=>
       <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
    <strong>What to check</strong><p>{advice(issue)}</p>
    {["ids","pve","index"].includes(issue.Source)&&<code>journalctl -u socward-metrics.service</code>}
   </>}
  </section>}
  <div className="soc-scroll issue-list">{rows.slice(0,100).map((v,i)=>{
   const key=v.ID||i;
   if(!v.Issue)return <div key={key} className="soc-agent"><small>{when(v.At)}</small>{v.Text}</div>;
   return <a key={key} className="soc-agent" href={"#/security?tab=Activity&issue="+encodeURIComponent(v.Issue.ID)}
    data-selected={v.Issue.ID===id}>
    <small>{when(v.At)}</small><span>{v.Text} ›</span>
   </a>;
  })}{!rows.length&&"No events yet"}</div>
 </>;
}
