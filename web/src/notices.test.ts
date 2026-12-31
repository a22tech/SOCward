import { expect, it } from "vitest";
import { notices } from "./notices";

it("distinguishes a saved rule from verified resolution", () => {
  const row = { At: "2026-01-02T00:00:00Z", Domain: "test.example.org", Operation: "block", Result: "added" };
  const n = notices({ dns: [row] })[0]!;
  expect(n.title).toBe("DNS rule added · resolution unverified · test.example.org");
  expect(n.href).toBe("#/security?tab=DNS%20controls");
  for (const Result of ["pending", "reverted", "existing", "Requested - verify outcome"]) {
    const other = notices({ dns: [{ ...row, Result }] })[0]!;
    expect(other.id === n.id).toBe(false);
    expect(other.title.startsWith("Blocked")).toBe(false);
  }
  expect(notices({ dns: [{ ...row, Operation: "unblock", Result: "removed" }] })[0]!.title).toBe("DNS rule removed · resolution unverified · test.example.org");
});

it("orders and bounds the feed and links an alert to its incident", () => {
  const feed = Array.from({length: 120}, (_, At) => ({At, Text:"Probe"}));
  const delivery = {ID:1, Incident:7, At:"2026-01-01T00:00:00Z", Title:"Offline", Kind:"problem", State:"sent", Target:"Test"};
  const items = notices({ deliveries:[delivery, delivery], feed, dns:null });
  expect(items.length).toBe(100);
  expect(items[0]!.href).toBe("#/alerts/7");
  expect(items[1]!.at).toBe(119000);
  expect(notices({feed:null})).toEqual([]);
});

it("keeps distinct observations in one second and ignores duplicate IDs",()=>{
 const a={At:1,ID:"1-1",Kind:"network",Text:"Device detected"};
 const items=notices({feed:[a,{...a,ID:"1-2"},a]});
 expect(items.length).toBe(2);
 expect(items[0]!.href).toBe("#/map");
});

it("distinguishes a responsive router from a client-side domain test",()=>{
  const row = {At:"2026-01-02T00:00:00Z", Domain:"test.example.org", Operation:"block",Result:"added_ready"};
  expect(notices({dns:[row]})[0]!.title).toBe("DNS rule added · router DNS responding · test.example.org");
  expect(notices({dns:[{...row,Operation:"unblock",Result:"removed_ready"}]})[0]!.title).toContain("removed · router DNS responding");
});

it("links a failure and its recovery to the same activity detail", () => {
  const feed = [1,2].map(At=>({At,ID:String(At),Text:"monitor",Issue:{ID:"1-1"}}));
  const items = notices({feed});
  expect(items).toHaveLength(2);
  expect(items.every(n=>n.href==="#/security?tab=Activity&issue=1-1")).toBe(true);
});
