import { rectilinearPolygonRects } from "@/lib/planner-math";
import type { Point, RoomLayout } from "@/types/planner";

/** A room's outline in its own centimetres: its corners, or the rectangle older rooms are. */
export function roomPolygon(room: Pick<RoomLayout, "width" | "length" | "corners">): Point[] {
  if (room.corners && room.corners.length >= 3) return room.corners;
  return [
    { x: 0, y: 0 },
    { x: room.width, y: 0 },
    { x: room.width, y: room.length },
    { x: 0, y: room.length },
  ];
}

/** The largest rectangle inside a room's outline: where its name goes, never in an L's notch. */
export function largestRect(corners: Point[]) {
  return rectilinearPolygonRects(corners).reduce((best, r) =>
    r.width * r.height > best.width * best.height ? r : best,
  );
}
