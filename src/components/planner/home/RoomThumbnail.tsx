import { ItemSymbol } from "@/components/planner/ItemSymbol";
import { RoomCaption } from "@/components/planner/RoomCaption";
import { floorBase, isPlainFloor } from "@/lib/floor-materials";
import { FloorPatternDef } from "@/lib/floor-pattern-svg";
import {
  insetRectilinearPolygon,
  resolveWallSegment,
  wallColorKey,
  wallSegments,
} from "@/lib/hallway-shapes";
import { itemFill, itemLine } from "@/lib/item-paint";
import { isGlazedOpening, isWallOpening } from "@/lib/openings";
import { rectilinearPolygonRects } from "@/lib/planner-math";
import {
  closedSubIntervals,
  projectPointToFrame,
  type WallOpenInterval,
} from "@/lib/room-adjacency";
import type { Item, Opening, Point, RoomLayout, ViewOptions } from "@/types/planner";

const WALL = 8; // cm

const pointsOf = (corners: Point[]) => corners.map((c) => `${c.x},${c.y}`).join(" ");

/** A room on the home's plan, drawn in its own cm: floor, walls, doors and windows, furniture, name. */
export function RoomThumbnail({
  room,
  corners,
  openWalls,
  scale,
  view,
}: {
  room: RoomLayout;
  corners: Point[];
  /** Spans per wall without a wall, open to the neighbour. */
  openWalls: Map<string, WallOpenInterval[]>;
  scale: number;
  view: ViewOptions;
}) {
  const showFlooring = view.homeFlooring;
  // The name goes on the largest rectangle of floor: the middle of an L may be outside the room.
  const [first, ...rest] = rectilinearPolygonRects(corners);
  const middle = rest.reduce(
    (best, r) => (r.width * r.height > best.width * best.height ? r : best),
    first ?? { x: 0, y: 0, width: room.width, height: room.length },
  );
  return (
    <svg
      width="100%"
      height="100%"
      viewBox={`0 0 ${room.width} ${room.length}`}
      preserveAspectRatio="none"
      className="w-full h-full"
    >
      {showFlooring && (
        <defs>
          <FloorPatternDef
            flooring={room.flooring}
            cm={(v) => v}
            patternId={`floorPattern-${room.id}`}
          />
        </defs>
      )}
      <polygon
        points={pointsOf(corners)}
        fill={showFlooring ? floorBase(room.flooring) : undefined}
        className={showFlooring ? "" : "fill-card"}
      />
      {showFlooring && !isPlainFloor(room.flooring) && (
        <polygon points={pointsOf(corners)} fill={`url(#floorPattern-${room.id})`} />
      )}

      <Walls corners={corners} openWalls={openWalls} />
      {room.openings.map((o) => {
        // A roof window is in the ceiling; in an open span there's no wall to sit in.
        const open = openWalls.get(String(o.wall)) ?? [];
        const gone = open.some((iv) => o.position < iv.end && o.position + o.width > iv.start);
        if (gone || !isWallOpening(o.kind)) return null;
        return <OpeningMark key={o.id} op={o} room={room} corners={corners} />;
      })}
      {view.homeFurniture &&
        [...room.items]
          .sort((a, b) => layerRank(a) - layerRank(b))
          .map((item) => <ItemMark key={item.id} item={item} />)}
      <RoomCaption
        room={room}
        scale={scale}
        middle={middle}
        name={view.homeLabels}
        dimensions={view.homeDimensions}
        polygon={corners.length !== 4}
      />
    </svg>
  );
}

/**
 * The outer walls, one line per stretch that's closed. The open spans are measured along the wall
 * itself, but the line is drawn half a wall inside it, on a shorter wall that starts later: each end is
 * carried over as a point, so a doorway between two rooms sits in the same place in both. At the wall's
 * own ends that overshoots the corner, hence the clamp.
 */
