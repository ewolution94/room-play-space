import type { RoomLayout } from "@/types/planner";
import { roomBackup } from "@/lib/backup";
import { flushPendingSaves } from "@/lib/pending-save";
import { entriesToKeep, readEntries, readRoom, withUnreadable } from "@/lib/saved-data";
import { saveOrReport } from "@/lib/storage";

/**
 * Standalone single-room persistence -- the storage half of keeping
 * "one room on its own" genuinely separate from "a room inside a floor."
 *
 * Until this module existed there was no data-model concept of a bare
 * room at all: every room the dashboard created was wrapped in a one-room
 * `Floor` and appended to lib/floors.ts's `planner-multi-floors` array, so
 * a "single room" was indistinguishable from a real multi-room floor plan
 * -- it showed up in the floor switcher, it got a "Back to Overview" button
 * pointing into the multi-room UI, and every single room ever created added
 * another floor to that list. This key holds `RoomLayout[]` directly, with
 * no Floor wrapper and no active-floor pointer, and is read/written
 * exclusively by the `/room/$roomId` (singular) route. The Home routes
 * (`/home/$homeId` and `/home/$homeId/room/$roomId`) never touch it, and
 * nothing here ever touches the homes store -- the two systems share the
 * RoomLayout *type* and nothing else.
 *
 * A RoomLayout's `x`/`y`/`rotation` (its position in the multi-room overview
 * grid) are meaningless for a standalone room -- addSingleRoom() below pins
 * them to 0 on the way in rather than trusting each call site to remember.
 *
 * No migration: rooms created as one-room floors before this split stay
 * ordinary floors inside a home. They're harmless there, and detecting
 * "which of these floors was secretly meant to be a single room" is
 * guesswork -- a floor of one is a legitimate thing to have built on
 * purpose.
 */

export const SINGLE_ROOMS_KEY = "planner-single-rooms";

/**
 * Returns [] rather than null when nothing is saved -- unlike loadFloors(),
 * "no single rooms yet" needs no special-casing by callers (there's no
 * showcase content to generate on an empty store, the dashboard just shows
 * an empty state), so a plain array keeps every call site simpler.
 */
export function loadSingleRooms(): RoomLayout[] {
  if (typeof window === "undefined") return [];
  flushPendingSaves();
  const saved = readEntries(SINGLE_ROOMS_KEY);
  if (!Array.isArray(saved)) return [];
  return saved.map(readRoom).filter((r): r is RoomLayout => r !== null);
}

/**
 * Writes the rooms, putting back whatever in the store couldn't be read (lib/saved-data.ts).
 * False when it didn't go through, which is reported with `changed` as the copy to download.
 */
export function saveSingleRooms(rooms: RoomLayout[], changed?: RoomLayout): boolean {
  if (typeof window === "undefined") return false;
  const backup = () => (changed ? roomBackup(changed) : null);
  const stored = entriesToKeep(SINGLE_ROOMS_KEY, backup);
  if (stored === false) return false;
  const all = withUnreadable(stored, rooms, readRoom);
  return saveOrReport(SINGLE_ROOMS_KEY, JSON.stringify(all), backup);
}

export function findSingleRoom(roomId: string): RoomLayout | null {
  return loadSingleRooms().find((r) => r.id === roomId) ?? null;
}

/**
 * Pins the overview-grid position/rotation rather than trusting the caller:
 * both room builders (createRoomLayout/createRoomLayoutWithCorners in
 * multi-room-actions.ts) default to searching for a free spot among sibling
 * rooms, which is meaningless here and would leave a standalone room
 * carrying an arbitrary grid coordinate into any later export.
 */
export function addSingleRoom(room: RoomLayout): boolean {
  const added = { ...room, x: 0, y: 0, rotation: 0 };
  return saveSingleRooms([...loadSingleRooms(), added], added);
}

/**
 * No-op when the room isn't in this store. That matters for the editor's
 * save-back effect (use-room-planner.ts), which fires on every state
 * change: a room that has since been deleted in another tab must not be
 * silently resurrected by the next keystroke.
 */
export function updateSingleRoom(roomId: string, patch: Partial<RoomLayout>): void {
  const rooms = loadSingleRooms();
  const room = rooms.find((r) => r.id === roomId);
  if (!room) return;
  const changed = { ...room, ...patch };
  saveSingleRooms(
    rooms.map((r) => (r.id === roomId ? changed : r)),
    changed,
  );
}

export function removeSingleRoom(roomId: string): void {
  saveSingleRooms(loadSingleRooms().filter((r) => r.id !== roomId));
}
