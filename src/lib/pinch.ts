/** A plan on its stage: px per cm, and where the plan's origin is, in px from the stage's corner. */
export interface PlanView {
  scale: number;
  x: number;
  y: number;
}
export interface Spot {
  x: number;
  y: number;
}

/** Zoomed to `scale` with the point of the plan that was under `from` now under `to`. */
export function zoomTo(view: PlanView, scale: number, from: Spot, to: Spot = from): PlanView {
  const by = scale / view.scale;
  return { scale, x: to.x - (from.x - view.x) * by, y: to.y - (from.y - view.y) * by };
}

export const middle = (a: Spot, b: Spot): Spot => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
export const distance = (a: Spot, b: Spot): number => Math.hypot(a.x - b.x, a.y - b.y);
