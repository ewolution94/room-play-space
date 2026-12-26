import type { Dispatch, SetStateAction } from "react";
import { ViewOption, ViewOptionsPanel } from "@/components/planner/stage/ViewOptionsPanel";
import { HoverTooltip } from "@/components/ui/hover-tooltip";
import { useSettings } from "@/hooks/use-settings";

/** What the home's plan shows, how it's edited, and its zoom. */
export function HomeViewOptions({
  lang,
  collisionEnabled,
  setCollisionEnabled,
  multiSelectMode,
  setMultiSelectMode,
  zoom,
  setZoom,
  leastZoom,
  resetView,
  makeRoom,
}: {
  lang: string;
  collisionEnabled: boolean;
  setCollisionEnabled: (on: boolean) => void;
  multiSelectMode: boolean;
  setMultiSelectMode: (on: boolean) => void;
  zoom: number;
  setZoom: Dispatch<SetStateAction<number>>;
  leastZoom: number;
  resetView: () => void;
  makeRoom?: () => void;
}) {
  const { settings, updateView } = useSettings();
  const { view } = settings;
  const de = lang === "de";
  return (
    <ViewOptionsPanel
      makeRoom={makeRoom}
      lang={lang}
      title={de ? "Ansichtsoptionen" : "View Options"}
      zoom={zoom}
      setZoom={setZoom}
      leastZoom={leastZoom}
      footer={
        <div className="border-t border-border/20 pt-2">
          <button
            onClick={resetView}
            className="w-full h-7 rounded border border-border bg-background hover:bg-accent text-xs font-semibold flex items-center justify-center gap-1 transition-colors text-muted-foreground hover:text-foreground"
          >
            <span>{de ? "Ansicht zurücksetzen" : "Reset View"}</span>
          </button>
        </div>
      }
    >
      <ViewOption
        className="py-1"
        label={de ? "Kollision aktivieren" : "Enable Collision"}
        checked={collisionEnabled}
        onChange={setCollisionEnabled}
      />
      <ViewOption
        className="py-1"
        label={de ? "Möbel anzeigen" : "Show Furniture"}
        checked={view.homeFurniture}
        onChange={(homeFurniture) => updateView({ homeFurniture })}
      />
      <ViewOption
        className="py-1"
        label={de ? "Maße anzeigen" : "Show Dimensions"}
        checked={view.homeDimensions}
        onChange={(homeDimensions) => updateView({ homeDimensions })}
      />
      <ViewOption
        className="py-1"
        label={de ? "Beschriftungen anzeigen" : "Show Labels"}
        checked={view.homeLabels}
        onChange={(homeLabels) => updateView({ homeLabels })}
      />
      <ViewOption
        className="py-1"
        label={de ? "Bodenbelag anzeigen" : "Show Flooring"}
        checked={view.homeFlooring}
        onChange={(homeFlooring) => updateView({ homeFlooring })}
      />
      <HoverTooltip
        content={
          de
            ? "Tipp: Strg gedrückt halten aktiviert die Mehrfachauswahl vorübergehend."
            : "Tip: hold Ctrl to activate multi-select temporarily."
        }
      >
        <div>
          <ViewOption
            className="py-1"
            label={de ? "Mehrfachauswahl" : "Enable Multi-Select"}
            checked={multiSelectMode}
            onChange={setMultiSelectMode}
          />
        </div>
      </HoverTooltip>
    </ViewOptionsPanel>
  );
}
