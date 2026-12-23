import type { Point } from "@/types/planner";

/** The keys the room's and the home's canvas share. */

type Keys = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "shiftKey">;

/**
 * Whether a key press is meant for something other than the plan: a field someone is typing in, or
 * whatever is open over it (settings, a dialog). A popover beside the plan leaves it the keys.
 */
export function isElsewhere(e: Pick<KeyboardEvent, "target">): boolean {
  // The window itself is a target too, and has none of an element's methods.
  const target = e.target instanceof Element ? e.target : null;
  if (!target) return false;
  if (target.closest("input, textarea, select, [contenteditable=true], ewo-sheet")) return true;
  const dialog = target.closest("[role=dialog], [role=alertdialog]");
  return !!dialog && !dialog.closest("[data-radix-popper-content-wrapper]");
}

/** Ctrl or Cmd with Z, with Shift or Y for redo. */
export function undoKey(e: Keys): "undo" | "redo" | null {
  if (!e.ctrlKey && !e.metaKey) return null;
  const key = e.key.toLowerCase();
  if (key === "z") return e.shiftKey ? "redo" : "undo";
  return key === "y" ? "redo" : null;
}

const ARROWS: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

/** How far an arrow key moves what's selected, in cm: 1, or 10 with Shift. null for another key. */
export function arrowWay(e: Keys): Point | null {
  const arrow = ARROWS[e.key];
  if (!arrow) return null;
  const step = e.shiftKey ? 10 : 1;
  return { x: arrow.x * step, y: arrow.y * step };
}
