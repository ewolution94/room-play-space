/**
 * Saves that wait for a pause.
 *
 * The editors save whenever their state changes, and during a drag that is every pointer move:
 * the whole store was read, rebuilt and written 60 times a second. Here a save waits until
 * nothing has changed for a moment, so a drag is written once, when it's let go.
 *
 * Nothing may be lost to the wait, so whatever is pending runs early when
 * - a store is about to be read (lib/homes.ts, lib/single-rooms.ts call flushPendingSaves), which
 *   covers going from a floor to a room right after moving it, and
 * - the page is hidden or left.
 */
export const SAVE_DELAY_MS = 250;

const pending = new Map<string, () => void>();
let timer: ReturnType<typeof setTimeout> | null = null;
let listening = false;

export function scheduleSave(key: string, save: () => void): void {
  pending.set(key, save);
  if (timer !== null) clearTimeout(timer);
  timer = setTimeout(flushPendingSaves, SAVE_DELAY_MS);
  if (listening || typeof document === "undefined") return;
  listening = true;
  window.addEventListener("pagehide", flushPendingSaves);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushPendingSaves();
  });
}

export function flushPendingSaves(): void {
  if (pending.size === 0) return;
  const saves = [...pending.values()];
  // Emptied first: a save reads the store it patches, which flushes again.
  cancelPendingSaves();
  for (const save of saves) save();
}

/** For "Reset everything": what's pending must not come back after the wipe. */
export function cancelPendingSaves(): void {
  pending.clear();
  if (timer !== null) clearTimeout(timer);
  timer = null;
}
