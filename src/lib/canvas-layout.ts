/**
 * Layout rules for the things that float over a canvas stage.
 *
 * The stage's bottom edge is crowded: the back pill sits bottom-left, the
 * 2D/3D + Ruler toolbar bottom-centre, the scale bar bottom-right. The
 * draggable Inspector panel knew nothing about any of them, so at ordinary
 * viewport heights it simply grew down over the back button -- which is a
 * single room's only way out of the editor.
 */

/**
 * How much of the stage's bottom edge the Inspector must leave alone.
 *
 * Sized to clear the back pill: `bottom-4` (16px) plus its own ~28px height,
 * plus a little air. Applied as a uniform band rather than a cut-out around
 * the pill's exact rectangle -- the toolbar and scale bar live in the same
 * band, so reserving the strip fixes all three, and a rule you can state in
 * one sentence beats a shape that has to be recomputed whenever one of those
 * overlays changes size.
 */
export const STAGE_BOTTOM_SAFE_ZONE = 64;

/** Never squeeze the panel smaller than this, however little room is left. */
export const INSPECTOR_MIN_HEIGHT = 140;

/**
 * Clamps a dragged Inspector's top-left corner into the stage, keeping its
 * bottom edge out of the safe zone.
 *
 * Note it clamps against the panel's CURRENT height. That's deliberate and
 * self-correcting: the panel's max-height is itself derived from its y (see
 * inspectorMaxHeight), so dragging it low makes it shorter, which frees up
 * the room the clamp then allows. Clamping against some fixed nominal height
 * instead would let a tall panel overhang.
 */
export function clampInspectorPos(
  x: number,
  y: number,
  stage: { width: number; height: number },
  panel: { width: number; height: number },
): { x: number; y: number } {
  const maxX = Math.max(0, stage.width - panel.width);
  const maxY = Math.max(0, stage.height - panel.height - STAGE_BOTTOM_SAFE_ZONE);
  return {
    x: Math.max(0, Math.min(maxX, x)),
    y: Math.max(0, Math.min(maxY, y)),
  };
}

/** The inspector and the view options, each with its distance to the stage's edge and air between. */
const INSPECTOR_W = 16 + 288;
const OPTIONS_W = 208 + 12 + 8;

/** How wide the folded inspector is on a stage too narrow for both panels; undefined where both fit. */
export function foldedInspectorWidth(stageW: number): number | undefined {
  if (!(stageW > 0) || stageW >= INSPECTOR_W + OPTIONS_W) return undefined;
  return Math.max(140, stageW - OPTIONS_W - 16);
}

/** How far one arrow-key press moves a floating Inspector, and with Shift held. */
export const INSPECTOR_KEY_STEP = 10;
export const INSPECTOR_KEY_STEP_SHIFT = 50;

/**
 * Where an arrow key moves a floating Inspector, the keyboard path to what dragging its header
 * does: one step per press, clamped exactly like a drag. null for any other key, so the caller
 * can let it through.
 */
export function nudgeInspectorPos(
  pos: { x: number; y: number },
  key: string,
  shift: boolean,
  stage: { width: number; height: number },
  panel: { width: number; height: number },
): { x: number; y: number } | null {
  const step = shift ? INSPECTOR_KEY_STEP_SHIFT : INSPECTOR_KEY_STEP;
  const moves: Record<string, [number, number]> = {
    ArrowLeft: [-step, 0],
    ArrowRight: [step, 0],
    ArrowUp: [0, -step],
    ArrowDown: [0, step],
  };
  const move = moves[key];
  if (!move) return null;
  return clampInspectorPos(pos.x + move[0], pos.y + move[1], stage, panel);
}

/**
 * The CSS `max-height` for an Inspector whose top is `y` px down the stage:
 * everything left below it, minus the reserved strip, but never less than
 * INSPECTOR_MIN_HEIGHT. The panel's body scrolls past that.
 *
 * This is the half that actually fixes the reported overlap. Clamping the
 * drag alone doesn't: the panel was never dragged over the back button, it
 * *grew* over it as sections were expanded.
 */
export function inspectorMaxHeight(y: number): string {
  return `max(${INSPECTOR_MIN_HEIGHT}px, calc(100% - ${Math.round(y)}px - ${STAGE_BOTTOM_SAFE_ZONE}px))`;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** About how tall the Inspector is with one item selected, in px. */
export const ITEM_PANEL_H = 490;

/** Whether `spot` lies fully on a stage of this size without touching any of the panels over it. */
export function isInPlainSight(spot: Rect, stage: { w: number; h: number }, panels: Rect[]) {
  if (spot.x < 0 || spot.y < 0 || spot.x + spot.w > stage.w || spot.y + spot.h > stage.h) {
    return false;
  }
  return !panels.some(
    (p) =>
      spot.x < p.x + p.w && spot.x + spot.w > p.x && spot.y < p.y + p.h && spot.y + spot.h > p.y,
  );
}

/** Where a plan is drawn on its stage at 100 %: its middle in px, and px per cm. */
export interface Frame {
  cx: number;
  cy: number;
  scale: number;
}

const FRAME_PAD = 24;
/** Below this share of the size it would have on the empty stage, a plan opens under the panels. */
const FRAME_LEAST = 0.4;

/**
 * The biggest a plan of this size (cm) can be on the stage without touching a panel or the strip of
 * controls along the bottom. Tries every free rectangle between the panels' edges. On a stage so
 * small that this would leave a stamp, the plan takes the middle of the stage instead.
 */
export function clearFrame(
  stage: { w: number; h: number },
  panels: Rect[],
  content: { w: number; h: number },
): Frame {
  const covers = [
    ...panels,
    { x: 0, y: stage.h - STAGE_BOTTOM_SAFE_ZONE, w: stage.w, h: STAGE_BOTTOM_SAFE_ZONE },
  ];
  const edges = (values: number[], end: number) =>
    [...new Set([0, end, ...values])].filter((v) => v >= 0 && v <= end).sort((a, b) => a - b);
  const xs = edges(
    covers.flatMap((p) => [p.x, p.x + p.w]),
    stage.w,
  );
  const ys = edges(
    covers.flatMap((p) => [p.y, p.y + p.h]),
    stage.h,
  );
  const middle = { cx: stage.w / 2, cy: stage.h / 2 };
  const fit = (w: number, h: number) =>
    Math.min((w - 2 * FRAME_PAD) / content.w, (h - 2 * FRAME_PAD) / content.h);
  const open = Math.max(0.01, fit(stage.w, stage.h));

  let best: Frame = { ...middle, scale: 0 };
  const off = (f: Frame) => Math.hypot(f.cx - middle.cx, f.cy - middle.cy);
  for (const left of xs) {
    for (const right of xs) {
      if (right <= left) continue;
      for (const top of ys) {
        for (const bottom of ys) {
          if (bottom <= top) continue;
          if (
            covers.some((p) => p.x < right && p.x + p.w > left && p.y < bottom && p.y + p.h > top)
          ) {
            continue;
          }
          const frame = {
            cx: (left + right) / 2,
            cy: (top + bottom) / 2,
            scale: fit(right - left, bottom - top),
          };
          const gain = frame.scale - best.scale;
          if (gain > 1e-6 || (gain > -1e-6 && off(frame) < off(best))) best = frame;
        }
      }
    }
  }
  return best.scale >= open * FRAME_LEAST ? best : { ...middle, scale: open };
}
