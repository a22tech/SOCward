import {it,expect} from "vitest";
import {budget,type Allocation} from "./budget";
const vm:Allocation={id:"100",name:"Guest",on:true,ram:8,used:6,cores:4,disk:50};
it("separates allocation from current use and existing disks",()=>{
 const plan=budget([vm,{...vm,on:false,planned:true}],19,2,237);
 expect(plan.spare).toBe(9);
 expect(plan.cores).toBe(4);
 expect(plan.remaining).toBe(187);
});
it("flags a reduction below measured usage",()=>{
 expect(budget([{...vm,ram:4}],19,2,null).pressure.length).toBe(1);
});
it("never substitutes zero for unavailable capacity",()=>{
 expect(budget([{...vm,ram:null}],19,2,null).spare).toBe(null);
 expect(budget([vm],null,2,null).remaining).toBe(null);
 expect(budget([vm],null,2,null).spare).toBe(null);
});
it("retains a negative balance for excess allocation",()=>{
 expect(budget([vm,vm],16,2,50).spare).toBe(-2);
});
