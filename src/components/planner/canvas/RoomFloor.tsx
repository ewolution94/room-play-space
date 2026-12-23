import { Fragment } from "react";
import { CanvasSlopes } from "@/components/planner/canvas/CanvasSlopes";
import type { RoomPlanner } from "@/hooks/use-room-planner";
import { useSettings } from "@/hooks/use-settings";
import { floorBase, isPlainFloor } from "@/lib/floor-materials";
import { FloorPatternDef } from "@/lib/floor-pattern-svg";
import { wallColorKey, wallOutwardNormal, wallSegments } from "@/lib/hallway-shapes";
import { wallPaint } from "@/lib/material-compare";
import { closedSubIntervals } from "@/lib/room-adjacency";

/**
 * The room under its furniture: floor, grid, walls and slopes. While the floor shows its material, the
 * grid is cut out of it (the mask): both at once is too busy.
 */
export function RoomFloor({ planner }: { planner: RoomPlanner }) {
  const { lang, corners, scale, cm, flooring, wallSlopes, ceilingHeight } = planner;
  const { roofActions, pushHistoryOnChange } = planner;
  const {
    grid: showGrid2D,
    wallNumbers: showWallIds,
    flooring: showFlooring,
  } = useSettings().settings.view;
  const scaleKey = Math.round(scale * 1000);
  const outline = corners.map((c) => `${cm(c.x)},${cm(c.y)}`).join(" ");
  return (
    <svg className="absolute pointer-events-none inset-0 overflow-visible" style={{ zIndex: 0 }}>
      <defs>
        <FloorPatternDef flooring={flooring} cm={cm} patternId={`floorPattern-${scaleKey}`} />
        <pattern
          id={`canvasLineGridPattern-${scaleKey}`}
          width={cm(50)}
          height={cm(50)}
          patternUnits="userSpaceOnUse"
        >
          <path
            d={`M ${cm(50)} 0 L 0 0 L 0 ${cm(50)}`}
            fill="none"
            strokeWidth="1"
            className="stroke-[var(--stage-grid)]"
          />
        </pattern>
        <mask id={`gridRoomCutout-${scaleKey}`}>
          <rect x={cm(-2000)} y={cm(-2000)} width={cm(6000)} height={cm(6000)} fill="white" />
          <polygon points={outline} fill="black" />
        </mask>
      </defs>
      <polygon
        points={outline}
        fill={showFlooring ? floorBase(flooring) : undefined}
        className={showFlooring ? "stroke-none" : "fill-background stroke-none"}
        style={{
          filter: "drop-shadow(0px 4px 16px rgba(0,0,0,0.06))",
        }}
      />
      {showFlooring && !isPlainFloor(flooring) && (
        <polygon points={outline} fill={`url(#floorPattern-${scaleKey})`} className="stroke-none" />
      )}
      {showGrid2D && (
        <rect
          x={cm(-2000)}
          y={cm(-2000)}
          width={cm(6000)}
          height={cm(6000)}
          fill={`url(#canvasLineGridPattern-${scaleKey})`}
          className="stroke-none"
          mask={showFlooring ? `url(#gridRoomCutout-${scaleKey})` : undefined}
        />
      )}
      <Walls planner={planner} />
      {showWallIds && <WallNames planner={planner} />}
      <CanvasSlopes
        corners={corners}
        wallSlopes={wallSlopes}
        ceilingHeight={ceilingHeight}
        cm={cm}
        idKey={String(scaleKey)}
        lang={lang}
        dormerDrag={{
          scale,
          start: pushHistoryOnChange,
          move: (wallKey, id, position) =>
            roofActions.updateDormer(wallKey, id, { position }, { quiet: true, history: false }),
        }}
      />
    </svg>
  );
}

/** Every wall, in one piece per stretch that isn't open to a neighbour, with its colour inside. */
function Walls({ planner }: { planner: RoomPlanner }) {
  const { corners, openWalls, wallColors, cm } = planner;
  return wallSegments(corners).flatMap((seg) => {
    const colorKey = wallColorKey(seg.index, corners.length);
    const openIntervals = openWalls.get(colorKey) ?? [];
    const closed = closedSubIntervals(seg.length, openIntervals);
    const ux = (seg.b.x - seg.a.x) / (seg.length || 1);
    const uy = (seg.b.y - seg.a.y) / (seg.length || 1);
    return closed.map((c, i) => {
      const ax = seg.a.x + ux * c.start;
      const ay = seg.a.y + uy * c.start;
      const bx = seg.a.x + ux * c.end;
      const by = seg.a.y + uy * c.end;
      return (
        <Fragment key={`${seg.index}-${i}`}>
          <line
            x1={cm(ax)}
            y1={cm(ay)}
            x2={cm(bx)}
            y2={cm(by)}
            className="stroke-[var(--wall)]"
            strokeWidth={cm(6)}
            strokeLinecap="round"
          />
          <line
            x1={cm(ax)}
            y1={cm(ay)}
            x2={cm(bx)}
            y2={cm(by)}
            stroke={wallPaint(wallColors[colorKey])}
            strokeWidth={cm(4)}
            strokeLinecap="round"
          />
        </Fragment>
      );
    });
  });
}

/**
 * Each wall's name, as the door and window dialog calls it. It keeps its size at any zoom, and stands
 * clear of the wall by a fixed gap plus as much of itself as points that way.
 */
function WallNames({ planner }: { planner: RoomPlanner }) {
  const { t, corners, openWalls, cm } = planner;
  return wallSegments(corners).map((seg) => {
    const colorKey = wallColorKey(seg.index, corners.length);
    const isFullyOpen = closedSubIntervals(seg.length, openWalls.get(colorKey) ?? []).length === 0;
    if (isFullyOpen) return null;
    const midX = cm((seg.a.x + seg.b.x) / 2);
    const midY = cm((seg.a.y + seg.b.y) / 2);
    const n = wallOutwardNormal(seg.a, seg.b);
    const label =
      corners.length === 4
        ? t[wallColorKey(seg.index, 4) as "top" | "right" | "bottom" | "left"]
        : String(seg.index + 1);
    const padX = 10;
    const charW = 6.5;
    const boxW = Math.max(22, Math.round(label.length * charW + padX * 2));
    const boxH = 20;
    const wallGap = 12; // visible gap between the wall and the badge's near edge
    const halfExtent = Math.abs(n.x) * (boxW / 2) + Math.abs(n.y) * (boxH / 2);
    const labelOffset = wallGap + halfExtent;
    const lx = midX + n.x * labelOffset;
    const ly = midY + n.y * labelOffset;
    return (
      <g key={`wall-id-${seg.index}`}>
        <rect
          x={lx - boxW / 2}
          y={ly - boxH / 2}
          width={boxW}
          height={boxH}
          rx={5}
          className="fill-primary stroke-none"
        />
        <text
          x={lx}
          y={ly}
          textAnchor="middle"
          dominantBaseline="central"
          className="fill-primary-foreground"
          style={{ fontSize: 11, fontWeight: 600 }}
        >
          {label}
        </text>
      </g>
    );
  });
}
