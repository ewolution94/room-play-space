import { useEffect, useRef, type RefObject } from "react";
import { distance, middle, zoomTo, type PlanView, type Spot } from "@/lib/pinch";

interface PinchOptions {
  view: PlanView;
  setView: (view: PlanView) => void;
  /** Smallest and largest px per cm. */
  limits: [number, number];
  /** A second finger landed: whatever the first one was doing ends here. */
  onStart?: () => void;
  enabled?: boolean;
}

/**
 * Two fingers on a plan zoom and move it, the spots under them staying under them.
 *
 * An earlier version got stuck mid-gesture and was taken out: a finger whose end never arrived (the
 * system took over, a panel appeared) stayed counted. Here every end is heard on the window, a cancel is
 * an end, and the first finger of a new touch starts the count afresh.
 */
export function usePinch(stageRef: RefObject<HTMLElement | null>, options: PinchOptions) {
  const live = useRef(options);
  useEffect(() => {
    live.current = options;
  });
  const enabled = options.enabled ?? true;

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !enabled) return;
    const fingers = new Map<number, Spot>();
    let start: { view: PlanView; middle: Spot; distance: number } | null = null;

    const spot = (e: PointerEvent): Spot => {
      const r = stage.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const down = (e: PointerEvent) => {
      if (e.pointerType !== "touch") return;
      if (e.isPrimary) {
        fingers.clear();
        start = null;
      }
      if ((e.target as Element).closest("[data-covers-plan], [data-stage-overlay]")) return;
      fingers.set(e.pointerId, spot(e));
      if (fingers.size < 2) return;
      // Not for the plan's own handlers, which would start another drag.
      e.stopPropagation();
      if (fingers.size > 2) return;
      const [a, b] = [...fingers.values()];
      start = { view: live.current.view, middle: middle(a, b), distance: distance(a, b) };
      live.current.onStart?.();
    };
    const move = (e: PointerEvent) => {
      if (!fingers.has(e.pointerId)) return;
      fingers.set(e.pointerId, spot(e));
      if (!start || start.distance === 0) return;
      e.stopPropagation();
      const [a, b] = [...fingers.values()];
      const [least, most] = live.current.limits;
      const wanted = start.view.scale * (distance(a, b) / start.distance);
      const scale = Math.max(least, Math.min(most, wanted));
      live.current.setView(zoomTo(start.view, scale, start.middle, middle(a, b)));
    };
    const end = (e: PointerEvent) => {
      if (fingers.delete(e.pointerId) && fingers.size < 2) start = null;
    };
    stage.addEventListener("pointerdown", down, true);
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", end, true);
    window.addEventListener("pointercancel", end, true);
    return () => {
      stage.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", end, true);
      window.removeEventListener("pointercancel", end, true);
    };
  }, [stageRef, enabled]);
}
