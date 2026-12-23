import type { PointerEvent } from "react";
import { RoomThumbnail } from "@/components/planner/home/RoomThumbnail";
import { polygonClipPathPercent } from "@/lib/hallway-shapes";
import { rectCorners } from "@/lib/planner-math";
import { resolveEffectiveOpenIntervals, type WallOpenInterval } from "@/lib/room-adjacency";
import type { RoomLayout, ViewOptions } from "@/types/planner";

interface RoomCardProps {
  room: RoomLayout;
  /** px per cm */
  scale: number;
  view: ViewOptions;
  /** Where its walls touch a neighbour's. */
  touching: Map<string, WallOpenInterval[]> | undefined;
  selected: boolean;
  dragged: boolean;
  blocked: boolean;
  onPointerDown: (e: PointerEvent, room: RoomLayout) => void;
  onPointerMove: (e: PointerEvent) => void;
  onPointerUp: (e: PointerEvent) => void;
  onOpen: () => void;
}

/** One room on the home's plan: to pick, to move, and to open with a double click. */
export function RoomCard({
  room,
  scale,
  view,
  touching,
  selected,
  dragged,
  blocked,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onOpen,
}: RoomCardProps) {
  // Rooms from before shapes existed have no corners.
  const corners =
    room.corners && room.corners.length >= 4
      ? room.corners
      : rectCorners({ x: 0, y: 0, width: room.width, length: room.length });
  const frame = blocked
    ? "border-rose-500 ring-2 ring-rose-500/60"
    : selected
      ? "border-primary bg-card shadow-lg ring-1 ring-primary"
      : "border-border/80 hover:border-primary/50 bg-card hover:shadow-md";
  return (
    <div
      onPointerDown={(e) => onPointerDown(e, room)}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
      className={`absolute rounded-sm border-2 shadow-sm transition-shadow cursor-all-scroll select-none flex flex-col items-center justify-center overflow-hidden ${
        dragged ? "shadow-2xl scale-[1.015] transition-none" : "transition-transform duration-150"
      } ${frame}`}
      style={{
        left: room.x * scale,
        top: room.y * scale,
        width: room.width * scale,
        height: room.length * scale,
        transformOrigin: "center center",
        touchAction: "none",
        zIndex: dragged ? 15 : selected ? 10 : 5,
        // An L is cut to its shape, for the eye and for the pointer: a press in its notch goes to
        // whatever is there.
        clipPath:
          corners.length === 4
            ? undefined
            : polygonClipPathPercent(corners, room.width, room.length),
      }}
    >
      <div className="absolute inset-0 pointer-events-none flex items-center justify-center z-0">
        <RoomThumbnail
          room={room}
          corners={corners}
          openWalls={resolveEffectiveOpenIntervals(room, corners, touching ?? new Map())}
          scale={scale}
          view={view}
        />
      </div>
    </div>
  );
}
