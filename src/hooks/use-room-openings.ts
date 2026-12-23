import type { Dispatch, SetStateAction } from "react";
import { toast } from "sonner";
import type { HistoryControls } from "@/hooks/use-history";
import {
  OPENING_GEOMETRY,
  isSwingingOpening,
  isWallOpening,
  requiredWallHeight,
} from "@/lib/openings";
import type { TranslationStrings } from "@/lib/planner-translations";
import {
  MIN_DORMER_WIDTH,
  NEW_DORMER_WIDTH,
  defaultRoofWindowSill,
  dormerWindowSpan,
  freeDormerPosition,
  insideDormer,
  newRoomProblem,
  openingProblem,
  roomProblemMessage,
  wallForKey,
  wallLength,
  type RoomProblem,
  type RoomShell,
} from "@/lib/roof-windows";
import type { Dormer, WallSlope, WallSlopeMap } from "@/lib/wall-slopes";
import type { Opening, OpeningKind, Point } from "@/types/planner";

/** A new door or window as the dialog has it. Leaves and slope length only count where they apply. */
export interface OpeningDraft {
  wall: Opening["wall"];
  position: number;
  width: number;
  leaves: 1 | 2;
  slopeLength: number;
}

/**
 * Doors, windows, slopes and dormers, and the height they all depend on. Every edit is refused, with the
 * reason, when it would leave something that can't be built (lib/roof-windows.ts).
 */
