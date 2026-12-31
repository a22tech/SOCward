import type { Point, Topology as Topo, WiFiGroup } from "./api";
import {groupPositions, groupSize, nearestFree, placeOnAir, type Grid, type Space} from "./layout";

export const CELL = {w:200,h:35};

/** Positions for the devices shown for their Wi-Fi alone. A device in its access point's Wi-Fi group
 * (decision 0059) is set out in it by name; the others go in a block under their access point, clear of
 * the Wi-Fi groups. `at` and `size` say where every other device is and how big its card is;
 * pinned are the Wi-Fi ones that were dragged. `members` is who is in which access point's Wi-Fi group. */
export function onAirPositions(
  t: Topo,
  at: (id: string) => Point | undefined,
  size: (id: string) => { w: number; h: number },
  pinned: Map<string, Point>,
): { pos: Map<string, Point>; members: Map<string, string> } {
  const ap = new Map(t.wireless.map((w) => [w.device_id, w.ap_id]));
  const groups = new Map((t.wifi_groups ?? []).map((c) => [c.ap_id, c]));
  const members = new Map<string, string>();
  const pos = new Map<string, Point>();
  const blocks: { x: number; y: number; w: number; h: number }[] = [];
  const wifi = t.nodes.filter((n) => n.wifi_only);
  for (const c of groups.values()) {
    const base = at(c.ap_id);
    if (!base) continue;
    const mine = wifi.filter((n) => ap.get(n.id) === c.ap_id && !c.out.includes(n.id) && !pinned.has(n.id));
    const ps = groupPositions(mine.map((n) => ({ id: n.id, name: n.name, ...CELL })), gridOf(c), { x: base.x + c.dx, y: base.y + c.dy });
    for (const [id, p] of ps) (pos.set(id, p), members.set(id, c.ap_id));
    if (ps.size > 0) {
      const xs = [...ps.values()].map((p) => p.x);
      const ys = [...ps.values()].map((p) => p.y);
      blocks.push({ x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs) + CELL.w, h: Math.max(...ys) - Math.min(...ys) + CELL.h });
    }
  }
  const air = wifi.filter((n) => !members.has(n.id)).map((n) => ({ id: n.id, ap: ap.get(n.id) ?? "", name: n.name }));
  if (air.length === 0) return { pos, members };
  // The usual card sizes, not the measured ones: those aren't known on the first draw.
  const boxes = new Map(
    t.nodes.filter((n) => !n.wifi_only).map((n) => [n.id, { ...(at(n.id) ?? { x: 0, y: 0 }), ...size(n.id) }]),
  );
  blocks.forEach((b, i) => boxes.set(`group:${i}`, b));
  for (const [id, p] of placeOnAir(air, boxes, pinned)) pos.set(id, p);
  return { pos, members };
}

/** The Wi-Fi devices on an access point that Arrange picks: every one shown for its Wi-Fi alone, except those
 * taken out of its Wi-Fi group. */
export function wifiOf(t: Topo, ap: string): string[] {
  const c = t.wifi_groups?.find((x) => x.ap_id === ap);
  const wifi = new Set(t.nodes.filter((n) => n.wifi_only).map((n) => n.id));
  return t.wireless.filter((w) => w.ap_id === ap && wifi.has(w.device_id) && !c?.out.includes(w.device_id)).map((w) => w.device_id);
}

/** A Wi-Fi group's grid in Line up's terms. */
export const gridOf = (c: WiFiGroup): Grid => ({ by: c.by, count: c.count, gapX: c.gap_x, gapY: c.gap_y });

/** Tidy up: every Wi-Fi group keeps its grid but goes under its own access point again, at the nearest free
 * spot below it (as the Wi-Fi block does), the busiest first. `at` is where Tidy up put the other devices. */
export function groupsUnder(t: Topo, at: Map<string, Point>, box: (id: string) => { w: number; h: number }): WiFiGroup[] {
  const ap = new Map(t.wireless.map((w) => [w.device_id, w.ap_id]));
  const groups = new Map((t.wifi_groups ?? []).map(c => [c.ap_id, new Set(c.out)]));
  const counts = new Map<string, number>();
  for (const n of t.nodes) {
    const id = ap.get(n.id);
    if (n.wifi_only && id && !groups.get(id)?.has(n.id)) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const size = (c: WiFiGroup) => counts.get(c.ap_id) ?? 0;
  const taken: Space[] = t.nodes.filter((n) => !n.wifi_only && at.has(n.id)).map((n) => ({ ...at.get(n.id)!, ...box(n.id) }));
  const moved = new Map<string, WiFiGroup>();
  for (const c of [...(t.wifi_groups ?? [])].sort((a, b) => size(b) - size(a) || a.ap_id.localeCompare(b.ap_id))) {
    const p = at.get(c.ap_id);
    if (!p) continue;
    const { w, h } = groupSize(size(c), gridOf(c), CELL);
    const spot = nearestFree({ ...p, ...box(c.ap_id) }, w, h, taken);
    taken.push(spot);
    moved.set(c.ap_id, { ...c, dx: Math.round(spot.x - p.x), dy: Math.round(spot.y - p.y) });
  }
  return (t.wifi_groups ?? []).map((c) => moved.get(c.ap_id) ?? c);
}

/** Nodes whose state differs between two fetches: status, presence, guest
 * counts, or one of their links appearing, vanishing or changing state. */
export function changedNodes(a: Topo, b: Topo): string[] {
  const out = new Set<string>();
  const before = new Map(a.nodes.map((n) => [n.id, n]));
  for (const n of b.nodes) {
    const o = before.get(n.id);
    if (!o) continue; // new nodes get placed, not flashed
    if (o.status !== n.status || o.present !== n.present || o.guests?.total !== n.guests?.total || o.guests?.running !== n.guests?.running) {
      out.add(n.id);
    }
  }
  const links = (t: Topo) => new Map(t.links.map((l) => [l.id, l]));
  const la = links(a);
  const lb = links(b);
  for (const [id, l] of lb) {
    if (la.get(id)?.status !== l.status) out.add(l.a.device_id).add(l.b.device_id);
  }
  for (const [id, l] of la) {
    if (!lb.has(id)) out.add(l.a.device_id).add(l.b.device_id);
  }
  // A device that joined an access point, left it or moved to another.
  const radio = (t: Topo) => new Map(t.wireless.map((w) => [w.device_id, w.ap_id]));
  const wa = radio(a);
  const wb = radio(b);
  // Only of devices already on the map: showing every Wi-Fi device isn't a change.
  for (const id of new Set([...wa.keys(), ...wb.keys()])) if (before.has(id) && wa.get(id) !== wb.get(id)) out.add(id);
  const current = new Set(b.nodes.map(n => n.id));
  return [...out].filter(id => current.has(id));
}

export function nodeIndex<T extends {id:string}>(nodes:readonly T[]) {
  return new Map(nodes.map(n => [n.id,n] as const));
}

export function removalPrompt(t:Topo | null | undefined,ap:string,ids:string[]) {
  const index = nodeIndex(t?.nodes ?? []);
  const apName = index.get(ap)?.name ?? "the access point";
  const one = ids.length===1;
  const what = one ? index.get(ids[0]!)?.name ?? ids[0] : `these ${ids.length} devices`;
  return `Remove ${what} from ${apName}'s Wi-Fi group?\n\n${one?"It will stay where you dropped it.":"They will stay where you dropped them."} Reconnecting will not rejoin the group.`;
}
