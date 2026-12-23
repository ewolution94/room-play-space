import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { ITEM_PANEL_H, clearFrame, type Frame, type Rect } from "@/lib/canvas-layout";

/**
 * Where a plan sits when it opens, and how large: the biggest it can be with nothing lying on it.
 *
 * Measured when the stage, the plan's own size or `key` changes, never while a panel is dragged:
 * the plan doesn't dodge the panels, it only starts clear of them.
 */
export function usePlanFrame(
  stageRef: RefObject<HTMLDivElement | null>,
  stage: { w: number; h: number },
  content: { w: number; h: number },
  key: string,
  /** Kept free for a panel that isn't open yet. */
  reserved?: Rect,
): Frame {
  const { w: stageW, h: stageH } = stage;
  const { w, h } = content;
  const [frame, setFrame] = useState<Frame>(() =>
    clearFrame({ w: stageW, h: stageH }, [], { w, h }),
  );
  const reservedRef = useRef(reserved);
  useLayoutEffect(() => {
    reservedRef.current = reserved;
  });
  useLayoutEffect(() => {
    const panels = stageRef.current ? coveringPanels(stageRef.current) : [];
    if (reservedRef.current) panels.push(reservedRef.current);
    setFrame(clearFrame({ w: stageW, h: stageH }, panels, { w, h }));
  }, [stageRef, stageW, stageH, w, h, key]);
  return frame;
}

/** The stage's floating panels, from their layout: an entrance animation doesn't move it. */
function coveringPanels(stage: HTMLElement): Rect[] {
  return [...stage.querySelectorAll<HTMLElement>("[data-covers-plan]")]
    .filter((el) => el.offsetWidth > 0)
    .map((el) => {
      const moved = new DOMMatrix(el.style.transform);
      return {
        x: el.offsetLeft + moved.e,
        y: el.offsetTop + moved.f,
        w: el.offsetWidth,
        // The inspector grows when an item is selected: count the room it may take.
        h:
          el.dataset.coversPlan === "inspector"
            ? Math.max(el.offsetHeight, ITEM_PANEL_H)
            : el.offsetHeight,
      };
    });
}
