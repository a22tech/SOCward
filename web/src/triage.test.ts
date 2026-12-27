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

import {lookupKind} from "./triage";
it("limits lookups to hostname and public IPv4 candidates",()=>{
 for(const x of ["10.0.0.2","127.0.0.1","172.20.2.3","192.168.3.1","100.64.0.1","fd00::1","router.home.arpa","a.local","a.internal","https://site.org/path","user@site.org","site.org?token","0x7f.0.0.1","001.1.1.1"])expect(lookupKind(x)).toBe("");
 expect(lookupKind("www.cloudflare.com")).toBe("domain");
 expect(lookupKind("1.1.1.1")).toBe("ip");
});

it("separates monitor alerts, rule findings and agents",()=>{
 const sample={Time:new Date(t*1000).toISOString(),Host:"node",Title:"Test",Level:"high"};
 const rows=signals({...data,index:{At:t,MonitorAlerts:[sample],Events:[sample]}},t);
 expect(matches(rows,"","Wazuh alert")).toHaveLength(1);
 expect(matches(rows,"","Wazuh finding")).toHaveLength(1);
});

import {makeSectionReturn} from "./route";
it("limits return navigation to a single Command center content link",()=>{
 const nav=makeSectionReturn();
 nav.follow("#/configs","Network");
 nav.arrive("#/configs");
 expect(nav.label()).toBe("Network");
 nav.arrive("#/settings");
 expect(nav.label()).toBeUndefined();
 nav.arrive("#/configs");
 expect(nav.label()).toBeUndefined();
 nav.follow("#/ipam/vlans","Network");
 nav.arrive("#/ipam/vlans");
 expect(nav.label()).toBe("Network");
 nav.arrive("#/soc?tab=Network");
 expect(nav.label()).toBeUndefined();
 nav.arrive("#/floors");
 expect(nav.label()).toBeUndefined();
});
