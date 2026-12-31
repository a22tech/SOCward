import {it,expect} from "vitest";
import {healthSummary,groupedSignals,nearest,timeline,parseBoard,reorder} from "./dashboardModel";
import type {Signal} from "./triage";

it("returns real samples across uneven intervals and sharp peaks",()=>{
 const points=timeline([{At:200,Value:42},{At:109,Value:84.6},{At:100,Value:40},{At:201,Value:9},{At:180,Value:NaN}],200,1);
 expect(points.length).toBe(3);
 expect(nearest(points,-2)).toBe(0);
 expect(points[nearest(points,120)]).toEqual({At:109,Value:84.6});
 expect(nearest(points,800)).toBe(2);
 expect(nearest([],0)).toBe(-1);
});
it("groups only like IDS signals, keeping evidence and different sources separate",()=>{
 const r:Signal={title:"ICMP",source:"Suricata",priority:2,at:1,detail:"",entities:[],incident:{
   SID:"1",Src:"a",Dst:"b",Proto:"ICMP",Severity:2,Time:"",Category:"",Signature:"ICMP"}};
 const g=groupedSignals([r,{...r,at:2},{...r,source:"Wazuh finding"},{...r,incident:{...r.incident!,Dst:"c"}},{...r,priority:3}]);
 expect(g.map(x=>x.length)).toEqual([2,1,1]);
 expect(g[0]?.[1]?.at).toBe(2);
});
it("retains a missing VM and adds new panels without losing local order",()=>{
 expect(reorder(["host","missing","app"],["host","app","new"],"app","host")).toEqual(["app","host","missing","new"]);
 expect(parseBoard("{").order).toEqual([]);
 expect(parseBoard('{"order":["app","app"],"hidden":[],"widths":{"app":6}}').order).toEqual(["app"]);
 expect(parseBoard('{"order":["app"],"hidden":[],"widths":{"app":-8}}').order).toEqual([]);
});

it("pauses scoring when a failing sensor stops reporting",()=>{
 expect(healthSummary([true,true,true,false]).score).toBe(75);
 expect(healthSummary([true,true,true,null])).toEqual({passing:3,measured:3,expected:4,score:null});
 expect(timeline([{At:1,Value:3},{At:1,Value:8}],1,1)).toEqual([{At:1,Value:8}]);
});
