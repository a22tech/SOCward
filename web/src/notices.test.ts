import { expect, it } from "vitest";
import { notices } from "./notices";

it("only reports confirmed DNS blocks as successful", () => {
  const row = { At: "2026-01-02T00:00:00Z", Domain: "test.example.org", Operation: "block", Result: "added" };
  const n = notices({ dns: [row] })[0]!;
  expect(n.title).toBe("Blocked via dnsmasq · test.example.org");
  expect(n.href).toBe("#/security?tab=DNS%20controls");
  for (const Result of ["pending", "reverted", "existing", "Requested - verify outcome"]) {
    const other = notices({ dns: [{ ...row, Result }] })[0]!;
    expect(other.id === n.id).toBe(false);
    expect(other.title.startsWith("Blocked")).toBe(false);
  }
  expect(notices({ dns: [{ ...row, Operation: "unblock", Result: "removed" }] })[0]!.title).toBe("DNS block removed · test.example.org");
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
