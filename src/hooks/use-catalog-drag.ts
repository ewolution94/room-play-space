import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { Preset } from "@/types/planner";

/** Px a press has to travel before it's a drag, so a click stays a click. */
const DRAG_START_PX = 6;

export type StartCatalogDrag = (e: React.PointerEvent, preset: Preset) => void;

interface Options {
  stageRef: RefObject<HTMLDivElement | null>;
  /** Shows the item where it would land from here; false when there's no room for it. */
  preview: (preset: Preset, e: PointerEvent) => boolean;
  /** Lets go: over the plan, the previewed item stays; elsewhere there is none. */
  finish: (dropped: boolean) => void;
}

/**
 * Dragging furniture out of the catalogue onto the plan. Over the plan the item itself is shown where
 * it will land; everywhere else a chip follows the pointer (`chip`). Escape puts it back.
 *
 * On a touch screen a tile keeps `touch-action: pan-y`: up and down scrolls the list (the browser
 * then cancels the pointer), sideways pulls the tile out.
 */
export function useCatalogDrag(options: Options) {
  const live = useRef(options);
  useEffect(() => {
    live.current = options;
  });
  const [chip, setChip] = useState<{ preset: Preset; x: number; y: number } | null>(null);
  const cancel = useRef<(() => void) | null>(null);
  useEffect(() => () => cancel.current?.(), []);

  const start = useCallback<StartCatalogDrag>((down, preset) => {
    if (down.button !== 0 || cancel.current) return;
    const { clientX, clientY, pointerId } = down;
    let dragging = false;
    let dropped = false;

    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      if (!dragging) {
        if (Math.hypot(e.clientX - clientX, e.clientY - clientY) < DRAG_START_PX) return;
        dragging = true;
        document.body.style.cursor = "grabbing";
        document.body.style.userSelect = "none";
      }
      const under = document.elementFromPoint(e.clientX, e.clientY);
      const stage = live.current.stageRef.current;
      const overPlan = !!under && !!stage?.contains(under) && !under.closest("[data-covers-plan]");
      if (!overPlan) live.current.finish(false);
      dropped = overPlan && live.current.preview(preset, e);
      setChip(dropped ? null : { preset, x: e.clientX, y: e.clientY });
    };
    const stop = (keep: boolean) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", abort);
      window.removeEventListener("keydown", key, true);
      cancel.current = null;
      if (!dragging) return;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      setChip(null);
      live.current.finish(keep);
      // Let go on the tile it came from, the browser still sends a click, which would add one.
      const swallow = (e: MouseEvent) => {
        e.stopPropagation();
        e.preventDefault();
      };
      window.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", swallow, true), 0);
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId === pointerId) stop(dropped);
    };
    const abort = (e: PointerEvent) => {
      if (e.pointerId === pointerId) stop(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !dragging) return;
      e.stopPropagation();
      stop(false);
    };
    cancel.current = () => stop(false);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", abort);
    window.addEventListener("keydown", key, true);
  }, []);

  return { chip, start };
}
