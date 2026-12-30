import { expect, test } from "vitest";
import { sensorCommand } from "./sensorCommand";

const url = "https://soc.example:8080";
test("separate senders use distinct installer commands", () => {
  for (const kind of ["ids","index"] as const) {
    const cmd = sensorCommand(kind,false,"103","101",url);
    expect(cmd).toContain("sha256sum -c -");
    expect(cmd).toContain("qm agent 101 ping");
    expect(cmd.endsWith("install-"+kind+" 103 "+url+" 101")).toBe(true);
    expect(sensorCommand(kind,true,"","101","")).toContain("refresh-"+kind+" 101");
  }
  expect(sensorCommand("pve",true,"","","")).toContain("refresh-host");
  const host = sensorCommand("pve",false,"103","",url);
  expect(host.endsWith("host 103 "+url)).toBe(true);
  expect(host).not.toContain("qm agent");
});
test("no shell block for unsafe or ambiguous input", () => {
  for (const bad of ["http://localhost","http://127.1","http://[::1]",url+"/foo",url+";id","https://soc:99999"]) {
    expect(sensorCommand("ids",false,"103","101",bad)).toBe("");
  }
  expect(sensorCommand("index",false,"103","103",url)).toBe("");
  expect(sensorCommand("ids",true,"","101;id","")).toBe("");
});
