import { HoverTooltip } from "@/components/ui/hover-tooltip";
import type { Lang } from "@/types/planner";

interface ViewSwitchProps {
  lang: Lang;
  threeD: boolean;
  setThreeD: (on: boolean) => void;
  /** Why there's no 3D yet; pressing it then says so (`onBlocked`), or a tooltip does. */
  blocked?: string | null;
  onBlocked?: (reason: string) => void;
  /** For thumbs, and a pill of its own. */
  large?: boolean;
}

/** 2D or 3D, the same two buttons on every plan. */
export function ViewSwitch({
  lang,
  threeD,
  setThreeD,
  blocked = null,
  onBlocked,
  large,
}: ViewSwitchProps) {
  const option = (on: boolean) => {
    const off = on && !threeD && blocked !== null;
    const look =
      threeD === on
        ? "bg-accent text-accent-foreground"
        : off
          ? "cursor-not-allowed text-muted-foreground/50"
          : "text-muted-foreground hover:text-foreground";
    return (
      <button
        type="button"
        aria-pressed={threeD === on}
        aria-disabled={off}
        onClick={() => (off ? onBlocked?.(blocked) : setThreeD(on))}
        className={`rounded-full font-semibold transition-colors ${large ? "h-9 w-12 text-sm" : "h-8 w-11 text-xs"} ${look}`}
      >
        {on ? "3D" : "2D"}
      </button>
    );
  };
  return (
    <div
      id="tour-3d-toggle"
      role="group"
      aria-label={lang === "de" ? "Ansicht" : "View"}
      className={`flex items-center gap-0.5 select-none ${large ? "pointer-events-auto rounded-full border border-border/60 bg-background/90 p-1 shadow-md backdrop-blur-md" : ""}`}
    >
      {option(false)}
      {blocked && !threeD ? (
        <HoverTooltip content={blocked}>{option(true)}</HoverTooltip>
      ) : (
        option(true)
      )}
    </div>
  );
}
