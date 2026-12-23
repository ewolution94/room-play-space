import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type PointerEvent,
  type RefObject,
  type SetStateAction,
} from "react";
import { insideMarquee, marqueeBetween } from "@/lib/marquee";
import type { MarqueeRect, Point } from "@/types/planner";

/**
 * What the room's canvas and the home's have in common: the stage's size, the wheel, moving the view and
 * drawing a selection box. What's on the stage, and what a press on it means, is the editor's.
 */

export const MAX_ZOOM = 2;

/** The stage's size in px, and whether it has been measured yet: `guess` is only for the first render. */
export function useStageSize(
  stageRef: RefObject<HTMLElement | null>,
  guess: { w: number; h: number },
) {
  const [size, setSize] = useState(guess);
  const [ready, setReady] = useState(false);
  // Before the first paint, so nobody sees the plan drawn for the guess.
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const measure = () => {
      if (stage.clientWidth === 0 || stage.clientHeight === 0) return;
      setSize({ w: stage.clientWidth, h: stage.clientHeight });
      setReady(true);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [stageRef]);
  return { size, ready };
}

/**
 * The wheel over the stage zooms, in steps of 5 %. A listener of its own because React's is passive and
 * couldn't stop the page from scrolling. Panels floating over the stage ([data-stage-overlay]) scroll as
 * usual.
 */
export function useWheelZoom(
  stageRef: RefObject<HTMLElement | null>,
  setZoom: Dispatch<SetStateAction<number>>,
  least: number,
  enabled: boolean,
): void {
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !enabled) return;
    const onWheel = (e: WheelEvent) => {
      if ((e.target as Element | null)?.closest("[data-stage-overlay]")) return;
      e.preventDefault();
      const step = e.deltaY > 0 ? -0.05 : 0.05;
      setZoom((z) => Math.max(least, Math.min(MAX_ZOOM, Math.round((z + step) * 100) / 100)));
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => stage.removeEventListener("wheel", onWheel);
  }, [stageRef, setZoom, least, enabled]);
}

/** Moving the view by hand. `move` says whether that's what is going on. */
export function usePan() {
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const start = useRef<{ pointer: Point; pan: Point } | null>(null);
  return {
    pan,
    setPan,
    isPanning,
    begin: (e: PointerEvent) => {
      start.current = { pointer: { x: e.clientX, y: e.clientY }, pan };
      setIsPanning(true);
    },
    move: (e: PointerEvent): boolean => {
      if (!start.current) return false;
      const { pointer, pan } = start.current;
      setPan({ x: pan.x + e.clientX - pointer.x, y: pan.y + e.clientY - pointer.y });
      return true;
    },
    /** Says whether the view was being moved. */
    end: (): boolean => {
      const was = start.current !== null;
      start.current = null;
      setIsPanning(false);
      return was;
    },
  };
}

/** A box drawn to select what's inside. Points are in the plan's cm. */
export function useMarquee() {
  const [rect, setRect] = useState<MarqueeRect | null>(null);
  const start = useRef<(Point & { add: boolean }) | null>(null);
  return {
    rect,
    begin: (at: Point, add = false) => {
      start.current = { ...at, add };
      setRect({ ...at, w: 0, h: 0 });
    },
    move: (at: () => Point): boolean => {
      if (!start.current) return false;
      setRect(marqueeBetween(start.current, at()));
      return true;
    },
    /** What was in the box, and whether it adds to the selection; null when there was none. */
    end: (things: Parameters<typeof insideMarquee>[1]): { ids: string[]; add: boolean } | null => {
      const began = start.current;
      start.current = null;
      setRect(null);
      return began && rect ? { ids: insideMarquee(rect, things), add: began.add } : null;
    },
  };
}

/** Lets go of a pointer, whether or not it was still held. */
export function release(e: PointerEvent): void {
  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
    e.currentTarget.releasePointerCapture(e.pointerId);
  }
}
