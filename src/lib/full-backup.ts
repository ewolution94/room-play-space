import {
  CUSTOM_CATALOG_KEY,
  loadCustomCatalog,
  readCatalogItem,
  saveCustomCatalog,
} from "@/lib/custom-catalog";
import { downloadJson } from "@/lib/download";
import { copyName } from "@/lib/duplicate";
import { todayStamp } from "@/lib/export-filename";
import { HOMES_KEY, loadHomes, saveHomes } from "@/lib/homes";
import { readHome, readRoom } from "@/lib/saved-data";
import { SINGLE_ROOMS_KEY, loadSingleRooms, saveSingleRooms } from "@/lib/single-rooms";
import { writeStorage } from "@/lib/storage";
import type { CustomCatalogItem, Home, Lang, RoomLayout } from "@/types/planner";

/**
 * Everything someone made in PLANUM, in one file: their homes, rooms and own catalogue, and with a
 * restore into an empty browser, their settings.
 *
 * Restoring adds and never overwrites: what's here already stays, and a plan that has changed since the
 * backup comes back as a copy next to it. Nothing on this device can be lost by it.
 */

const MARK = "planum-backup";
const SETTINGS_KEYS = ["planner-settings-v1", "planner-theme", "planner-palette"];
const LAST_BACKUP_KEY = "planner-last-backup-v1";

export interface Plans {
  homes: Home[];
  rooms: RoomLayout[];
  catalog: CustomCatalogItem[];
}

interface BackupFile extends Plans {
  type: typeof MARK;
  version: 1;
  savedAt: string;
  /** As they're stored, by key. */
  settings: Record<string, string>;
}

const loadPlans = (): Plans => ({
  homes: loadHomes() ?? [],
  rooms: loadSingleRooms(),
  catalog: loadCustomCatalog(),
});

export function buildBackup(now = new Date()): { filename: string; json: BackupFile } {
  const settings: Record<string, string> = {};
  for (const key of SETTINGS_KEYS) {
    const value = window.localStorage.getItem(key);
    if (value !== null) settings[key] = value;
  }
  return {
    filename: `planum-backup-${todayStamp()}.json`,
    json: { type: MARK, version: 1, savedAt: now.toISOString(), ...loadPlans(), settings },
  };
}

export function downloadBackup(): void {
  const now = new Date();
  const { filename, json } = buildBackup(now);
  downloadJson(filename, json);
  writeStorage(LAST_BACKUP_KEY, now.toISOString());
}

/** When this device last wrote a backup. */
export function lastBackup(): Date | null {
  const at = new Date(window.localStorage.getItem(LAST_BACKUP_KEY) ?? "");
  return Number.isNaN(at.getTime()) ? null : at;
}

export interface ReadBackup extends Plans {
  savedAt: Date | null;
  settings: Record<string, string>;
  /** Entries in the file that can't be read. */
  damaged: number;
}

/**
 * A backup file's contents, or null when it isn't one. Each entry is judged on its own and by the same
 * measure as the store's (lib/saved-data.ts): one damaged room doesn't cost the rest.
 */
export function readBackup(raw: unknown): ReadBackup | null {
  if (typeof raw !== "object" || raw === null) return null;
  const file = raw as Record<string, unknown>;
  if (file.type !== MARK) return null;
  let damaged = 0;
  const read = <T>(entries: unknown, one: (v: unknown) => T | null): T[] =>
    (Array.isArray(entries) ? entries : []).flatMap((entry) => {
      const value = one(entry);
      if (value === null) damaged++;
      return value === null ? [] : [value];
    });
  const homes = read(file.homes, readHome);
  const rooms = read(file.rooms, readRoom);
  const catalog = read(file.catalog, readCatalogItem);
  const savedAt = new Date(typeof file.savedAt === "string" ? file.savedAt : "");
  const stored = Object(file.settings) as Record<string, unknown>;
  const settings = Object.fromEntries(
    SETTINGS_KEYS.flatMap((key) => {
      const value = stored[key];
      return typeof value === "string" ? [[key, value]] : [];
    }),
  );
  return {
    homes,
    rooms,
    catalog,
    settings,
    damaged,
    savedAt: Number.isNaN(savedAt.getTime()) ? null : savedAt,
  };
}

