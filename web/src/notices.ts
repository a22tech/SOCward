type Audit = { At: string; Domain: string; Operation: string; Result: string };
type Delivery = {
  ID: number; Incident: number; At: string; Title: string; Kind: string; State: string; Target: string;
};
export type Inbox = {
  partial?: boolean;
  feed?: { Issue?:{ID:string}; ID?:string; Kind?:string; At: number; Text: string }[] | null;
  dns?: Audit[] | null;
  deliveries?: Delivery[] | null;
};
export type Notice = {
  id: string; at: number; title: string; category: string; href: string;
};

// Keep local read markers small and independent of message length.
function marker(key: string) {
  let n = 2166136261;
  for (const c of key) n = Math.imul(n ^ c.charCodeAt(0), 16777619);
  return (n >>> 0).toString(36);
}

export function dnsTitle(row: Pick<Audit, "Operation" | "Result">, showOperation = true) {
  if (row.Operation === "block" && row.Result === "added_ready") return "DNS rule added · router DNS responding";
  if (row.Operation === "unblock" && row.Result === "removed_ready") return "DNS rule removed · router DNS responding";
  if (row.Operation === "block" && row.Result === "added") return "DNS rule added · resolution unverified";
  if (row.Operation === "unblock" && row.Result === "removed") return "DNS rule removed · resolution unverified";
  if (row.Result === "existing") return "DNS rule already exists";
  return showOperation ? `DNS ${row.Operation} · ${row.Result}` : row.Result;
}

export function notices(data: Inbox): Notice[] {
  const items = new Map<string, Notice>();
  function add(key: string, at: number, title: string, category: string, href: string) {
    if (!Number.isFinite(at)) return;
    const id = at + "-" + marker(key);
    items.set(id, { id, at, title, category, href });
  }
  for (const n of data.deliveries ?? []) {
    if (n.State === "cancelled") continue;
    add("alert/" + n.ID + "/" + n.State, Date.parse(n.At), n.Title || n.Kind,
      `Alert · ${n.Target} · ${n.State}`, n.Incident ? "#/alerts/" + n.Incident : "#/alerts");
  }
  for (const row of data.dns ?? []) {
    const title = dnsTitle(row) + " · " + row.Domain;
    add("dns/" + JSON.stringify([row.At,row.Domain,row.Operation,row.Result]), Date.parse(row.At), title, "DNS controls", "#/security?tab=DNS%20controls");
  }
  for (const row of data.feed ?? []) {
    const health = row.Kind ? ["disk","vm","snapshots","pool"].includes(row.Kind) : /warning ≥|critical ≥|old snapshots|restarted|thin pool/i.test(row.Text);
    const network = row.Kind ? ["network","conflicts"].includes(row.Kind) : /New MAC|IP conflict|port activated/i.test(row.Text);
    const config = row.Kind ? row.Kind==="config" : row.Text.includes("configuration changes");
    add("soc/" + (row.ID || row.Text), row.At * 1000, row.Text,
      health ? "Health" : network ? "Network" : config ? "Configuration" : "Monitoring",
      row.Issue?.ID ? "#/security?tab=Activity&issue="+encodeURIComponent(row.Issue.ID) : health ? "#/health" : network ? "#/map" : config ? "#/configs" : "#/security?tab=Activity");
  }
  return [...items.values()].sort((a,b) => b.at - a.at).slice(0,100);
}
