import { getDefaultHeight } from "@/lib/planner-presets";
import {
  clampPos,
  collidesWithOthers,
  computeOnTopElevation,
  rotateWithinRoom,
  snapBoxToGrid,
  snapMove,
  snapRotation,
} from "@/lib/planner-math";
import type { Item, Point, SnapGuide } from "@/types/planner";

/**
 * Moving and turning furniture in a room, as plain functions: items in, items out. The editor
 * (use-room-planner.ts) turns pointers and keys into these.
 *
 * A move is always worked out from where things were when it began plus the whole way since, never from
 * the last step, so nothing drifts.
 */

// How close (screen px, so it feels the same at any zoom) an edge has to come before it jumps, and the
// grid and angle steps Shift switches to.
const SNAP_PX = 8;
const GRID_SNAP_CM = 5;
const ROTATE_STEP_DEG = 15;

/** The floor furniture moves on, and whether it gets in each other's way. */
export interface Floor {
  corners: Point[];
  collision: boolean;
}

export type SnapMode = "grid" | "magnet" | "free";

/** Shift: the grid. Otherwise the magnet, unless it's switched off or Alt is held. */
export const snapMode = (e: { shiftKey: boolean; altKey: boolean }, enabled: boolean): SnapMode =>
  e.shiftKey ? "grid" : enabled && !e.altKey ? "magnet" : "free";

const itemHeight = (it: Item) => it.height ?? getDefaultHeight(it.icon, it.kind);

/** Where an item wants to be, pulled to the grid or to the walls and `others` near it. */
export function snapTo(
  item: Item,
  want: Point,
  others: Item[],
  corners: Point[],
  mode: SnapMode,
  /** px per cm */
  scale: number,
): Point & { guides: SnapGuide[] } {
  if (mode === "grid") return { ...snapBoxToGrid(item, want.x, want.y, GRID_SNAP_CM), guides: [] };
  if (mode === "magnet") return snapMove(item, want.x, want.y, corners, others, SNAP_PX / scale);
  return { ...want, guides: [] };
}

/** Furniture being moved: where each piece was when it was grabbed. */
export interface ItemMove {
  /** The one under the pointer. Snapping is worked out for it, and the others move along. */
  anchorId: string;
  start: Map<string, Point>;
}

/** What moves when `anchor` is grabbed: these items, and whatever stands on them. */
export function grab(items: Item[], ids: Iterable<string>, anchorId: string): ItemMove {
  const grabbed = new Set(ids);
  for (const it of items) {
    if (it.placedOnId && grabbed.has(it.placedOnId)) grabbed.add(it.id);
  }
  const start = new Map<string, Point>();
  for (const it of items) if (grabbed.has(it.id)) start.set(it.id, { x: it.x, y: it.y });
  return { anchorId, start };
}

/** The way moved, corrected so that the item under the pointer snaps. */
export function snapWay(
  items: Item[],
  move: ItemMove,
  way: Point,
  corners: Point[],
  mode: SnapMode,
  scale: number,
): Point & { guides: SnapGuide[] } {
  const anchor = items.find((i) => i.id === move.anchorId);
  const from = move.start.get(move.anchorId);
  if (!anchor || !from) return { ...way, guides: [] };
  const want = { x: from.x + way.x, y: from.y + way.y };
  const others = items.filter((i) => !move.start.has(i.id));
  const got = snapTo(anchor, want, others, corners, mode, scale);
  return { x: way.x + got.x - want.x, y: way.y + got.y - want.y, guides: got.guides };
}

/**
 * Everything grabbed, moved by `way` from where it began and kept on the floor. A piece that would run
 * into something slides along it, on whichever axis is still free, and else stays put.
 */
export function moveItems(items: Item[], move: ItemMove, way: Point, floor: Floor): Item[] {
  const moving = new Set(move.start.keys());
  return items.map((it) => {
    const start = move.start.get(it.id);
    if (!start) return it;
    const at = (x: number, y: number): Item => ({ ...it, ...clampPos(it, floor.corners, x, y) });
    const free = (candidate: Item) =>
      !collidesWithOthers(candidate, items, moving, floor.collision);
    const [x, y] = [start.x + way.x, start.y + way.y];
    const straight = at(x, y);
    if (free(straight)) return straight;
    const across = at(x, it.y);
    if (free(across)) return across;
    const down = at(it.x, y);
    return free(down) ? down : it;
  });
}

/**
 * Let go: if anything grabbed still overlaps, it all goes back to where it began. Lamps, screens and
 * the like then stand on whatever they were put down on.
 */
export function dropItems(items: Item[], move: ItemMove, collision: boolean): Item[] {
  const moving = new Set(move.start.keys());
  const overlaps = items.some(
    (it) => moving.has(it.id) && collidesWithOthers(it, items, moving, collision),
  );
  const placed = overlaps
    ? items.map((it) => (moving.has(it.id) ? { ...it, ...move.start.get(it.id) } : it))
    : items;
  let changed = false;
  const next = placed.map((it) => {
    if (!moving.has(it.id) || (it.layer ?? "main") !== "on-top") return it;
    const elevation = computeOnTopElevation(it, placed, itemHeight);
    if (elevation === (it.elevation ?? 0)) return it;
    changed = true;
    return { ...it, elevation };
  });
  return changed ? next : placed;
}

/** An item turned by hand: Shift in steps of 15 degrees, otherwise right angles pull. */
export function turnItem(
  items: Item[],
  id: string,
  rotation: number,
  mode: SnapMode,
  floor: Floor,
): Item[] {
  const turned =
    mode === "free" ? rotation : snapRotation(rotation, mode === "grid" ? ROTATE_STEP_DEG : null);
  return items.map((it) =>
    it.id === id ? rotateWithinRoom(it, turned, floor.corners, items, floor.collision) : it,
  );
}

/** The R key: each selected item, one step on. */
export function turnItemsByStep(
  items: Item[],
  ids: Set<string>,
  back: boolean,
  { corners, collision }: Floor,
): Item[] {
  const step = back ? -ROTATE_STEP_DEG : ROTATE_STEP_DEG;
  return items.map((it) =>
    ids.has(it.id) ? rotateWithinRoom(it, it.rotation + step, corners, items, collision, ids) : it,
  );
}

/** The arrow keys: the whole selection by a small way, or not at all. */
export function nudgeItems(items: Item[], ids: Set<string>, way: Point, floor: Floor): Item[] {
  const next = items.map((it) =>
    ids.has(it.id) ? { ...it, ...clampPos(it, floor.corners, it.x + way.x, it.y + way.y) } : it,
  );
  const blocked = next.some(
    (it) => ids.has(it.id) && collidesWithOthers(it, next, ids, floor.collision),
  );
  return blocked ? items : next;
}

/** Without these items. What stood on one stays where it is, on the floor. */
export function withoutItems(items: Item[], ids: ReadonlySet<string>): Item[] {
  return items
    .filter((it) => !ids.has(it.id))
    .map((it) =>
      it.placedOnId && ids.has(it.placedOnId) ? { ...it, placedOnId: undefined, elevation: 0 } : it,
    );
}
