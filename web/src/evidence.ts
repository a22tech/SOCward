import type { Snapshot } from "./SOCPage";
import type { HealthDTO } from "./api";

export function freshAt(at: number | undefined, now: number, age = 180) {
  return at != null && at > 0 && at <= now + 30 && now - at <= age;
}

function clean(s: string) { return s.trim().toLowerCase().replace(/\.$/, ""); }

// Prefer a unique full identity. Two different FQDNs never match via a short label.
export function uniqueName(names: string[], aliases: string[]) {
  const all = aliases.map(clean).filter(Boolean);
  // A short display name must not override a qualified hostname.
  const keys = all.filter(k => k.includes(".") || !all.some(a => a.startsWith(k+".")));
  const exact = names.filter(n => keys.includes(clean(n)));
  if (exact.length) return exact.length === 1 ? exact[0] : undefined;
  const matches = names.filter(n => keys.some(k => {
    const v = clean(n);
    return v && (!k.includes(".") || !v.includes(".")) && k.split(".")[0] === v.split(".")[0];
  }));
  return matches.length === 1 ? matches[0] : undefined;
}

export function securityChecks(s: Snapshot, now: number) {
  const ids = freshAt(s.ids?.At, now) ? s.ids : undefined;
  const agents = freshAt(s.wazuh?.at, now) && !s.wazuh?.error ? s.wazuh?.agents : undefined;
  const buckets = freshAt(s.index?.At, now) ? Object.values(s.index?.Vulns ?? {}) : [];
  const complete = buckets.length > 0 && buckets.every(b => b && Object.keys(b).length > 0);
  const critical = buckets.some(b => (b?.critical ?? 0) > 0);
  const checks: [string, boolean | undefined][] = [
    ["Suricata running", ids?.Running ?? undefined],
    ["Suricata rules loaded", ids?.RulesLoaded == null ? undefined : ids.RulesLoaded > 0],
    ["No rule load failures", ids?.RulesFailed == null ? undefined : ids.RulesFailed === 0],
    ["All enrolled agents active", agents?.length ? agents.every(a => a.status === "active") : undefined],
    ["No critical vulnerabilities reported", critical ? false : complete && !s.index?.Error ? true : undefined],
  ];
  const missing = checks.filter(([,ok]) => ok === undefined).map(([label]) => label);
  const failed = checks.filter(([,ok]) => ok === false).map(([label]) => label);
  const score = missing.length ? null : Math.round(100 * (checks.length - failed.length) / checks.length);
  return { missing, failed, score, total: checks.length };
}

export function capacityStats(points: {At:number;Value:number}[], now: number) {
  const pts = points.filter(p => freshAt(p.At, now, 86400) && Number.isFinite(p.Value));
  if (pts.length < 100 || pts.at(-1)!.At - pts[0]!.At < 72000 || now - pts.at(-1)!.At > 900 ||
      pts.some((p,i) => i > 0 && (p.At <= pts[i-1]!.At || p.At - pts[i-1]!.At > 3600))) return;
  const values = pts.map(p => p.Value).sort((a,b) => a-b);
  return { p: values[Math.ceil(values.length * .95)-1]!, max: values.at(-1)! };
}

export function usablePool(h: HealthDTO, host: {Cluster:string;Node:string}, now: number) {
  const d = h.detail;
  return h.kind === "storage" && h.status === "ok" && d?.cluster === host.Cluster &&
    d?.node === host.Node && d.active === true && typeof d.avail === "number" &&
    Number.isFinite(d.avail) && d.avail >= 0 && freshAt(Date.parse(h.read_at)/1000, now, 2100);
}

// Local display policy. A Wazuh rule level and a monitor priority have different scales.
export function priority(level: string) {
  const value = level.trim();
  if (/^(?:[0-9]|1[0-5])$/.test(value)) return +value >= 12 ? 1 : +value >= 7 ? 2 : 3;
  return /critical|high|^P1\b/i.test(value) ? 1 : /low|informational|^P[345]\b/i.test(value) ? 3 : 2;
}
