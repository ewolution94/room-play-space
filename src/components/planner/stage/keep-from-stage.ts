import type { SyntheticEvent } from "react";

const stop = (e: SyntheticEvent) => e.stopPropagation();

/** Keeps presses on something floating over a stage from reaching the stage. */
export const keepFromStage = {
  onPointerDown: stop,
  onPointerMove: stop,
  onPointerUp: stop,
  onMouseDown: stop,
  onMouseUp: stop,
  onClick: stop,
  onTouchStart: stop,
};
