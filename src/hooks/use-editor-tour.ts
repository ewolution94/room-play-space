import { useCallback, useEffect, useState } from "react";
import { tourMemory } from "../../vendor/ewo/elements/tour.js";

/** What this device remembers: in localStorage once it was taken or declined. */
export const tour = tourMemory("planner-tour-v1-done");

export interface EditorTourState {
  open: boolean;
  /** The first-visit card is showing. */
  offered: boolean;
  start: () => void;
  /** Finished, skipped or declined; it isn't offered again. */
  end: () => void;
}

/**
 * The editor's tour is offered the first time someone lands in a room, never opened by itself: that
 * ambushed people who had just made one. The dashboard's "take the tour" has no editor to show, so it
 * hands over to the next room (`tour.handOver()`).
 */
export function useEditorTour(): EditorTourState {
  const [open, setOpen] = useState(false);
  const [offered, setOffered] = useState(false);
  useEffect(() => {
    if (tour.takeOver()) setOpen(true);
    else if (tour.wanted()) setOffered(true);
  }, []);
  const start = useCallback(() => {
    setOffered(false);
    setOpen(true);
  }, []);
  const end = useCallback(() => {
    setOpen(false);
    setOffered(false);
    tour.answered();
  }, []);
  return { open, offered, start, end };
}
