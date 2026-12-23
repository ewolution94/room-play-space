import type { RoomInstance3D } from "@/scene/types";
import {
  computeAutoOpenIntervals,
  computeRoomConnectivity,
  resolveEffectiveOpenIntervals,
} from "@/lib/room-adjacency";
import { roomPolygon } from "@/lib/room-shape";
import type { Lang, RoomLayout } from "@/types/planner";

/** A floor's rooms for the 3D view, each with the walls that are open to a neighbour. */
export function roomInstances(rooms: RoomLayout[]): RoomInstance3D[] {
  const open = computeAutoOpenIntervals(rooms);
  return rooms.map((room) => {
    const corners = roomPolygon(room);
    return {
      id: room.id,
      x: room.x,
      y: room.y,
      width: room.width,
      length: room.length,
      corners,
      items: room.items,
      openings: room.openings,
      wallColors: room.wallColors ?? {},
      openWalls: resolveEffectiveOpenIntervals(room, corners, open.get(room.id) ?? new Map()),
      flooring: room.flooring,
      ceilingHeight: room.ceilingHeight,
      wallSlopes: room.wallSlopes,
    };
  });
}

/** Why a floor can't be shown in 3D yet, or null: every room has to be reachable from every other. */
export function whyNo3d(rooms: RoomLayout[], lang: Lang): string | null {
  const de = lang === "de";
  if (rooms.length === 0) return de ? "Füge zuerst Räume hinzu." : "Add some rooms first.";
  const { isFullyConnected, isolatedRoomIds } = computeRoomConnectivity(rooms);
  if (isFullyConnected) return null;
  const names = rooms.filter((r) => isolatedRoomIds.includes(r.id)).map((r) => r.name);
  if (names.length > 0) {
    return `${de ? "Noch nicht verbunden" : "Not yet connected"}: ${names.join(", ")}`;
  }
  return de
    ? "Die Räume bilden noch getrennte Gruppen. Verbinde sie, um die 3D-Ansicht freizuschalten."
    : "Your rooms form separate groups. Connect them to unlock the 3D view.";
}
