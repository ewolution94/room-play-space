import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";
import { clampInspectorPos, foldedInspectorWidth, nudgeInspectorPos } from "@/lib/canvas-layout";

/**
 * The inspector floating over a stage: where it is, whether it's folded, and moving it by its header or,
 * on the header's grip, with the arrow keys (Shift for bigger steps).
 *
 * While it's dragged only its transform changes, at most once a frame; React hears of the new place when
 * it's let go. That's what keeps a panel full of fields smooth.
 *
 * A stage too narrow for it and the view options side by side (an upright tablet) has one of them open
 * at a time.
 */
export function useFloatingPanel(stageRef: RefObject<HTMLElement | null>, stageW: number) {
  const [pos, setPos] = useState({ x: 16, y: 80 });
  const [collapsed, setCollapsed] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const posRef = useRef(pos);
  useEffect(() => {
    posRef.current = pos;
  }, [pos]);

  const onHeaderPointerDown = useCallback(
    (e: ReactPointerEvent) => {
      // A button never starts a drag (folding), except the grip, which is one for the keyboard.
      const button = (e.target as HTMLElement).closest("button");
      if (button && !button.hasAttribute("data-drag-handle")) return;
      e.preventDefault();
      e.stopPropagation();
      const header = e.currentTarget as HTMLElement;
      const panel = panelRef.current;
      const stage = stageRef.current;
      if (!panel || !stage) return;
      try {
        header.setPointerCapture(e.pointerId);
      } catch {
        // Not needed: move and up are heard on the window.
      }
      panel.style.transition = "none";
      document.body.style.cursor = "grabbing";
      document.body.style.userSelect = "none";

      const from = { x: e.clientX, y: e.clientY };
      const start = posRef.current;
      let at = start;
      let frame: number | null = null;

      const move = (ev: PointerEvent) => {
        const bounds = stage.getBoundingClientRect();
        at = clampInspectorPos(
          start.x + ev.clientX - from.x,
          start.y + ev.clientY - from.y,
          bounds,
          { width: panel.offsetWidth, height: panel.offsetHeight },
        );
        frame ??= requestAnimationFrame(() => {
          panel.style.transform = `translate3d(${at.x}px, ${at.y}px, 0)`;
          frame = null;
        });
      };
      const up = (ev: PointerEvent) => {
        if (header.hasPointerCapture(ev.pointerId)) header.releasePointerCapture(ev.pointerId);
        window.removeEventListener("pointermove", move, { capture: true });
        window.removeEventListener("pointerup", up, { capture: true });
        window.removeEventListener("pointercancel", up, { capture: true });
        if (frame !== null) cancelAnimationFrame(frame);
        panel.style.transition = "";
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
        setPos(at);
      };
      window.addEventListener("pointermove", move, { capture: true });
      window.addEventListener("pointerup", up, { capture: true });
      window.addEventListener("pointercancel", up, { capture: true });
    },
    [stageRef],
  );

  const onHeaderKeyDown = useCallback(
    (e: ReactKeyboardEvent) => {
      const stage = stageRef.current;
      const panel = panelRef.current;
      if (!stage || !panel) return;
      const next = nudgeInspectorPos(
        posRef.current,
        e.key,
        e.shiftKey,
        stage.getBoundingClientRect(),
        { width: panel.offsetWidth, height: panel.offsetHeight },
      );
      if (!next) return;
      // Kept from the window's arrow keys, which move the selection.
      e.preventDefault();
      e.stopPropagation();
      setPos(next);
    },
    [stageRef],
  );

  const folded = foldedInspectorWidth(stageW);
  return {
    panelRef,
    pos,
    /** Folded on a narrow stage it leaves the view options their place. */
    width: collapsed ? folded : undefined,
    /** Folds it so the view options can open, where they'd lie on each other. */
    makeRoom: folded !== undefined && !collapsed ? () => setCollapsed(true) : undefined,
    collapsed,
    setCollapsed,
    /** For the inspector inside. */
    header: {
      isCollapsed: collapsed,
      onToggleCollapse: () => setCollapsed((c) => !c),
      onHeaderPointerDown,
      onHeaderKeyDown,
    },
  };
}

export type FloatingPanelState = ReturnType<typeof useFloatingPanel>;
