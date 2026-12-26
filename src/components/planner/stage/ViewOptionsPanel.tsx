import { Eye, HelpCircle } from "lucide-react";
import type { Dispatch, ReactNode, SetStateAction } from "react";
import { OptionCheckbox } from "@/components/planner/OptionCheckbox";
import { keepFromStage } from "@/components/planner/stage/keep-from-stage";
import { HoverTooltip } from "@/components/ui/hover-tooltip";
import { useSettings } from "@/hooks/use-settings";
import { MAX_ZOOM } from "@/hooks/use-stage";

interface ViewOptionsPanelProps {
  lang: string;
  title: string;
  /** Set while the inspector lies open where this panel goes (an upright tablet): folds it. */
  makeRoom?: () => void;
  zoom: number;
  setZoom: Dispatch<SetStateAction<number>>;
  leastZoom: number;
  /** The options, as ViewOption lines. */
  children: ReactNode;
  /** Below the zoom. */
  footer?: ReactNode;
}

/** The 2D canvas's options and zoom, behind the button that says how far it's zoomed. */
export function ViewOptionsPanel({
  lang,
  title,
  makeRoom,
  zoom,
  setZoom,
  leastZoom,
  children,
  footer,
}: ViewOptionsPanelProps) {
  const { settings, updateView } = useSettings();
  const de = lang === "de";
  const open = settings.view.optionsPanel && !makeRoom;
  const label = de ? "Ansichtsoptionen" : "View Options";
  const percent = Math.round(zoom * 100);
  const step = (by: number) =>
    setZoom((z) => Math.max(leastZoom, Math.min(MAX_ZOOM, Math.round((z + by) * 10) / 10)));
  const stepButton = (words: string, tip: string, by: number, sign: string) => (
    <HoverTooltip content={tip}>
      <button
        aria-label={words}
        onClick={() => step(by)}
        className="h-7 w-7 shrink-0 rounded-md border border-border bg-background hover:bg-accent text-[11px] font-bold flex items-center justify-center transition-colors"
      >
        {sign}
      </button>
    </HoverTooltip>
  );

  return (
    <>
      <HoverTooltip content={label}>
        <button
          type="button"
          aria-label={label}
          aria-expanded={open}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => {
            makeRoom?.();
            updateView({ optionsPanel: !open });
          }}
          data-covers-plan=""
          className="absolute top-3 right-3 z-50 flex h-9 items-center gap-1.5 px-3 text-xs font-medium tabular-nums rounded-full border border-border/40 bg-background/85 backdrop-blur-md shadow-md text-foreground hover:bg-accent transition-colors"
        >
          <Eye className="h-4 w-4" />
          {percent} %
        </button>
      </HoverTooltip>
      <div
        {...keepFromStage}
        data-covers-plan=""
        className={`absolute top-14 right-3 z-50 pointer-events-auto w-52 flex flex-col gap-2 rounded-xl border border-border/40 bg-background/85 backdrop-blur-md p-3 shadow-md select-none text-[11px] text-foreground animate-in fade-in slide-in-from-top-1 duration-200 ${open ? "" : "hidden"}`}
      >
        <div className="flex items-center justify-between font-semibold border-b border-border/20 pb-1.5 text-xs">
          <span>{title}</span>
        </div>
        {children}
        <div className="flex flex-col gap-1 border-t border-border/20 pt-2 mt-1">
          <div className="flex items-center justify-between font-medium text-xs">
            <span>Zoom</span>
            <span className="font-semibold text-primary">{percent}%</span>
          </div>
          <div className="flex items-center gap-2 mt-0.5">
            {stepButton(
              de ? "Verkleinern" : "Zoom out",
              de ? "Herauszoomen" : "Zoom out",
              -0.1,
              "−",
            )}
            <input
              type="range"
              aria-label="Zoom"
              min={leastZoom}
              max={MAX_ZOOM}
              step="0.05"
              value={zoom}
              onChange={(e) => setZoom(parseFloat(e.target.value))}
              className="min-w-0 flex-1 h-1 bg-secondary rounded-lg appearance-none cursor-pointer accent-primary"
            />
            {stepButton(de ? "Vergrößern" : "Zoom in", de ? "Hineinzoomen" : "Zoom in", 0.1, "+")}
          </div>
        </div>
        {footer}
      </div>
    </>
  );
}

/** One option: a checkbox, its words and, if they need it, an explanation behind a "?". */
export function ViewOption({
  label,
  help,
  className = "",
  ...box
}: {
  label: string;
  help?: string;
  checked: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <OptionCheckbox {...box} className={`hover:text-primary transition-colors ${className}`}>
      {help ? (
        <span className="flex items-center gap-1">
          {label}
          <HoverTooltip content={help}>
            <span className="cursor-help inline-flex items-center">
              <HelpCircle className="h-3 w-3 text-muted-foreground hover:text-foreground transition-colors" />
            </span>
          </HoverTooltip>
        </span>
      ) : (
        <span>{label}</span>
      )}
    </OptionCheckbox>
  );
}
