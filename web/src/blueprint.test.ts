import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {BlueprintView} from "./BlueprintView";
import {describe,it,expect} from "vitest";
import {blank,layout,records,member,type Lab} from "./blueprint";
const router={id:"r",name:"Router",kind:"router"},sw={id:"s",name:"Switch",kind:"switch"},host={id:"c",name:"Laptop",kind:"client"};
const cable=(a:string,b:string)=>({a:{device_id:a,interface:"test"},b:{device_id:b,interface:"uplink"}});
const lab={topo:{nodes:[host,sw,router],links:[cable("s","c"),cable("r","s"),cable("s","r")],wireless:[]},devices:[router,sw,host],ip:{vlans:[{id:12,devices:[host]}]},events:[],racks:[],services:[],missing:[]} as unknown as Lab;
describe("Home lab topology",()=>{
 it("roots at the router and draws each node once despite redundant links",()=>{
 const g=layout(lab,[]);expect(g.nodes).toHaveLength(3);expect(g.boxes.get("s")?.parent).toBe("r");expect(g.boxes.get("c")?.y).toBeGreaterThan(g.boxes.get("s")!.y)
 });
 it("keeps plans separate and retains their attachment point",()=>{
 const p={...blank(),Name:"Future",Parent:"c",Port:"Gi1",IP:"192.0.2.5"};
 const g=layout(lab,[p],false);expect(g.nodes).toHaveLength(4);expect(g.boxes.get(p.ID)?.planned).toBe(true);
 expect(lab.topo.nodes).toHaveLength(3);expect(layout(lab,[],false).nodes).toHaveLength(2);
 expect(records(lab,[p])).toContain("192.0.2.5")
 });
 it("keeps isolated devices readable and resolves VLAN membership",()=>{
 const g=layout({...lab,topo:{...lab.topo,links:[]}},[]);
 expect(new Set(g.nodes.map(n=>n.x)).size).toBe(3);expect(member(lab.ip,"c")).toBe("12")
 });
});

it("renders an exportable diagram with escaped labels and a dashed planned card",()=>{
 const plan={...blank(),Name:"Future <host>",Parent:"s",VLAN:"12"};
 const html=renderToStaticMarkup(createElement(BlueprintView,{lab,plans:[plan]}));
 expect(html).toContain("Future &lt;host&gt;");
 expect(html).toContain("stroke-dasharray");
 expect(html).toContain("PLANNED");
 expect(html).toContain("UNKNOWN");
 expect(html).toContain("VLAN &amp; IP plan");
});
