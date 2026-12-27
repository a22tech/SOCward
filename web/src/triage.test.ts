import {it,expect} from "vitest";
import {signals,matches} from "./triage";
import type {Snapshot} from "./SOCPage";
const t=1800000000;
const data:Snapshot={version:"test",enabled:false,guests:[],snapshotDays:7,idleMinutes:10,
 ids:{At:t,Incidents:[{Signature:"Unusual flow",Time:new Date(t*1000).toISOString(),Src:"192.0.2.1",Dst:"192.0.2.2",Category:"test",Severity:1}]},
 drift:[{At:t-1,Text:"Policy changed"}],feed:[{At:t-87000,Text:"expired"}]};
it("prioritizes alerts and filters by endpoint",()=>{
 const rows=signals(data,t);
 expect(rows.map(r=>r.source)).toEqual(["Suricata","Configuration"]);
 expect(matches(rows,"192.0.2.1","Suricata")).toHaveLength(1);
 expect(matches(rows,"flow","Configuration")).toHaveLength(0);
});
it("removes stale sensor samples",()=>expect(signals(data,t+181).map(r=>r.source)).toEqual(["Configuration"]));
