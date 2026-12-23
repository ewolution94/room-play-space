import type { wallSegments } from "@/lib/hallway-shapes";
import type { Point } from "@/types/planner";

/** Gap between a wall and its dimension label, in screen pixels. */
const LABEL_PX_GAP = 22;

/**
 * Where each wall's dimension label sits, in container pixels.
 *
 * Two stages. First, push each label a fixed number of SCREEN pixels off
 * its wall along the wall's normal -- offsetting in SVG units instead
 * meant the gap shrank with the viewBox scale until labels sat on top of
 * their own walls. Second, a short separation pass: on an L or cut-corner
 * shape two short walls meet at an inner corner, and their midpoints are
 * close enough that a fixed offset alone leaves the two labels
 * overprinting each other. A few relaxation rounds push any overlapping
 * pair apart along the line between them, which is enough for the handful
 * of labels a room shape ever has.
 */
export function placeLabels(
  segs: ReturnType<typeof wallSegments>,
  toPx: (p: Point) => { left: number; top: number },
) {
  const placed = segs.map((seg) => {
    const midX = (seg.a.x + seg.b.x) / 2;
    const midY = (seg.a.y + seg.b.y) / 2;
    const dx = seg.b.x - seg.a.x;
    const dy = seg.b.y - seg.a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = dy / len;
    const ny = -dx / len;
    const mid = toPx({ x: midX, y: midY });
    const off = (p: { left: number; top: number }) => ({
      left: p.left + nx * LABEL_PX_GAP,
      top: p.top + ny * LABEL_PX_GAP,
    });
    // The dimension line runs parallel to the wall at the same outward
    // offset the label uses, so the label lands on its own measurement.
    // `ux`/`uy` is the wall's own direction, which is what the end ticks
    // are drawn across.
    return {
      seg,
      pos: off(mid),
      line: {
        a: off(toPx(seg.a)),
        b: off(toPx(seg.b)),
        mid: off(mid),
        // Tick direction: perpendicular to the dimension line, which is
        // the wall's own outward normal.
        tickX: nx,
        tickY: ny,
        needsLeader: false,
      },
    };
  });

  const MIN_SEP_X = 52;
  const MIN_SEP_Y = 18;
  for (let round = 0; round < 4; round++) {
    let moved = false;
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i].pos;
        const b = placed[j].pos;
        const dx = b.left - a.left;
        const dy = b.top - a.top;
        if (Math.abs(dx) >= MIN_SEP_X || Math.abs(dy) >= MIN_SEP_Y) continue;
        const dist = Math.hypot(dx, dy) || 1;
        const push = (MIN_SEP_Y - Math.abs(dy) + 4) / 2;
        const ux = dx / dist;
        const uy = dy / dist;
        a.left -= ux * push;
        a.top -= uy * push;
        b.left += ux * push;
        b.top += uy * push;
        moved = true;
      }
    }
    if (!moved) break;
  }
  // A label the pass had to move no longer sits on its own dimension line,
  // so it gets a leader back to it -- otherwise, on a T or U, you can't
  // tell which of two crowded numbers belongs to which short wall.
  for (const p of placed) {
    const drift = Math.hypot(p.pos.left - p.line.mid.left, p.pos.top - p.line.mid.top);
    p.line.needsLeader = drift > 10;
  }
  return placed;
}
