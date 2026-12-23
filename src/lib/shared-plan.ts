import { homeFromShare } from "@/lib/home-share";
import { COLOR_REGEX, formatZodError, importSchema } from "@/lib/planner-schema";
import { importedRoomContents, type ImportedRoomContents } from "@/lib/room-import";
import { ShareLinkError, decodeShare, shareKind } from "@/lib/share";
import type { Floor } from "@/types/planner";

/** A shared room's colour when its link carries none. */
const FALLBACK_COLOR = "#14b8a6";

export type SharedPlan =
  | { kind: "room"; name: string | null; color: string; room: ImportedRoomContents }
  | { kind: "home"; name: string | null; floors: Floor[] };

/** What a share link holds, checked like any other import, or why it can't be opened. */
export async function readSharedPlan(
  fragment: string,
): Promise<{ plan: SharedPlan } | { reason?: string }> {
  try {
    const raw = await decodeShare(fragment);
    if (shareKind(fragment) === "home") {
      const home = homeFromShare(raw);
      return home.ok
        ? { plan: { kind: "home", name: home.name, floors: home.floors } }
        : { reason: formatZodError(home.error) };
    }
    const parsed = importSchema.safeParse(raw);
    if (!parsed.success) return { reason: formatZodError(parsed.error) };
    // Name and colour aren't part of a room file, so the schema ignores them; checked here.
    const { name, color } = Object(raw) as { name?: unknown; color?: unknown };
    return {
      plan: {
        kind: "room",
        name: (typeof name === "string" && name.trim().slice(0, 100)) || null,
        color: typeof color === "string" && COLOR_REGEX.test(color) ? color : FALLBACK_COLOR,
        room: importedRoomContents(parsed.data),
      },
    };
  } catch (err) {
    return { reason: err instanceof ShareLinkError ? err.message : undefined };
  }
}
