import { addHome, homeDisplayName, loadHomes, withFreshIds } from "@/lib/homes";
import { addSingleRoom, loadSingleRooms } from "@/lib/single-rooms";
import type { Home, Lang, RoomLayout } from "@/types/planner";

/** "Kitchen (Copy)", then "Kitchen (Copy 2)": the first that isn't taken. */
export function copyName(name: string, taken: string[], lang: Lang): string {
  const word = lang === "de" ? "Kopie" : "Copy";
  // A copy of a copy is the next copy, not "Kitchen (Copy) (Copy)".
  const base = name.replace(new RegExp(` \\(${word}(?: \\d+)?\\)$`), "").slice(0, 85);
  for (let n = 1; ; n++) {
    const candidate = `${base} (${word}${n > 1 ? ` ${n}` : ""})`;
    if (!taken.includes(candidate)) return candidate;
  }
}

/** A second home with everything in it, saved. null when the storage is full. */
export function duplicateHome(homeId: string, lang: Lang): Home | null {
  const homes = loadHomes() ?? [];
  const index = homes.findIndex((h) => h.id === homeId);
  if (index < 0) return null;
  const names = homes.map((h, i) => homeDisplayName(h, i, lang));
  const copy: Home = {
    ...homes[index],
    id: crypto.randomUUID(),
    name: copyName(names[index], names, lang),
    floors: withFreshIds(homes[index].floors),
  };
  return addHome(copy) ? copy : null;
}

/** The same for a single room. */
export function duplicateSingleRoom(roomId: string, lang: Lang): RoomLayout | null {
  const rooms = loadSingleRooms();
  const room = rooms.find((r) => r.id === roomId);
  if (!room) return null;
  const name = copyName(
    room.name,
    rooms.map((r) => r.name),
    lang,
  );
  const copy = { ...room, id: crypto.randomUUID(), name };
  return addSingleRoom(copy) ? copy : null;
}
