import type { MarqueeRect, Point } from "@/types/planner";

/** The box between where a selection began and where the pointer is. */
export const marqueeBetween = (a: Point, b: Point): MarqueeRect => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  w: Math.abs(b.x - a.x),
  h: Math.abs(b.y - a.y),
});

/** The things whose middle lies in the box; none for a mere click. */
export function insideMarquee(
  rect: MarqueeRect,
  things: { id: string; x: number; y: number; width: number; length: number }[],
): string[] {
  if (rect.w <= 1 || rect.h <= 1) return [];
  return things
    .filter((t) => {
      const cx = t.x + t.width / 2;
      const cy = t.y + t.length / 2;
      return cx >= rect.x && cx <= rect.x + rect.w && cy >= rect.y && cy <= rect.y + rect.h;
    })
    .map((t) => t.id);
}
