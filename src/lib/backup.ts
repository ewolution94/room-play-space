import type { Home, RoomLayout } from "@/types/planner";
import type { Backup } from "@/lib/storage";
import { buildExportFilename } from "@/lib/export-filename";

/** A room as the file "File → Export" writes, so "File → Import" takes it back. */
export function roomBackup(room: RoomLayout): Backup {
  return {
    filename: buildExportFilename(room.name),
    json: {
      version: 3,
      room: { width: room.width, length: room.length },
      openings: room.openings,
      items: room.items,
      corners: room.corners,
      wallColors: room.wallColors,
      flooring: room.flooring,
      ceilingHeight: room.ceilingHeight,
      wallSlopes: room.wallSlopes,
    },
  };
}

/** A whole home, as "Export → This home" writes it. */
export function homeBackup(home: Home): Backup {
  return {
    filename: buildExportFilename(home.name ?? "home"),
    json: { name: home.name, floors: home.floors },
  };
}
