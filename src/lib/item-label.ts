import type { Item } from "@/types/planner";

/** About how wide a letter of the plan's 12px names is, in px. */
const LETTER_PX = 6.7;
const LINE_PX = 15;
const SIZE_PX = 14;
const SIZE_WIDTH_PX = 66;
const PAD_PX = 6;

export interface ItemLabel {
  /** The box the text sits in, in px: the footprint as it's seen, whatever its rotation. */
  width: number;
  height: number;
  /** Whether the size fits under the name. */
  size: boolean;
  /** Something stands on the middle: the name goes to the lower edge. */
  low: boolean;
}

/** Whether something else stands on an item's middle, where its number would go. */
export const middleCovered = (item: Item, others: Item[]): boolean =>
  others.some(
    (o) =>
      o.id !== item.id &&
      RANK[o.layer ?? "main"] > RANK[item.layer ?? "main"] &&
      Math.abs(o.x + o.width / 2 - item.x - item.width / 2) < o.width / 2 + 5 &&
      Math.abs(o.y + o.length / 2 - item.y - item.length / 2) < o.length / 2 + 5,
  );

const RANK: Record<string, number> = { under: 0, main: 1, "on-top": 2, wall: 3 };

/**
 * Where an item's name goes on the plan, or null when it wouldn't fit whole: a name cut to a few
 * letters says less than none (it's still in the tooltip and the Elements list).
 */
export function itemLabel(
  item: Item,
  scale: number,
  others: Item[],
  wantsSize: boolean,
): ItemLabel | null {
  // Upright text in a turned footprint: a quarter turn swaps the sides, anything else gets the
  // square that fits either way.
  const turn = ((item.rotation % 180) + 180) % 180;
  const across = turn < 10 || turn > 170;
  const upright = turn > 80 && turn < 100;
  const least = Math.min(item.width, item.length);
  const w = (across ? item.width : upright ? item.length : least) * scale;
  const h = (across ? item.length : upright ? item.width : least) * scale;

  const room = w - PAD_PX;
  let lines = 1;
  let used = 0;
  let widest = 0;
  for (const word of item.name.split(/\s+/)) {
    const wide = word.length * LETTER_PX;
    if (wide > room) return null;
    if (used > 0 && used + LETTER_PX + wide > room) {
      lines++;
      used = wide;
    } else used += (used > 0 ? LETTER_PX : 0) + wide;
    widest = Math.max(widest, used);
  }
  const text = lines * LINE_PX;
  if (text > h - 2) return null;

  const mx = item.x + item.width / 2;
  const my = item.y + item.length / 2;
  const rank = (i: Item) => RANK[i.layer ?? "main"];
  /** Whether something standing on it lies under text of this size, `down` px below its middle. */
  const covered = (width: number, height: number, down = 0) =>
    others.some(
      (o) =>
        o.id !== item.id &&
        rank(o) > rank(item) &&
        Math.abs(o.x + o.width / 2 - mx) < o.width / 2 + (width / 2 + PAD_PX) / scale &&
        Math.abs(o.y + o.length / 2 - (my + down / scale)) < o.length / 2 + height / 2 / scale,
    );
  const low = covered(widest, text);
  // At the lower edge it needs that edge free.
  if (low && (turn !== 0 || covered(widest, text, (h - text) / 2 - 2))) return null;
  const size =
    wantsSize &&
    !low &&
    h >= text + SIZE_PX + 6 &&
    room >= SIZE_WIDTH_PX &&
    !covered(Math.max(widest, SIZE_WIDTH_PX), text + SIZE_PX);
  return { width: w, height: h, size, low };
}
