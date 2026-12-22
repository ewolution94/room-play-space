/**
 * Every write to localStorage goes through here, because a write can fail: the browser's quota is
 * full, or storage is switched off. Unguarded, that exception surfaced inside a React effect and
 * replaced the whole editor with "This page didn't load", mid-drag.
 *
 * - `writeStorage` is for preferences: a failed write costs nothing worth a message.
 * - `saveOrReport` is for people's work: a failure is announced (components/SaveFailedNotice.tsx)
 *   with a copy of the unsaved work to download.
 */

/** A file that holds the work a failed save couldn't store. */
export interface Backup {
  filename: string;
  json: unknown;
}

export function writeStorage(key: string, value: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

/** The stores whose last write failed, each with what it couldn't store. */
const failed = new Map<string, Backup | null>();
type Listener = (backup: Backup | null | undefined) => void;
const listeners = new Set<Listener>();

/** undefined = everything is saved; otherwise the latest failure's backup, if it has one. */
function currentFailure(): Backup | null | undefined {
  return failed.size === 0 ? undefined : [...failed.values()].at(-1);
}

function announce() {
  // Deferred: some saves run inside a React state updater, where a listener mustn't set state.
  queueMicrotask(() => listeners.forEach((listener) => listener(currentFailure())));
}

export function onSaveFailure(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function reportSaveFailure(key: string, backup: Backup | null = null): void {
  failed.delete(key);
  failed.set(key, backup);
  announce();
}

export function saveOrReport(key: string, value: string, backup?: () => Backup | null): boolean {
  if (typeof window === "undefined") return false;
  if (!writeStorage(key, value)) {
    reportSaveFailure(key, backup?.() ?? null);
    return false;
  }
  if (failed.delete(key)) announce();
  return true;
}
