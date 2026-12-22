import { HOMES_KEY, loadHomes } from "@/lib/homes";
import { SINGLE_ROOMS_KEY, loadSingleRooms } from "@/lib/single-rooms";
import { CUSTOM_CATALOG_KEY, loadCustomCatalog, readCatalogItem } from "@/lib/custom-catalog";
import {
  UNREADABLE_KEY,
  readEntries,
  readRoom,
  readSetAside,
  unreadableInHomes,
} from "@/lib/saved-data";
import { writeStorage } from "@/lib/storage";

/** Everything saved on this device that this app can't read, exactly as it's stored. */
export function loadUnreadable(): unknown[] {
  if (typeof window === "undefined") return [];
  const aside = readSetAside();
  const inStore = (key: string, pick: (entries: unknown[]) => unknown[]) => {
    const entries = readEntries(key);
    if (entries === null) return [];
    if (entries !== "broken") return pick(entries);
    const raw = window.localStorage.getItem(key)!;
    return aside.includes(raw) ? [] : [raw];
  };
  return [
    ...inStore(SINGLE_ROOMS_KEY, (all) => all.filter((r) => readRoom(r) === null)),
    ...inStore(HOMES_KEY, unreadableInHomes),
    ...inStore(CUSTOM_CATALOG_KEY, (all) => all.filter((i) => readCatalogItem(i) === null)),
    ...aside,
  ];
}

/** Removes it all, leaving only what can be read. Only ever on the person's own request. */
export function removeUnreadable(): void {
  if (typeof window === "undefined") return;
  // Read first, then written straight to the store: the normal saves would put it back.
  const stores: [string, unknown[] | null][] = [
    [SINGLE_ROOMS_KEY, loadSingleRooms()],
    [HOMES_KEY, loadHomes()],
    [CUSTOM_CATALOG_KEY, loadCustomCatalog()],
  ];
  for (const [key, readable] of stores) {
    if (window.localStorage.getItem(key) === null || readable === null) continue;
    writeStorage(key, JSON.stringify(readable));
  }
  window.localStorage.removeItem(UNREADABLE_KEY);
}
