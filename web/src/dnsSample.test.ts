import {it,expect} from "vitest";
import {readSample,chooseSource,policyKey} from "./dnsSample";
import {defaults,evaluateDNS} from "./detectionRules";
const now=1800000000;
const row={ID:"12",Time:now-5,Domain:"a.test",Client:{IP:"192.0.2.1",Name:""},Type:"A",Reply:{Type:"NXDOMAIN"},Status:"FORWARDED"};
const data={Queries:[row],WindowEnd:now,RecordsFiltered:1,Rejected:0,Duplicates:0};
it("isolates rejected and duplicated DNS rows",()=>{
 const sample=readSample("pi",{source:"pi",data:{...data,Queries:[row,row,null as never,{...row,Reply:undefined as never}]}});
 expect(sample.complete).toBe(false);
 expect(sample.rejected).toBe(2);
 expect(sample.duplicates).toBe(1);
 expect(evaluateDNS(Array(40).fill(row),[],[],now,defaults())).toEqual([]);
 const distinct=Array.from({length:40},(_,i)=>({...row,ID:String(i)}));
 expect(evaluateDNS(distinct,[],[],now,defaults()).map(f=>f.key).sort()).toEqual(["burst","nx"]);
});
it("never silently switches sources or trusts a truncated sample",()=>{
 expect(chooseSource(["other"],"pi")).toBe("");
 expect(chooseSource(["pi"],"")).toBe("pi");
 expect(policyKey("alice")).not.toBe(policyKey("bob"));
 expect(()=>readSample("pi",{source:"other",data})).toThrow();
 expect(readSample("pi",{source:"pi",data:{...data,RecordsFiltered:100000}}).complete).toBe(false);
 expect(readSample("pi",{source:"pi",data}).complete).toBe(true);
});
