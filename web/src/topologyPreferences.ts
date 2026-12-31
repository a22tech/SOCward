import {DEFAULT_GRID,GAP_MAX,type Grid} from "./layout";

export function pref(key: string, fallback: string): string {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}
export function setPref(key: string, v: string) {
  try {
    localStorage.setItem(key, v);
  } catch {
    /* storage blocked: the choice still holds for this page */
  }
}

/** How picked devices are set out, as last chosen on this browser. */
export function savedGrid(): Grid {
  try {
    const g = JSON.parse(pref("rackward.grid", "")) as Partial<Grid>;
    const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && v >= lo && v <= hi ? Math.round(v) : d);
    return {
      by: g.by === "rows" || g.by === "columns" ? g.by : DEFAULT_GRID.by,
      count: num(g.count, 1, 99, DEFAULT_GRID.count),
      gapX: num(g.gapX, 0, GAP_MAX, DEFAULT_GRID.gapX),
      gapY: num(g.gapY, 0, GAP_MAX, DEFAULT_GRID.gapY),
    };
  } catch {
    return DEFAULT_GRID;
  }
}
