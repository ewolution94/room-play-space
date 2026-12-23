import type { OpeningKind, Point } from "@/types/planner";

/**
 * A door, window or terrace door drawn the way a floor plan draws it.
 *
 * Doors get a leaf plus a quarter-circle swing arc -- which is the only way
 * to see, at placement time, which direction it opens and how much floor it
 * sterilises. Windows get the conventional thin double line inset into the
 * wall. Previously both were a single fat coloured stroke, which told you
 * nothing beyond "something is here".
 *
 * A terrace door is both: the glazing lines of a window plus the swing of a
 * door, with two mirrored leaves when it has two. That combination is the
 * drawing -- it's a door you can see through.
 */
export function OpeningSymbol({
  geo,
  kind,
  leaves = 1,
  selected,
  dashed,
}: {
  geo: OpeningGeometry;
  kind: OpeningKind;
  leaves?: 1 | 2;
  selected?: boolean;
  dashed?: boolean;
}) {
  const stroke = selected
    ? "stroke-primary"
    : kind === "door"
      ? "stroke-amber-600"
      : "stroke-[var(--glass-line)]";
  const common = {
    className: `${stroke} pointer-events-none`,
    vectorEffect: "non-scaling-stroke" as const,
    strokeDasharray: dashed ? "4 4" : undefined,
  };

  if (kind === "terrace-door") {
    // Glazing (a single inset rail -- the pane is the full opening, unlike
    // a window's two rails around a sash) plus one swing per leaf.
    const off = geo.width * 0.05;
    const half = geo.width / 2;
    const leafSwing = (from: Point, to: Point, span: number) => {
      const tip = { x: from.x + geo.nx * span, y: from.y + geo.ny * span };
      return (
        <g key={`${from.x},${from.y}`}>
          <line
            x1={from.x}
            y1={from.y}
            x2={tip.x}
            y2={tip.y}
            strokeWidth={selected ? 3.5 : 2.5}
            {...common}
          />
          <path
            d={`M ${tip.x} ${tip.y} A ${span} ${span} 0 0 0 ${to.x} ${to.y}`}
            fill="none"
            strokeWidth={selected ? 2 : 1.5}
            className={`${stroke} pointer-events-none opacity-70`}
            vectorEffect="non-scaling-stroke"
            strokeDasharray={dashed ? "4 4" : "3 3"}
          />
        </g>
      );
    };
    const mid = { x: (geo.start.x + geo.end.x) / 2, y: (geo.start.y + geo.end.y) / 2 };
    return (
      <g>
        <line
          x1={geo.start.x + geo.nx * off}
          y1={geo.start.y + geo.ny * off}
          x2={geo.end.x + geo.nx * off}
          y2={geo.end.y + geo.ny * off}
          strokeWidth={selected ? 3 : 2}
          {...common}
        />
        {leaves === 2
          ? [leafSwing(geo.start, mid, half), leafSwing(geo.end, mid, half)]
          : leafSwing(geo.start, geo.end, geo.width)}
      </g>
    );
  }

  if (kind === "window") {
    // Two thin rails inset from the wall line, the standard window glyph.
    const off = geo.width * 0.06;
    return (
      <g>
        <line
          x1={geo.start.x + geo.nx * off}
          y1={geo.start.y + geo.ny * off}
          x2={geo.end.x + geo.nx * off}
          y2={geo.end.y + geo.ny * off}
          strokeWidth={selected ? 3 : 2}
          {...common}
        />
        <line
          x1={geo.start.x - geo.nx * off}
          y1={geo.start.y - geo.ny * off}
          x2={geo.end.x - geo.nx * off}
          y2={geo.end.y - geo.ny * off}
          strokeWidth={selected ? 3 : 2}
          {...common}
        />
      </g>
    );
  }

  // Door: hinge at `start`, leaf swung a quarter turn into the room, and the
  // arc it sweeps between open and closed.
  //
  // Always drawn INTO the room -- `geo.nx/ny` comes from inwardNormal(), so
  // this is right on every wall of every shape without the local-frame
  // correction the main 2D canvas needs (see lib/opening-geometry.ts). That
  // holds only because this wizard exclusively creates `swing: "in"` doors
  // and offers no control to change it. If a swing control is ever added
  // here, this has to honour it, or the wizard becomes the renderer that
  // disagrees with the other two.
  const leafEnd = { x: geo.start.x + geo.nx * geo.width, y: geo.start.y + geo.ny * geo.width };
  return (
    <g>
      <line
        x1={geo.start.x}
        y1={geo.start.y}
        x2={leafEnd.x}
        y2={leafEnd.y}
        strokeWidth={selected ? 3.5 : 2.5}
        {...common}
      />
      <path
        d={`M ${leafEnd.x} ${leafEnd.y} A ${geo.width} ${geo.width} 0 0 0 ${geo.end.x} ${geo.end.y}`}
        fill="none"
        strokeWidth={selected ? 2 : 1.5}
        className={`${stroke} pointer-events-none opacity-70`}
        vectorEffect="non-scaling-stroke"
        strokeDasharray={dashed ? "4 4" : "3 3"}
      />
    </g>
  );
}

export interface OpeningGeometry {
  start: Point;
  end: Point;
  /** Unit vector along the wall. */
  ux: number;
  uy: number;
  /** Unit normal pointing into the room. */
  nx: number;
  ny: number;
  width: number;
}
