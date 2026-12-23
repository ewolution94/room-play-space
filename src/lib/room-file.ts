import { formatZodError, importSchema } from "@/lib/planner-schema";
import type { ImportValidationResult, Lang, Snapshot } from "@/types/planner";

/** A room as the file it's exported to (and as a share link carries it). */
export const roomFile = ({ roomW, roomL, openings, items, ...surfaces }: Snapshot) => ({
  version: 3,
  room: { width: roomW, length: roomL },
  openings,
  items,
  ...surfaces,
});

const summary = (
  room: { width: number; length: number },
  items: number,
  openings: number,
  lang: Lang,
): string[] => [
  `${room.width} × ${room.length} cm`,
  lang === "de" ? `${items} Objekte` : `${items} items`,
  lang === "de" ? `${openings} Öffnungen` : `${openings} openings`,
];

export const summarizeRoom = (room: Snapshot, lang: Lang) =>
  summary({ width: room.roomW, length: room.roomL }, room.items.length, room.openings.length, lang);

/** What a file holds, or what's wrong with it, before anything is changed. */
export function checkRoomFile(raw: unknown, lang: Lang): ImportValidationResult {
  try {
    const { room, items, openings } = importSchema.parse(raw);
    const size = { width: Math.round(room.width), length: Math.round(room.length) };
    return { ok: true, summaryLines: summary(size, items.length, openings.length, lang) };
  } catch (err) {
    return { ok: false, error: formatZodError(err) };
  }
}
