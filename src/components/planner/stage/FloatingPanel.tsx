import type { ReactNode } from "react";
import { keepFromStage } from "@/components/planner/stage/keep-from-stage";
import type { FloatingPanelState } from "@/hooks/use-floating-panel";
import { inspectorMaxHeight } from "@/lib/canvas-layout";

/** The inspector's place over the stage (use-floating-panel.ts). */
export function FloatingPanel({
  panel,
  coversPlan = false,
  children,
}: {
  panel: FloatingPanelState;
  /** Always there, so plans open clear of it (use-plan-frame.ts). */
  coversPlan?: boolean;
  children: ReactNode;
}) {
  const { x, y } = panel.pos;
  return (
    <div
      ref={panel.panelRef}
      // The wheel scrolls it instead of zooming the plan (use-stage.ts).
      data-stage-overlay=""
      data-covers-plan={coversPlan ? "inspector" : undefined}
      className="absolute left-0 top-0 z-40 flex w-72 flex-col pointer-events-auto cursor-default animate-in fade-in slide-in-from-bottom-2 duration-200"
      style={{
        width: panel.width,
        transform: `translate3d(${x}px, ${y}px, 0)`,
        willChange: "transform",
        // Its bottom edge stays clear of the strip of controls; past that its body scrolls.
        maxHeight: inspectorMaxHeight(y),
      }}
      {...keepFromStage}
    >
      {children}
    </div>
  );
}
