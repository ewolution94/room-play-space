import { homeImportSchema } from "@/lib/planner-schema";
import type { Floor, Home, RoomLayout } from "@/types/planner";

/**
 * A home as a share link carries it (lib/share.ts), and back. A link should be short enough to paste
 * anywhere, and the ids are most of it: random letters don't compress. So they're counted instead, and
 * lengths are rounded to a tenth of a millimetre.
 */
export function homeToShare(name: string, home: Pick<Home, "floors">): unknown {
  let next = 0;
  const id = () => (next++).toString(36);
  return round({
    name,
    floors: home.floors.map((floor) => ({
      id: id(),
      name: floor.name,
      rooms: floor.rooms.map((room) => {
        const items = new Map(room.items.map((it) => [it.id, id()]));
        return {
          ...room,
          id: id(),
          openings: room.openings.map((o) => ({ ...o, id: id() })),
          items: room.items.map((it) => ({
            ...it,
            id: items.get(it.id),
            placedOnId: it.placedOnId && items.get(it.placedOnId),
          })),
        };
      }),
    })),
  });
}

function round(value: unknown): unknown {
  if (typeof value === "number") return Math.round(value * 100) / 100;
  if (Array.isArray(value)) return value.map(round);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, round(v)]));
}

/** The home in a link, or what's wrong with it. */
export function homeFromShare(
  raw: unknown,
): { ok: true; name: string | null; floors: Floor[] } | { ok: false; error: unknown } {
  const parsed = homeImportSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error };
  const { name, floors } = parsed.data;
  // Every item and opening needs an id here; a file may leave them out.
  const named = <T extends { id?: string }>(entries: T[]) =>
    entries.map((entry) => ({ ...entry, id: entry.id ?? crypto.randomUUID() }));
  return {
    ok: true,
    name: name?.trim() || null,
    floors: floors.map((floor) => ({
      id: floor.id,
      name: floor.name ?? null,
      rooms: floor.rooms.map((room): RoomLayout => ({
        ...room,
        items: named(room.items),
        openings: named(room.openings),
      })),
    })),
  };
}
