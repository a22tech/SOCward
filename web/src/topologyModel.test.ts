import {it,expect} from "vitest";
import {nodeIndex,removalPrompt} from "./topologyModel";
it("indexes bulk selections and retains fallbacks for missing devices",()=>{
 const nodes=Array.from({length:10000},(_,i)=>({id:String(i),name:"Device "+i}));
 expect(nodeIndex(nodes).get("9999")?.name).toBe("Device 9999");
 expect(removalPrompt(null,"missing",["a","b"])).toContain("2 devices");
});
