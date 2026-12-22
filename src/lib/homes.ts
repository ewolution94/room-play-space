import type { Floor, Home, Lang, RoomLayout } from "@/types/planner";
import { createFloor, MULTI_FLOORS_KEY, parseImportedFloors } from "@/lib/floors";
import { homeImportSchema } from "@/lib/planner-schema";
import { homeBackup } from "@/lib/backup";
import { flushPendingSaves } from "@/lib/pending-save";
import { entriesToKeep, homesWithUnreadable, readEntries, readHome } from "@/lib/saved-data";
import { saveOrReport, writeStorage } from "@/lib/storage";

/**
 * Home persistence + migration.
 *
 * A Home owns 1..N floors (see the type's doc comment for why it exists).
 * This store is the exact parallel of lib/single-rooms.ts: a bare array of
 * independent documents, each with its own dashboard row and its own route.
 *
 * There are THREE storage generations to read, newest first:
 *
 *   planner-homes-v1      Home[]        current
 *   planner-multi-floors  Floor[]       the one implicit building -> one Home
 *   planner-multi-rooms   RoomLayout[]  pre-floors -> one floor in one Home
 *
 * Migration is **non-destructive**: it writes the new key and leaves the old
 * ones exactly where they are, so rolling this change back cannot lose
 * anyone's data. Nothing in this app ever deletes a user's saved rooms.
 *
 * The one rule that matters most here, learned the hard way twice (see
 * docs/LEARNINGS.md): **an empty collection is a legitimate saved state.**
 * `loadHomes` returns a saved `[]` as `[]`. The previous generation of this
 * code required a non-empty array, so a deliberately-emptied store was
 * judged invalid, fell through to the legacy branch, and re-saved the old
 * data on every single load -- which made deleting your last floor
 * impossible to make stick, and was invisible to anyone testing on a cleared
 * profile because clearing wipes the legacy key too.
 */

export const HOMES_KEY = "planner-homes-v1";
/** Which Home the dashboard/entry gate last opened. */
export const ACTIVE_HOME_ID_KEY = "planner-active-home-v1";
/**
 * Which floor is active *within* each Home, as `{ [homeId]: floorId }`.
 *
 * Per-home rather than the single global pointer floors.ts used, which only
 * worked because there was exactly one building. Kept out of the homes blob
 * itself for the same reason the old key was: switching floors shouldn't
 * re-serialize every room in every home.
 */
export const ACTIVE_FLOOR_BY_HOME_KEY = "planner-active-floor-by-home-v1";

/** Pre-Home key, read-only here -- consulted only as a migration source. */
const LEGACY_FLOORS_KEY = MULTI_FLOORS_KEY;
/** Pre-floors key, the legacy of the legacy. */
const LEGACY_ROOMS_KEY = "planner-multi-rooms";

/**
 * Position-based default name, same convention as defaultFloorName. Unlike
 * floors -- which are physically ordered, so "Ground Floor"/"1st Floor" is
 * meaningful -- homes have no inherent order, so this is just a stable
 * numbering that re-numbers itself if one is deleted.
 */
export function defaultHomeName(index: number, lang: Lang): string {
  if (index === 0) return lang === "de" ? "Mein Zuhause" : "My Home";
  return lang === "de" ? `Zuhause ${index + 1}` : `Home ${index + 1}`;
}

export function homeDisplayName(home: Home, index: number, lang: Lang): string {
  return home.name ?? defaultHomeName(index, lang);
}

/**
 * A new Home always starts with one empty ground floor (decided 2026-08-03).
 * It opens straight into a usable floor with the add-room sidebar, and the
 * overview assumes an active floor exists.
 *
 * Note this does NOT contradict the "a route must never create data just by
 * being visited" rule -- creating on an explicit "create" click is exactly
 * where creation belongs.
 */
export function createHome(floors: Floor[] = [createFloor()], name: string | null = null): Home {
  return { id: crypto.randomUUID(), name, floors };
}

/** Total rooms across every floor -- for the dashboard row's summary. */
export function countRooms(home: Home): number {
  return home.floors.reduce((n, f) => n + f.rooms.length, 0);
}

/** Total placed furniture across every room of every floor. */
export function countItems(home: Home): number {
  return home.floors.reduce((n, f) => n + f.rooms.reduce((m, r) => m + r.items.length, 0), 0);
}

/**
 * Reads the saved homes, migrating an older generation in place the first
 * time it's encountered. Returns null only when there is genuinely nothing
 * saved under ANY generation -- a saved `[]` is a real answer and comes back
 * as `[]`, never as null.
 */
export function loadHomes(): Home[] | null {
  if (typeof window === "undefined") return null;

  flushPendingSaves();

  // Each home, floor and room is judged on its own (lib/saved-data.ts). User-supplied *files* go
  // through planner-schema.ts's far stricter zod schemas instead.
  const readable = (entries: unknown[]) =>
    entries.map(readHome).filter((h): h is Home => h !== null);
  const saved = readEntries(HOMES_KEY);
  if (Array.isArray(saved)) return readable(saved);

  // Reaching here means the current key is absent or unparseable -- never
  // that it holds a deliberately-empty store. Migrating on an empty-but-
  // present store is precisely what used to resurrect deleted floors.
  const legacyFloors = readEntries(LEGACY_FLOORS_KEY);
  if (Array.isArray(legacyFloors)) {
    // An empty building migrates to zero homes, not to one empty home:
    // "I deleted everything" has to survive the migration intact. Migrated as stored, damaged
    // entries included, so those are kept and reported like any others.
    const migrated = legacyFloors.length > 0 ? [createHome(legacyFloors as Floor[])] : [];
    saveHomes(migrated);
    return readable(migrated);
  }

  const legacyRooms = readEntries(LEGACY_ROOMS_KEY);
  if (Array.isArray(legacyRooms)) {
    const migrated = [createHome([createFloor(legacyRooms as RoomLayout[])])];
    saveHomes(migrated);
    return readable(migrated);
  }

  return null;
}

