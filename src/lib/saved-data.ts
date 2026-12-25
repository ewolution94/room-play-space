import type { Floor, Home, RoomLayout } from "@/types/planner";
import { reportSaveFailure, writeStorage, type Backup } from "@/lib/storage";

/**
 * Reading people's saved work back without ever throwing any of it away.
 *
 * The stores are arrays, and they used to be judged as a whole: one damaged entry made the entire
 * array "invalid", so the dashboard showed nothing, and the next save wrote a fresh array over
 * everything that was still fine. Two rules replace that:
 *
 * 1. **Each entry is judged on its own.** The readable ones load; the rest are left out.
 * 2. **What can't be read stays in the store.** Every save puts the unreadable entries back where
 *    they were. A store that isn't even an array can't be merged into, so its text is copied to
 *    UNREADABLE_KEY before anything is written over it, and if that copy fails, nothing is.
 *
 * Only the person can remove unreadable data, from the dashboard (UnreadableNotice.tsx).
 */

/** Raw text of stores that couldn't be parsed at all: `string[]`. */
export const UNREADABLE_KEY = "planner-unreadable-v1";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isObjList = (v: unknown) => v === undefined || (Array.isArray(v) && v.every(isObj));

const ITEM_GAPS = { width: 50, length: 50, x: 0, y: 0, rotation: 0 };
const OPENING_GAPS = { position: 0, width: 0 };
const hasNumbers = (v: Obj, gaps: Record<string, number>) =>
  Object.keys(gaps).every((k) => isNum(v[k]));
const withNumbers = (v: Obj, gaps: Record<string, number>): Obj => ({
  ...v,
  ...Object.fromEntries(Object.entries(gaps).filter(([k]) => !isNum(v[k]))),
});

/** The room, with harmless gaps filled, or null when it can't be drawn. */
export function readRoom(v: unknown): RoomLayout | null {
  if (!isObj(v) || typeof v.id !== "string") return null;
  if (!isNum(v.width) || !isNum(v.length) || v.width <= 0 || v.length <= 0) return null;
  if (!isObjList(v.items) || !isObjList(v.openings)) return null;
  if (v.corners !== undefined) {
    const c = v.corners;
    if (!Array.isArray(c) || !c.every((p) => isObj(p) && isNum(p.x) && isNum(p.y))) return null;
  }
  const gaps: Partial<RoomLayout> = {};
  const items = v.items as Obj[] | undefined;
  const openings = v.openings as Obj[] | undefined;
  // An item without a size gets one, so it's there to be seen and corrected; an opening without a
  // width has none, so it draws nothing.
  if (items?.some((i) => !hasNumbers(i, ITEM_GAPS)))
    gaps.items = items.map((i) => withNumbers(i, ITEM_GAPS)) as unknown as RoomLayout["items"];
  if (openings?.some((o) => !hasNumbers(o, OPENING_GAPS)))
    gaps.openings = openings.map((o) =>
      withNumbers(o, OPENING_GAPS),
    ) as unknown as RoomLayout["openings"];
  if (!isNum(v.x)) gaps.x = 0;
  if (!isNum(v.y)) gaps.y = 0;
  if (typeof v.name !== "string") gaps.name = "Room";
  if (v.items === undefined) gaps.items = [];
  if (v.openings === undefined) gaps.openings = [];
  const room = v as unknown as RoomLayout;
  return Object.keys(gaps).length > 0 ? { ...room, ...gaps } : room;
}

const isFloorShape = (v: unknown): v is Obj & { id: string; rooms: unknown[] } =>
  isObj(v) && typeof v.id === "string" && Array.isArray(v.rooms);

const isHomeShape = (v: unknown): v is Obj & { id: string; floors: unknown[] } =>
  isObj(v) && typeof v.id === "string" && Array.isArray(v.floors);

const readable = <T>(entries: unknown[], read: (v: unknown) => T | null): T[] =>
  entries.map(read).filter((e): e is T => e !== null);

function readFloor(v: unknown): Floor | null {
  if (!isFloorShape(v)) return null;
  const name = typeof v.name === "string" ? v.name : null;
  return { ...v, name, rooms: readable(v.rooms, readRoom) };
}

/** The home with every floor and room that can be read, or null when it isn't a home at all. */
export function readHome(v: unknown): Home | null {
  if (!isHomeShape(v)) return null;
  const name = typeof v.name === "string" ? v.name : null;
  return { ...v, name, floors: readable(v.floors, readFloor) };
}

/**
 * A stored array's entries; null when nothing is stored, "broken" when what's stored isn't an
 * array.
 */
export function readEntries(key: string): unknown[] | null | "broken" {
  const raw = window.localStorage.getItem(key);
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : "broken";
  } catch {
    return "broken";
  }
}

function readSetAside(): string[] {
  const entries = readEntries(UNREADABLE_KEY);
  return Array.isArray(entries) ? entries.filter((e): e is string => typeof e === "string") : [];
}

/**
 * The entries a save to `key` has to keep. Copies an unparseable store aside first; false means
 * that copy failed and the store must not be written to.
 */
export function entriesToKeep(key: string, backup?: () => Backup | null): unknown[] | false {
  const entries = readEntries(key);
  if (entries !== "broken") return entries ?? [];
  const raw = window.localStorage.getItem(key)!;
  const aside = readSetAside();
  if (aside.includes(raw) || writeStorage(UNREADABLE_KEY, JSON.stringify([...aside, raw]))) {
    return [];
  }
  reportSaveFailure(key, backup?.() ?? null);
  return false;
}

/** `next` plus the entries in the store that `read` can't make sense of. */
export function withUnreadable<T>(
  stored: unknown[],
  next: T[],
  read: (v: unknown) => unknown,
): unknown[] {
  return [...next, ...stored.filter((v) => read(v) === null)];
}

/**
 * The same for homes, where the damage can sit deeper: an unreadable room goes back onto its
 * floor and an unreadable floor back into its home, unless that floor or home was deleted.
 */
export function homesWithUnreadable(stored: unknown[], next: Home[]): unknown[] {
  const storedHomes = new Map(stored.filter(isHomeShape).map((h) => [h.id, h]));
  const merged = next.map((home) => {
    const storedFloors = storedHomes.get(home.id)?.floors ?? [];
    const floorsById = new Map(storedFloors.filter(isFloorShape).map((f) => [f.id, f]));
    return {
      ...home,
      floors: withUnreadable(
        storedFloors,
        home.floors.map((floor) => ({
          ...floor,
          rooms: withUnreadable(floorsById.get(floor.id)?.rooms ?? [], floor.rooms, readRoom),
        })),
        readFloor,
      ),
    };
  });
  return withUnreadable(stored, merged, readHome);
}

/** Everything in a homes store that can't be read, at whatever depth it sits. */
export function unreadableInHomes(stored: unknown[]): unknown[] {
  return stored.flatMap((h) => {
    if (!isHomeShape(h)) return [h];
    return h.floors.flatMap((f) =>
      isFloorShape(f) ? f.rooms.filter((r) => readRoom(r) === null) : [f],
    );
  });
}

export { readSetAside };
