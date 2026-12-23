import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type PointerEvent,
  type SetStateAction,
} from "react";
import type { HistoryControls } from "@/hooks/use-history";
import { release } from "@/hooks/use-stage";
import { arrowWay, isElsewhere, undoKey } from "@/lib/keys";
import { grabRooms, moveRooms, nudgeRooms, type RoomMove } from "@/lib/room-drag";
import type { Point, RoomLayout } from "@/types/planner";

const NONE: ReadonlySet<string> = new Set();

interface RoomMovingOptions {
  rooms: RoomLayout[];
  setRooms: Dispatch<SetStateAction<RoomLayout[]>>;
  history: HistoryControls;
  /** The selection: one room, or several. */
  selectedRoomId: string | null;
  selectedRoomIds: ReadonlySet<string>;
  selectRoom: (id: string) => void;
  collision: boolean;
  /** px per cm */
  scale: number;
}

/** Moving a home's rooms by hand and with the arrow keys, and undo and redo by keyboard. */
export function useRoomMoving({
  rooms,
  setRooms,
  history,
  selectedRoomId,
  selectedRoomIds,
  selectRoom,
  collision,
  scale,
}: RoomMovingOptions) {
  const drag = useRef<{ move: RoomMove; from: Point } | null>(null);
  const [dragged, setDragged] = useState(NONE);
  // A room that can't move at all lights up briefly instead of doing nothing.
  const [blocked, setBlocked] = useState(NONE);
  const blockedTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(blockedTimer.current), []);

  const stop = () => {
    drag.current = null;
    setDragged(NONE);
  };

  const onPointerDown = (e: PointerEvent, room: RoomLayout) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    // One of several selected rooms takes the others along; any other becomes the selection.
    const together = selectedRoomIds.has(room.id) && selectedRoomIds.size > 1;
    const ids = together ? [...selectedRoomIds] : [room.id];
    if (!together) selectRoom(room.id);
    e.currentTarget.setPointerCapture(e.pointerId);
    history.recordOnChange();
    drag.current = { move: grabRooms(rooms, ids), from: { x: e.clientX, y: e.clientY } };
    setDragged(new Set(ids));
  };

  const onPointerMove = (e: PointerEvent) => {
    if (!drag.current) return;
    e.stopPropagation();
    const { move, from } = drag.current;
    const way = { x: (e.clientX - from.x) / scale, y: (e.clientY - from.y) / scale };
    let stuck: string[] = [];
    // From the latest rooms, not this render's: several moves can arrive before the next one.
    setRooms((prev) => {
      const next = moveRooms(prev, move, way, collision);
      stuck = next.blocked;
      return next.rooms;
    });
    if (stuck.length === 0) return;
    setBlocked(new Set(stuck));
    clearTimeout(blockedTimer.current);
    blockedTimer.current = setTimeout(() => setBlocked(NONE), 220);
  };

  const onPointerUp = (e: PointerEvent) => {
    release(e);
    stop();
  };

  const { record, undo, redo } = history;
  const nudge = useCallback(
    (way: Point): boolean => {
      const ids =
        selectedRoomIds.size > 0
          ? selectedRoomIds
          : new Set(selectedRoomId ? [selectedRoomId] : []);
      if (ids.size === 0) return false;
      record();
      setRooms((prev) => nudgeRooms(prev, ids, way, collision));
      return true;
    },
    [selectedRoomId, selectedRoomIds, collision, record, setRooms],
  );
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isElsewhere(e)) return;
      const step = undoKey(e);
      if (step) (step === "undo" ? undo : redo)();
      else {
        const way = arrowWay(e);
        if (!way || !nudge(way)) return;
      }
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [nudge, undo, redo]);

  return { dragged, blocked, stop, onPointerDown, onPointerMove, onPointerUp };
}
