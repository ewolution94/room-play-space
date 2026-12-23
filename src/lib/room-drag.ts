import { FLOOR_L, FLOOR_W } from "@/lib/multi-room-actions";
import { rectilinearPolygonsOverlap, resolveSweptMove } from "@/lib/planner-math";
import { globalCorners } from "@/lib/room-adjacency";
import type { Point, RoomLayout } from "@/types/planner";

/** Moving rooms on a home's floor, as plain functions: rooms in, rooms out. */

export interface RoomMove {
  start: Map<string, Point>;
}

export function grabRooms(rooms: RoomLayout[], ids: string[]): RoomMove {
  const start = new Map<string, Point>();
  for (const r of rooms) if (ids.includes(r.id)) start.set(r.id, { x: r.x, y: r.y });
  return { start };
}

const onFloor = (room: RoomLayout, x: number, y: number): Point => ({
  x: Math.max(0, Math.min(FLOOR_W - room.width, x)),
  y: Math.max(0, Math.min(FLOOR_L - room.length, y)),
});

/** Rooms collide by their real shape, so one fits into the notch of an L. */
const overlapsAny = (room: RoomLayout, rooms: RoomLayout[], moving: ReadonlySet<string>) => {
  const corners = globalCorners(room);
  return rooms.some(
    (other) => !moving.has(other.id) && rectilinearPolygonsOverlap(corners, globalCorners(other)),
  );
};

/**
 * The rooms moved by `way` from where they began. Each is held up on its own, so one that snags slides
 * while the rest go on. Where it can't be, it goes as far along the way there as it can: at a low zoom one
 * step of the pointer is long, and stopping at the last free step would leave a gap.
 *
 * `blocked` are the rooms that couldn't move at all.
 */
export function moveRooms(
  rooms: RoomLayout[],
  move: RoomMove,
  way: Point,
  collision: boolean,
): { rooms: RoomLayout[]; blocked: string[] } {
  const moving = new Set(move.start.keys());
  const blocked: string[] = [];
  let next = rooms;
  for (const [id, start] of move.start) {
    const room = next.find((r) => r.id === id);
    if (!room) continue;
    const now = next;
    const spot = resolveSweptMove(
      { x: room.x, y: room.y },
      onFloor(room, start.x + way.x, start.y + way.y),
      (x, y) => collision && overlapsAny({ ...room, x, y }, now, moving),
      (x, y) => onFloor(room, x, y),
    );
    if (spot) next = next.map((r) => (r.id === id ? { ...r, x: spot.x, y: spot.y } : r));
    else blocked.push(id);
  }
  return { rooms: next, blocked };
}

/** The arrow keys: all of them by a small way, or none. */
export function nudgeRooms(
  rooms: RoomLayout[],
  ids: ReadonlySet<string>,
  way: Point,
  collision: boolean,
): RoomLayout[] {
  const next = rooms.map((r) =>
    ids.has(r.id) ? { ...r, ...onFloor(r, r.x + way.x, r.y + way.y) } : r,
  );
  const collides = collision && next.some((r) => ids.has(r.id) && overlapsAny(r, next, ids));
  return collides ? rooms : next;
}
