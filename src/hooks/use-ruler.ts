import { useCallback, useEffect, useState } from "react";
import type { Point } from "@/types/planner";

/** Measuring: two presses, start and end; a third begins again. */
export function useRuler() {
  const [rulerMode, setRulerMode] = useState(false);
  const [rulerStart, setRulerStart] = useState<Point | null>(null);
  const [rulerEnd, setRulerEnd] = useState<Point | null>(null);
  const [rulerHover, setRulerHover] = useState<Point | null>(null);
  const clearRuler = useCallback(() => {
    setRulerStart(null);
    setRulerEnd(null);
    setRulerHover(null);
  }, []);
  useEffect(() => {
    if (!rulerMode) clearRuler();
  }, [rulerMode, clearRuler]);

  const pressRuler = (at: Point) => {
    if (rulerStart && !rulerEnd) {
      setRulerEnd(at);
      return;
    }
    setRulerStart(at);
    setRulerEnd(null);
    setRulerHover(at);
  };
  return {
    rulerMode,
    setRulerMode,
    rulerStart,
    rulerEnd,
    rulerHover,
    setRulerHover,
    clearRuler,
    pressRuler,
  };
}
