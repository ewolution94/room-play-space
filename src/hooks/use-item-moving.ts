import {
  useEffect,
  useLayoutEffect,
  useRef,
  type Dispatch,
  type PointerEvent,
  type SetStateAction,
} from "react";
import type { HistoryControls } from "@/hooks/use-history";
import {
  dropItems,
  grab,
  moveItems,
  nudgeItems,
  snapMode,
  snapWay,
  turnItem,
  turnItemsByStep,
  type Floor,
  type ItemMove,
} from "@/lib/item-drag";
import { arrowWay, isElsewhere, undoKey } from "@/lib/keys";
import type { Item, Point, SnapGuide } from "@/types/planner";

type Drag =
  | { mode: "move"; move: ItemMove; from: Point }
  | {
      mode: "turn";
      id: string;
      /** The item's middle on the screen. */
      around: Point;
      startAngle: number;
      startRotation: number;
    };

const sameGuides = (a: SnapGuide[], b: SnapGuide[]) => JSON.stringify(a) === JSON.stringify(b);
const angleAround = (around: Point, e: { clientX: number; clientY: number }) =>
  (Math.atan2(e.clientY - around.y, e.clientX - around.x) * 180) / Math.PI;

interface ItemMovingOptions {
  history: HistoryControls;
  items: Item[];
  setItems: Dispatch<SetStateAction<Item[]>>;
  selectedIds: Set<string>;
  setSelectedIds: Dispatch<SetStateAction<Set<string>>>;
  floor: Floor;
  snap: boolean;
  setGuides: Dispatch<SetStateAction<SnapGuide[]>>;
  /** px per cm */
  scale: number;
  /** A place in the room, on the screen. */
  toScreen: (at: Point) => Point;
}

/**
 * Moving and turning furniture with the pointer. The rules are in lib/item-drag.ts; here a pointer
 * becomes a way and an angle.
 */
export function useItemMoving({
  history,
  items,
  setItems,
  selectedIds,
  setSelectedIds,
  floor,
  snap,
  setGuides,
  scale,
  toScreen,
}: ItemMovingOptions) {
  const drag = useRef<Drag | null>(null);

  const stop = () => {
    drag.current = null;
    setGuides([]);
  };

  const press = (e: PointerEvent, item: Item) => {
    e.stopPropagation();
    (e.target as Element).setPointerCapture(e.pointerId);
    if (e.shiftKey) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (!next.delete(item.id)) next.add(item.id);
        return next;
      });
      return;
    }
    // One of several selected items takes the others along; any other becomes the selection.
    const together = selectedIds.has(item.id) && selectedIds.size > 1;
    if (!together) setSelectedIds(new Set([item.id]));
    history.recordOnChange();
    drag.current = {
      mode: "move",
      move: grab(items, together ? selectedIds : [item.id], item.id),
      from: { x: e.clientX, y: e.clientY },
    };
  };

  const pressTurn = (e: PointerEvent, item: Item) => {
    e.stopPropagation();
    (e.target as Element).setPointerCapture(e.pointerId);
    const around = toScreen({ x: item.x + item.width / 2, y: item.y + item.length / 2 });
    history.recordOnChange();
    drag.current = {
      mode: "turn",
      id: item.id,
      around,
      startAngle: angleAround(around, e),
      startRotation: item.rotation,
    };
  };

  /** Says whether something is being moved. */
  const move = (e: PointerEvent): boolean => {
    const d = drag.current;
    if (!d) return false;
    const mode = snapMode(e, snap);
    if (d.mode === "turn") {
      const rotation = d.startRotation + angleAround(d.around, e) - d.startAngle;
      setItems((prev) => turnItem(prev, d.id, rotation, mode, floor));
      return true;
    }
    const pointer = { x: (e.clientX - d.from.x) / scale, y: (e.clientY - d.from.y) / scale };
    const { guides, ...way } = snapWay(items, d.move, pointer, floor.corners, mode, scale);
    setGuides((prev) => (sameGuides(prev, guides) ? prev : guides));
    // From the latest items, not this render's: several moves can arrive before the next one.
    setItems((prev) => moveItems(prev, d.move, way, floor));
    return true;
  };

  const drop = (): boolean => {
    const d = drag.current;
    if (!d) return false;
    if (d.mode === "move") setItems((prev) => dropItems(prev, d.move, floor.collision));
    stop();
    return true;
  };

  return { press, pressTurn, move, drop, stop };
}

/** The room editor's keys. `escape` says whether it had something else to close first. */
export function useItemKeys(options: {
  history: HistoryControls;
  setItems: Dispatch<SetStateAction<Item[]>>;
  selectedIds: Set<string>;
  clearSelection: () => void;
  floor: Floor;
  duplicateSelected: () => void;
  removeSelected: () => void;
  escape: () => boolean;
}): void {
  const latest = useRef(options);
  useLayoutEffect(() => {
    latest.current = options;
  });
  useEffect(() => {
    /** Says whether the key meant something. */
    const handle = (e: KeyboardEvent): boolean => {
      const { history, setItems, selectedIds, floor, ...on } = latest.current;
      const step = undoKey(e);
      if (step) {
        history[step]();
        return true;
      }
      if (e.key === "Escape" && on.escape()) return true;
      if (selectedIds.size === 0) return false;
      const key = e.key.toLowerCase();
      if (key === "d" && (e.ctrlKey || e.metaKey)) {
        on.duplicateSelected();
        return true;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        on.removeSelected();
        return true;
      }
      if (e.key === "Escape") {
        on.clearSelection();
        return false;
      }
      const way = arrowWay(e);
      const turns = key === "r" && !e.ctrlKey && !e.metaKey;
      if (!way && !turns) return false;
      history.record();
      setItems((prev) =>
        way
          ? nudgeItems(prev, selectedIds, way, floor)
          : turnItemsByStep(prev, selectedIds, e.shiftKey, floor),
      );
      return true;
    };
    const onKey = (e: KeyboardEvent) => {
      if (!isElsewhere(e) && handle(e)) e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