export function useRoomOpenings({
  t,
  history,
  corners,
  openings,
  setOpenings,
  wallSlopes,
  setWallSlopes,
  ceilingHeight,
  setCeilingHeight,
}: {
  t: TranslationStrings;
  history: HistoryControls;
  corners: Point[];
  openings: Opening[];
  setOpenings: Dispatch<SetStateAction<Opening[]>>;
  wallSlopes: WallSlopeMap;
  setWallSlopes: Dispatch<SetStateAction<WallSlopeMap>>;
  ceilingHeight: number;
  setCeilingHeight: Dispatch<SetStateAction<number>>;
}) {
  // The room as the opening and dormer rules see it (lib/roof-windows.ts).
  const roomShell = (patch: Partial<RoomShell> = {}): RoomShell => ({
    corners,
    wallSlopes,
    ceilingHeight,
    openings,
    ...patch,
  });

  /**
   * Refuses an edit, with the reason, when it would leave a door, window,
   * roof window or dormer that can't be built: off its wall, overlapping,
   * taller than the wall or dormer it's in, out of its slope. Only problems
   * the edit introduces count, so a room imported with one isn't locked.
   */
  const refusesEdit = (
    after: Partial<RoomShell>,
    messageFor?: (p: RoomProblem) => string | undefined,
    quiet = false,
    about?: (p: RoomProblem) => boolean,
  ): boolean => {
    const problem = newRoomProblem(roomShell(), roomShell(after), about);
    if (!problem) return false;
    if (!quiet) toast.error(messageFor?.(problem) ?? roomProblemMessage(problem, t));
    return true;
  };

  const addOpening = (kind: OpeningKind, draft: OpeningDraft) => {
    const slope = wallSlopes[String(draft.wall)];
    const { wall, position, width, slopeLength } = draft;
    const candidate: Opening = { id: crypto.randomUUID(), kind, wall, position, width };
    // What you walk through has hinges; a terrace door is a door that happens to be glazed.
    if (isSwingingOpening(kind)) Object.assign(candidate, { hinge: "start", swing: "in" });
    if (kind === "terrace-door") candidate.leaves = draft.leaves;
    if (kind === "roof-window") {
      // 100 cm up the slope (or at the knee wall), lower if it would run past the flat ceiling.
      candidate.sill =
        (slope && defaultRoofWindowSill(slope, slopeLength, ceilingHeight)) ||
        OPENING_GEOMETRY["roof-window"].sill;
      candidate.slopeLength = slopeLength;
    }
    // Every rule an opening has to keep -- on its wall, clear of the others,
    // no taller than its wall (or dormer), a roof window inside its slope --
    // lives in openingProblem, shared with editing and the slope edits.
    const problem = openingProblem(candidate, roomShell({ openings: [...openings, candidate] }));
    if (problem) {
      toast.error(roomProblemMessage({ key: "", problem, opening: candidate }, t));
      return;
    }
    history.record();
    setOpenings((p) => [...p, candidate]);
  };
  /**
   * The wall-height field, guarded: shortening the walls below an opening
   * already in them would leave that opening protruding with no wall around
   * it, so it's refused with a message naming the height that's blocking it.
   *
   * Only this user-facing setter is guarded. Undo/redo restore and file
   * import call the raw setState directly -- they replay a state that
   * existed as a whole, and validating one field of it in isolation would
   * corrupt history.
   */
  const applyCeilingHeight: Dispatch<SetStateAction<number>> = (value) => {
    const next = typeof value === "function" ? value(ceilingHeight) : value;
    const needed = requiredWallHeight(openings);
    if (next < needed) {
      toast.error(t.ceilingBelowOpenings(needed));
      return;
    }
    // Roof windows and dormers depend on it too: the slope's pitch changes
    // with the ceiling it rises to.
    if (refusesEdit({ ceilingHeight: next })) return;
    history.recordRun("ceilingHeight");
    setCeilingHeight(next);
  };

  const applyWallSlopes: Dispatch<SetStateAction<WallSlopeMap>> = (value) => {
    const next = typeof value === "function" ? value(wallSlopes) : value;
    // A knee wall raised above a roof window, a run shortened past a dormer:
    // refused like any other edit that leaves something unbuildable.
    if (refusesEdit({ wallSlopes: next })) return;
    history.recordRun("wallSlopes");
    setWallSlopes(next);
  };

  const removeOpening = (id: string) => {
    history.record();
    setOpenings((p) => p.filter((o) => o.id !== id));
  };
  const updateOpening = (id: string, patch: Partial<Opening>) => {
    const current = openings.find((o) => o.id === id);
    if (!current) return;
    const merged = { ...current, ...patch };
    // Only re-validate when the edit actually touches placement -- a color
    // or hinge/swing change can't push a door/window out of bounds or into
    // an overlap, so it skips straight to committing.
    const placement = (
      ["position", "width", "wall", "kind", "leaves", "sill", "slopeLength"] as const
    ).some((key) => patch[key] !== undefined);
    const refused =
      placement &&
      refusesEdit(
        { openings: openings.map((o) => (o.id === id ? merged : o)) },
        undefined,
        false,
        (p) => p.opening?.id === id,
      );
    if (refused) return;
    history.record();
    setOpenings((p) => p.map((o) => (o.id === id ? merged : o)));
  };

  // -------- Slopes, dormers --------
  // Each of these changes the slopes and the openings together, as one undo
  // step, and refuses (with the reason) anything that can't be built.

  /** Gives a wall a slope, or takes it away. Either way the openings on that
   * wall go: a knee wall only holds them inside a dormer, and a roof window
   * has nothing to sit in without the slope. The Inspector asks first. */
  const setWallSlope = (wallKey: string, slope: WallSlope | null) => {
    const nextSlopes = { ...wallSlopes };
    if (slope) nextSlopes[wallKey] = slope;
    else delete nextSlopes[wallKey];
    history.record();
    setWallSlopes(nextSlopes);
    setOpenings((p) => p.filter((o) => String(o.wall) !== wallKey));
  };

  /** A new dormer, in the first free stretch of the slope, with a window in
   * its front when one fits. */
  const addDormer = (wallKey: string) => {
    const slope = wallSlopes[wallKey];
    const wall = wallForKey(wallKey);
    if (!slope || wall === null) return;
    const len = wallLength(corners, wall);
    const width = Math.max(MIN_DORMER_WIDTH, Math.min(NEW_DORMER_WIDTH, Math.floor(len - 20)));
    const position = freeDormerPosition(wallKey, width, roomShell());
    if (position === null) {
      toast.error(t.dormerNoRoom);
      return;
    }
    const dormer: Dormer = { id: crypto.randomUUID(), position, width };
    const nextSlopes = {
      ...wallSlopes,
      [wallKey]: { ...slope, dormers: [...(slope.dormers ?? []), dormer] },
    };
    const span = dormerWindowSpan(dormer, ceilingHeight);
    const nextOpenings: Opening[] = span
      ? [...openings, { id: crypto.randomUUID(), kind: "window", wall, ...span }]
      : openings;
    if (refusesEdit({ wallSlopes: nextSlopes, openings: nextOpenings })) return;
    history.record();
    setWallSlopes(nextSlopes);
    setOpenings(nextOpenings);
  };

  /** Moves or resizes a dormer. Its doors and windows move with it. A drag
   * on the plan passes `quiet` (a refused step just doesn't move it) and
   * `history: false` (it took its one undo step when it started). */
  const updateDormer = (
    wallKey: string,
    id: string,
    patch: Partial<Omit<Dormer, "id">>,
    options: { quiet?: boolean; history?: boolean } = {},
  ) => {
    const slope = wallSlopes[wallKey];
    const dormer = slope?.dormers?.find((d) => d.id === id);
    if (!slope || !dormer) return;
    const next: Dormer = { ...dormer, ...patch };
    if (patch.height === undefined && "height" in patch) delete next.height;
    const shift = next.position - dormer.position;
    const nextOpenings = shift
      ? openings.map((o) =>
          String(o.wall) === wallKey && isWallOpening(o.kind) && insideDormer(o, dormer)
            ? { ...o, position: o.position + shift }
            : o,
        )
      : openings;
    const nextSlopes = {
      ...wallSlopes,
      [wallKey]: { ...slope, dormers: (slope.dormers ?? []).map((d) => (d.id === id ? next : d)) },
    };
    const refused = refusesEdit(
      { wallSlopes: nextSlopes, openings: nextOpenings },
      (p) => (p.opening && p.problem.code === "sloped-wall" ? t.dormerOpeningsOutside : undefined),
      options.quiet,
      (p) => p.dormer?.id === id,
    );
    if (refused) return;
    if (options.history !== false) history.recordRun(`dormer:${id}`);
    setWallSlopes(nextSlopes);
    if (shift) setOpenings(nextOpenings);
  };

  /** Takes a dormer away, and the doors and windows in its front with it. */
  const removeDormer = (wallKey: string, id: string) => {
    const slope = wallSlopes[wallKey];
    const dormer = slope?.dormers?.find((d) => d.id === id);
    if (!slope || !dormer) return;
    history.record();
    setWallSlopes({
      ...wallSlopes,
      [wallKey]: { ...slope, dormers: (slope.dormers ?? []).filter((d) => d.id !== id) },
    });
    setOpenings((p) =>
      p.filter(
        (o) => !(String(o.wall) === wallKey && isWallOpening(o.kind) && insideDormer(o, dormer)),
      ),
    );
  };

  return {
    addOpening,
    removeOpening,
    updateOpening,
    applyCeilingHeight,
    applyWallSlopes,
    roofActions: { setWallSlope, addDormer, updateDormer, removeDormer },
  };
}
