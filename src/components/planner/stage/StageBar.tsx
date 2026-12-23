import type { ReactNode } from "react";
import { ShortcutsButton } from "@/components/planner/stage/ShortcutsButton";
import { ViewSwitch } from "@/components/planner/stage/ViewSwitch";
import { keepFromStage } from "@/components/planner/stage/keep-from-stage";
import type { Lang } from "@/types/planner";

/**
 * The bar at the bottom centre of a stage, the same for a room and a home: its tools, 2D or 3D, and the
 * keys behind "?".
 */
export function StageBar({
  lang,
  view,
  threeD,
  setThreeD,
  blocked,
  tools,
  note,
}: {
  lang: Lang;
  view: "room" | "home";
  threeD: boolean;
  setThreeD: (on: boolean) => void;
  blocked?: string | null;
  /** Before the switch. They stay in 3D, greyed out, so the switch doesn't move. */
  tools?: ReactNode;
  /** What a tool has to say, above the bar for the same reason. */
  note?: ReactNode;
}) {
  return (
    <div
      {...keepFromStage}
      className="absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 cursor-default flex-col items-center gap-2 select-none"
    >
      {note}
      <div className="flex items-center gap-1 rounded-full border border-border/40 bg-background/80 p-1 shadow-lg backdrop-blur-md">
        {tools && (
          <>
            {tools}
            <span className="h-4 w-px bg-border" />
          </>
        )}
        <ViewSwitch lang={lang} threeD={threeD} setThreeD={setThreeD} blocked={blocked} />
        <span className="h-4 w-px bg-border" />
        <ShortcutsButton lang={lang} view={threeD ? "three" : view} />
      </div>
    </div>
  );
}