/**
 * Writes the homes, putting back whatever in the store couldn't be read. False when it didn't go
 * through, which is reported with `changed` as the copy to download.
 */
export function saveHomes(homes: Home[], changed?: Home): boolean {
  if (typeof window === "undefined") return false;
  const backup = () => (changed ? homeBackup(changed) : null);
  const stored = entriesToKeep(HOMES_KEY, backup);
  if (stored === false) return false;
  return saveOrReport(HOMES_KEY, JSON.stringify(homesWithUnreadable(stored, homes)), backup);
}

export function findHome(homeId: string): Home | null {
  return (loadHomes() ?? []).find((h) => h.id === homeId) ?? null;
}

export function addHome(home: Home): boolean {
  return saveHomes([...(loadHomes() ?? []), home], home);
}

/** No-ops on an unknown id, for the same reason updateSingleRoom does: the
 * editor's save-back effect fires on every state change, and a home deleted
 * in another tab must not be resurrected by the next keystroke. */
export function updateHome(homeId: string, patch: Partial<Home>): void {
  const homes = loadHomes();
  const home = homes?.find((h) => h.id === homeId);
  if (!homes || !home) return;
  const changed = { ...home, ...patch };
  saveHomes(
    homes.map((h) => (h.id === homeId ? changed : h)),
    changed,
  );
}

export function removeHome(homeId: string): void {
  const homes = loadHomes();
  if (!homes) return;
  saveHomes(homes.filter((h) => h.id !== homeId));
}

/** Finds which home owns a room, for resolving a room id to its home. */
export function findHomeIdForRoom(homes: Home[], roomId: string): string | null {
  for (const home of homes) {
    for (const floor of home.floors) {
      if (floor.rooms.some((r) => r.id === roomId)) return home.id;
    }
  }
  return null;
}

export function loadActiveHomeId(homes: Home[]): string {
  if (homes.length === 0) return "";
  if (typeof window !== "undefined") {
    const saved = window.localStorage.getItem(ACTIVE_HOME_ID_KEY);
    if (saved && homes.some((h) => h.id === saved)) return saved;
  }
  return homes[0].id;
}

export function saveActiveHomeId(id: string): void {
  if (typeof window === "undefined") return;
  writeStorage(ACTIVE_HOME_ID_KEY, id);
}

function readActiveFloorMap(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(ACTIVE_FLOOR_BY_HOME_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, string>;
    }
  } catch {
    // Unparseable -- fall through to the first-floor default.
  }
  return {};
}

/** Falls back to the home's first floor when nothing is saved, or when the
 * saved floor no longer exists (deleted here or in another tab). */
export function loadActiveFloorId(home: Home): string {
  if (home.floors.length === 0) return "";
  const saved = readActiveFloorMap()[home.id];
  if (saved && home.floors.some((f) => f.id === saved)) return saved;
  return home.floors[0].id;
}

export function saveActiveFloorId(homeId: string, floorId: string): void {
  if (typeof window === "undefined") return;
  const map = readActiveFloorMap();
  map[homeId] = floorId;
  writeStorage(ACTIVE_FLOOR_BY_HOME_KEY, JSON.stringify(map));
}

/** A home read out of a file: everything a Home has except an identity,
 * which the importer supplies (see homeImportSchema for why). */
export interface ImportedHome {
  name: string | null;
  floors: Floor[];
}

/**
 * Best-effort parse of an imported JSON file into a whole Home.
 *
 * Accepts four generations, newest first, so nothing anyone has ever
 * exported from this app stops working:
 *
 *   { name, floors }   a Home export (name preserved)
 *   { floors, ... }    a floors export, with or without a bundled catalog
 *   Floor[]            a bare floors export
 *   RoomLayout[]       a pre-floors export -> one floor
 *
 * Only the first carries a name; everything older becomes an un-named home
 * and picks up the position-based default, which is the same thing that
 * happens to a home created from scratch.
 */
export function parseImportedHome(raw: unknown): ImportedHome | null {
  const asHome = homeImportSchema.safeParse(raw);
  if (asHome.success) {
    return { name: asHome.data.name ?? null, floors: asHome.data.floors as Floor[] };
  }
  const floors = parseImportedFloors(raw);
  return floors ? { name: null, floors } : null;
}

/**
 * The same floors with fresh floor and room ids.
 *
 * Used when a file becomes a *new* home rather than replacing one: without
 * it, importing the same file twice leaves two homes sharing room ids, and
 * anything that resolves a room id across homes (the /rooms/$roomId
 * redirect, the one-time lastActive upgrade) would land on whichever it
 * happened to find first.
 */
export function withFreshIds(floors: Floor[]): Floor[] {
  return floors.map((floor) => ({
    ...floor,
    id: crypto.randomUUID(),
    rooms: floor.rooms.map((room) => ({ ...room, id: crypto.randomUUID() })),
  }));
}
