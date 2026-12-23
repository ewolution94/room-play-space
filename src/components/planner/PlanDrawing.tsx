import { RoomPlanSvg } from "@/components/planner/RoomPlanSvg";
import { isPlainFloor } from "@/lib/floor-materials";
import { roomPolygon } from "@/lib/room-shape";
import type { RoomLayout } from "@/types/planner";

const MARGIN = 20;

/** Rooms as one small drawing, where they stand on their floor: a card's picture of a plan. */
export function PlanDrawing({ rooms, className }: { rooms: RoomLayout[]; className?: string }) {
  if (rooms.length === 0) return null;
  const x = Math.min(...rooms.map((r) => r.x)) - MARGIN;
  const y = Math.min(...rooms.map((r) => r.y)) - MARGIN;
  const w = Math.max(...rooms.map((r) => r.x + r.width)) + MARGIN - x;
  const h = Math.max(...rooms.map((r) => r.y + r.length)) + MARGIN - y;
  return (
    <svg viewBox={`${x} ${y} ${w} ${h}`} className={className} aria-hidden="true">
      {rooms.map((room) => (
        <RoomPlanSvg
          key={room.id}
          at={room}
          corners={roomPolygon(room)}
          openings={room.openings}
          items={room.items}
          flooring={isPlainFloor(room.flooring) ? undefined : room.flooring}
          title={room.name}
        />
      ))}
    </svg>
  );
}
