import { Ruler, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { RoomPlanner } from "@/hooks/use-room-planner";

/** Measuring on the plan. */
export function RulerButton({ planner }: { planner: RoomPlanner }) {
  const { t, rulerMode, setRulerMode, threeDActive } = planner;
  return (
    <Button
      aria-pressed={rulerMode}
      id="tour-ruler"
      variant="ghost"
      size="sm"
      disabled={threeDActive}
      onClick={() => setRulerMode((on) => !on)}
      className={`h-8 rounded-full px-3 text-xs gap-1.5 font-medium ${
        rulerMode
          ? "text-accent-foreground bg-accent hover:bg-accent/70"
          : "text-muted-foreground hover:text-foreground"
      }`}
    >
      <Ruler className="h-3.5 w-3.5" />
      {t.ruler}
    </Button>
  );
}

/** While it's on: what to do, then the way to start over. */
export function RulerNote({ planner }: { planner: RoomPlanner }) {
  const { t, rulerStart, clearRuler } = planner;
  const look =
    "flex h-8 items-center gap-1 whitespace-nowrap rounded-full border border-border/40 bg-background/90 px-3 text-xs shadow-md backdrop-blur-md";
  return rulerStart ? (
    <button
      type="button"
      onClick={clearRuler}
      className={`${look} font-medium text-destructive hover:bg-accent`}
    >
      <X className="h-3.5 w-3.5" />
      {t.rulerClear}
    </button>
  ) : (
    <span role="status" className={`${look} text-muted-foreground`}>
      {t.rulerHint}
    </span>
  );
}
