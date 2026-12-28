import {it,expect} from "vitest";
import {freshAt,uniqueName,capacityStats,securityChecks,usablePool,priority} from "./evidence";
import type { Snapshot } from "./SOCPage";
import type { HealthDTO } from "./api";

const now=1800000000;
it("rejects stale data, clock skew and ambiguous short names",()=>{
 expect(freshAt(now-181,now)).toBe(false);
 expect(freshAt(now+31,now)).toBe(false);
 expect(uniqueName(["lab.one","lab.two"],["lab"])).toBe(undefined);
 expect(uniqueName(["lab.one"],["lab","lab.two"])).toBe(undefined);
 expect(uniqueName(["lab.one"],["lab.two"])).toBe(undefined);
 expect(uniqueName(["lab.one","lab.two"],["LAB.TWO."])).toBe("lab.two");
 expect(uniqueName(["lab.one"],["lab"])).toBe("lab.one");
});
it("withholds the score when evidence is missing",()=>{
 const s:Snapshot={version:"test",enabled:false,guests:[],snapshotDays:7,idleMinutes:10,ids:{At:now,Running:true}};
 expect(securityChecks(s,now).score).toBe(null);
 expect(securityChecks(s,now).missing.length).toBe(4);
 s.ids={...s.ids!,RulesLoaded:30,RulesFailed:0};
 s.wazuh={at:now,agents:[{id:"1",name:"test",status:"active"}]};
 s.index={At:now,Vulns:{test:{critical:0}}};
 expect(securityChecks(s,now).score).toBe(100);
 s.index.Error="Partial";
 expect(securityChecks(s,now).score).toBe(null);
 s.index.Vulns={test:{critical:2}};
 expect(securityChecks(s,now).score).toBe(80);
});
it("uses nearest rank with enough continuous data",()=>{
 const pts=Array.from({length:100},(_,i)=>({At:now-(99-i)*800,Value:i+1}));
 expect(capacityStats(pts,now)).toEqual({p:95,max:100});
 expect(capacityStats(pts,now+901)).toBe(undefined);
 expect(capacityStats(pts.slice(1),now)).toBe(undefined);
});
it("requires a fresh active pool in the same cluster and node",()=>{
 const host={Cluster:"test",Node:"node"};
 const h:HealthDTO={device_id:"node",device_name:"node",name:"pool",source:"proxmox",
  summary:"",reasons:[],since:new Date(now*1000).toISOString(),kind:"storage",status:"ok",detail:{avail:100,active:true,cluster:"test",node:"node"},read_at:new Date(now*1000).toISOString()};
 expect(usablePool(h,host,now)).toBe(true);
 expect(usablePool(h,{...host,Cluster:"other"},now)).toBe(false);
 expect(usablePool(h,{...host,Node:"other"},now)).toBe(false);
 expect(usablePool({...h,status:"degraded"},host,now)).toBe(false);
 expect(usablePool(h,host,now+2200)).toBe(false);
});
it("preserves labels and differentiates numeric levels",()=>{
 expect(["3","7","12","15","critical","low",""].map(priority)).toEqual([3,2,1,1,1,3,2]);
});