/** Whether two plans hold the same, whatever order their fields are in. */
function same(a: unknown, b: unknown): boolean {
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return a === b;
  // An absent field and an undefined one are the same thing once stored.
  const keys = (o: object) =>
    Object.keys(o).filter((k) => (o as Record<string, unknown>)[k] !== undefined);
  const mine = keys(a);
  return (
    Array.isArray(a) === Array.isArray(b) &&
    mine.length === keys(b).length &&
    mine.every((k) => same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
  );
}

const roomContents = (room: RoomLayout) => ({ ...room, id: undefined, name: undefined });
const homeContents = (home: Home) =>
  home.floors.map((floor) => [
    floor.name,
    floor.rooms.map((room) => ({ ...roomContents(room), name: room.name })),
  ]);

export interface Merged extends Plans {
  /** How many of the backup's entries are new here, come back as a copy, or are here already. */
  added: number;
  copies: number;
  known: number;
  newCatalog: number;
}

/** What's here with the backup's plans added. */
export function mergeBackup(
  here: Plans,
  backup: Plans,
  lang: Lang,
  newId: () => string = () => crypto.randomUUID(),
): Merged {
  const counts = { added: 0, copies: 0, known: 0 };
  const merge = <T extends { id: string }>(
    mine: T[],
    theirs: T[],
    /** What's in it, without the names and ids a copy gets of its own. */
    contents: (entry: T) => unknown,
    copy: (entry: T) => T,
  ): T[] => {
    const all = [...mine];
    for (const entry of theirs) {
      if (!mine.some((m) => m.id === entry.id)) {
        counts.added++;
        all.push(entry);
      } else if (mine.some((m) => same(contents(m), contents(entry)))) {
        // Also when it's the copy an earlier restore made.
        counts.known++;
      } else {
        counts.copies++;
        all.push(copy(entry));
      }
    }
    return all;
  };
  const newCatalog = backup.catalog.filter((c) => !here.catalog.some((mine) => mine.id === c.id));
  return {
    homes: merge(here.homes, backup.homes, homeContents, (home) => ({
      ...home,
      id: newId(),
      name:
        home.name &&
        copyName(
          home.name,
          here.homes.map((h) => h.name ?? ""),
          lang,
        ),
      floors: home.floors.map((floor) => ({
        ...floor,
        id: newId(),
        rooms: floor.rooms.map((room) => ({ ...room, id: newId() })),
      })),
    })),
    rooms: merge(here.rooms, backup.rooms, roomContents, (room) => ({
      ...room,
      id: newId(),
      name: copyName(
        room.name,
        here.rooms.map((r) => r.name),
        lang,
      ),
    })),
    // A changed catalogue entry stays as it is here: two that differ by a centimetre only confuse.
    catalog: [...here.catalog, ...newCatalog],
    newCatalog: newCatalog.length,
    ...counts,
  };
}

/** What restoring this backup would do, before it does it. */
export const previewRestore = (backup: ReadBackup, lang: Lang): Merged =>
  mergeBackup(loadPlans(), backup, lang);

/**
 * Adds the backup to what's here, all of it or nothing: when the storage is full, everything goes back
 * to how it was. False when it didn't fit.
 */
export function restoreBackup(backup: ReadBackup, lang: Lang): boolean {
  const here = loadPlans();
  const empty = here.homes.length + here.rooms.length + here.catalog.length === 0;
  const merged = mergeBackup(here, backup, lang);
  const keys = [HOMES_KEY, SINGLE_ROOMS_KEY, CUSTOM_CATALOG_KEY];
  const before = keys.map((key) => window.localStorage.getItem(key));
  const saved =
    saveHomes(merged.homes) && saveSingleRooms(merged.rooms) && saveCustomCatalog(merged.catalog);
  if (!saved) {
    // Emptied first, or putting back a larger value could fail for the same reason.
    keys.forEach((key) => window.localStorage.removeItem(key));
    keys.forEach((key, i) => before[i] !== null && writeStorage(key, before[i]));
    // Everything is as it was: this also takes back the "couldn't save" notice.
    saveHomes(here.homes);
    saveSingleRooms(here.rooms);
    saveCustomCatalog(here.catalog);
    return false;
  }
  // On a new device the settings come along; where there's work already, its own stay.
  if (empty) for (const [key, value] of Object.entries(backup.settings)) writeStorage(key, value);
  return true;
}