function Walls({
  corners,
  openWalls,
}: {
  corners: Point[];
  openWalls: Map<string, WallOpenInterval[]>;
}) {
  const inset = wallSegments(insetRectilinearPolygon(corners, WALL / 2));
  const along = (seg: (typeof inset)[number], t: number): Point => ({
    x: seg.a.x + ((seg.b.x - seg.a.x) / (seg.length || 1)) * t,
    y: seg.a.y + ((seg.b.y - seg.a.y) / (seg.length || 1)) * t,
  });
  return wallSegments(corners).flatMap((wall, idx) => {
    const line = inset[idx];
    const open = openWalls.get(wallColorKey(wall.index, corners.length)) ?? [];
    const carry = (t: number) => {
      const at = projectPointToFrame(along(wall, t), line);
      return along(line, Math.max(0, Math.min(line.length, at)));
    };
    return closedSubIntervals(wall.length, open).map((span, i) => {
      const a = carry(span.start);
      const b = carry(span.end);
      return (
        <line
          key={`${wall.index}-${i}`}
          x1={a.x}
          y1={a.y}
          x2={b.x}
          y2={b.y}
          className="stroke-[var(--wall)]"
          strokeWidth={WALL}
          strokeLinecap="round"
        />
      );
    });
  });
}

/** The gap an opening makes in its wall, and whether that wall runs across. */
function gapOf(op: Opening, room: RoomLayout, corners: Point[]) {
  const [at, w] = [op.position, op.width];
  switch (op.wall) {
    case "top":
      return { x: at, y: 0, width: w, height: WALL, across: true };
    case "bottom":
      return { x: at, y: room.length - WALL, width: w, height: WALL, across: true };
    case "left":
      return { x: 0, y: at, width: WALL, height: w, across: false };
    case "right":
      return { x: room.width - WALL, y: at, width: WALL, height: w, across: false };
  }
  // An L's walls are numbered and follow its corners, so inwards is always to the right.
  const seg = resolveWallSegment(corners, op.wall);
  if (!seg) return null;
  const length = Math.hypot(seg.b.x - seg.a.x, seg.b.y - seg.a.y) || 1;
  const ux = (seg.b.x - seg.a.x) / length;
  const uy = (seg.b.y - seg.a.y) / length;
  const from = { x: seg.a.x + ux * at, y: seg.a.y + uy * at };
  const to = { x: from.x + ux * w - uy * WALL, y: from.y + uy * w + ux * WALL };
  return {
    x: Math.min(from.x, to.x),
    y: Math.min(from.y, to.y),
    width: Math.abs(to.x - from.x),
    height: Math.abs(to.y - from.y),
    across: Math.abs(ux) > Math.abs(uy),
  };
}

/** A window or glazed door with its line; a plain door is only the gap, which keeps the plan calm. */
function OpeningMark({ op, room, corners }: { op: Opening; room: RoomLayout; corners: Point[] }) {
  const gap = gapOf(op, room, corners);
  if (!gap) return null;
  const { across, ...rect } = gap;
  const line = across
    ? { x1: rect.x, x2: rect.x + rect.width, y1: rect.y + WALL / 2, y2: rect.y + WALL / 2 }
    : { x1: rect.x + WALL / 2, x2: rect.x + WALL / 2, y1: rect.y, y2: rect.y + rect.height };
  return (
    <g>
      <rect {...rect} className="fill-[var(--glass)] stroke-none" />
      {isGlazedOpening(op.kind) && (
        <>
          <rect {...rect} className="stroke-[var(--wall)] fill-none" strokeWidth={1} />
          <line {...line} className="stroke-[var(--wall)]" strokeWidth={1} />
        </>
      )}
    </g>
  );
}

const layerRank = (it: Item) =>
  ({ under: 0, main: 1, "on-top": 2, wall: 3 })[it.layer ?? "main"] ?? 1;

function ItemMark({ item }: { item: Item }) {
  const shape = item.shape ?? "rect";
  const cx = item.x + item.width / 2;
  const cy = item.y + item.length / 2;
  const paint = {
    strokeWidth: 1.4,
    style: { fill: itemFill(item.color), stroke: itemLine(item.color) },
  };
  return (
    <g transform={`rotate(${item.rotation}, ${cx}, ${cy})`}>
      {shape === "circle" ? (
        <ellipse cx={cx} cy={cy} rx={item.width / 2} ry={item.length / 2} {...paint} />
      ) : (
        <rect x={item.x} y={item.y} width={item.width} height={item.length} rx={2} {...paint} />
      )}
      <g transform={`translate(${item.x}, ${item.y})`}>
        <ItemSymbol item={item} />
      </g>
    </g>
  );
}
