import {describe,expect,it} from "vitest";
import {blocked,matches,top} from "./piEvidence";
import type {Incident} from "./Operations";

const q={Time:1750000000,Domain:"Test.example.",Client:{IP:"192.0.2.4",Name:"phone"},Type:"A",Reply:{Type:"IP"},Status:"GRAVITY"};
const alert:Incident={Time:new Date(q.Time*1000).toISOString(),Src:q.Client.IP,Dst:"192.0.2.2",Signature:"sample",SNI:"test.example",Severity:2,Category:"tls"};
describe("Pi-hole evidence",()=>{
 it("requires a matching name, source and time",()=>{
  expect(matches(q,[alert,{...alert,Src:"192.0.2.5"},{...alert,SNI:"other.example"},
    {...alert,Time:new Date((q.Time+301)*1000).toISOString()}])).toEqual([alert]);
  expect(matches(q,[{...alert,SNI:"",Query:"test.example"}])).toHaveLength(1);
 });
 it("separates local filtering from forwarded or unknown replies",()=>{
  expect(["GRAVITY","REGEX_CNAME","DENYLIST"].every(blocked)).toBe(true);
  expect(["CACHE","FORWARDED","UNKNOWN","EXTERNAL_BLOCKED_IP"].some(blocked)).toBe(false);
  expect(top(["a","b","b"])).toEqual([["b",2],["a",1]]);
 });
});
