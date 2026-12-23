import type { Item, Point } from "@/types/planner";

const RANK: Record<string, number> = { under: 0, main: 1, "on-top": 2, wall: 3 };

/**
 * What a tap on the plan meant: the topmost item under it, else the closest one within `slop` cm (a
 * finger is wider than a lamp), else nothing.
 */
export function itemAt(items: Item[], point: Point, slop: number): Item | null {
  let best: { item: Item; off: number; rank: number } | null = null;
  for (const item of items) {
    // The tap in the item's own, unturned frame, from its middle.
    const turn = (-item.rotation * Math.PI) / 180;
    const dx = point.x - (item.x + item.width / 2);
    const dy = point.y - (item.y + item.length / 2);
    const x = Math.abs(dx * Math.cos(turn) - dy * Math.sin(turn)) - item.width / 2;
    const y = Math.abs(dx * Math.sin(turn) + dy * Math.cos(turn)) - item.length / 2;
    const off = Math.hypot(Math.max(0, x), Math.max(0, y));
    if (off > slop) continue;
    const rank = RANK[item.layer ?? "main"];
    if (!best || off < best.off || (off === best.off && rank >= best.rank)) {
      best = { item, off, rank };
    }
  }
  return best?.item ?? null;
}
