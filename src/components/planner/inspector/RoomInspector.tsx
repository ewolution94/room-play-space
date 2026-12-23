import { useRef, useState } from "react";
import { ArrowUpDown, Maximize2, Ruler } from "lucide-react";
import {
  CompareMaterialsDialog,
  type CompareBefore,
  type CompareTab,
} from "@/components/planner/CompareMaterialsDialog";
import { LabeledField } from "@/components/planner/inspector/LabeledField";
import { FloorGroup, WallColorsGroup } from "@/components/planner/inspector/SurfaceGroups";
import { InspectorGroup } from "@/components/planner/sidebar/InspectorGroup";
import { RoomHeightSection } from "@/components/planner/sidebar/RoomHeightSection";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useInspectorGroups } from "@/hooks/use-inspector-groups";
import type { RoomPlanner } from "@/hooks/use-room-planner";

/** The room itself, while nothing in it is selected: size, height, walls and floor. */
export function RoomInspector({ planner }: { planner: RoomPlanner }) {
  const { t, lang, corners, openings, items, wallColors, setWallColors, flooring, setFlooring } =
    planner;
  const { draftW, setDraftW, draftL, setDraftL, dirty, applyRoom, ceilingHeight, wallSlopes } =
    planner;
  const de = lang === "de";
  const groups = useInspectorGroups();
  const slopeCount = Object.values(wallSlopes).filter(
    (s) => s.run > 0 && s.kneeHeight < ceilingHeight,
  ).length;

  // The comparison, and the floor and walls it opened on, to go back to. Kept after it closes, so the
  // dialog can animate out.
  const [compare, setCompare] = useState<{
    open: boolean;
    tab: CompareTab;
    before: CompareBefore;
  } | null>(null);
  const compareOpener = useRef<HTMLElement | null>(null);
  const openCompare = (tab: CompareTab, opener: HTMLElement) => {
    compareOpener.current = opener;
    setCompare({ open: true, tab, before: { flooring, wallColors } });
  };

  return (
    <div className="space-y-2">
      <InspectorGroup
        title={de ? "Maße" : "Dimensions"}
        icon={<Ruler className="h-3 w-3" />}
        open={groups.isOpen("size")}
        onToggle={() => groups.toggle("size")}
        summary={
          <span className="text-xs tabular-nums text-muted-foreground">
            {Math.round(Number(draftW) || 0)} × {Math.round(Number(draftL) || 0)} cm
          </span>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <LabeledField label={t.width} value={draftW} onChange={setDraftW} />
            <LabeledField label={t.length} value={draftL} onChange={setDraftL} />
          </div>
          <div className="space-y-1.5 pt-1">
            <Label className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
              <Maximize2 className="h-3 w-3 text-muted-foreground" />
              {de ? "Raumgröße Presets" : "Room Presets"}
            </Label>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { label: "3×3m", w: 300, l: 300 },
                { label: "4×3m", w: 400, l: 300 },
                { label: "5×4m", w: 500, l: 400 },
              ].map((preset) => (
                <Button
                  key={preset.label}
                  variant="outline"
                  size="sm"
                  type="button"
                  onClick={() => {
                    setDraftW(String(preset.w));
                    setDraftL(String(preset.l));
                    applyRoom(preset.w, preset.l);
                  }}
                  className="h-8 text-xs font-semibold active:scale-95 transition-all hover:bg-primary/5 hover:border-primary/40"
                >
                  {preset.label}
                </Button>
              ))}
            </div>
          </div>

          <Button
            onClick={() => applyRoom()}
            size="sm"
            type="button"
            className="w-full h-8 text-xs font-semibold active:scale-95 transition-all"
            disabled={!dirty}
          >
            {t.apply}
          </Button>
        </div>
      </InspectorGroup>
      <InspectorGroup
        title={de ? "Höhe & Schrägen" : "Height & Slopes"}
        icon={<ArrowUpDown className="h-3 w-3" />}
        open={groups.isOpen("height")}
        onToggle={() => groups.toggle("height")}
        summary={
          <span className="text-xs tabular-nums text-muted-foreground">
            {Math.round(ceilingHeight)} cm
            {slopeCount > 0 && (
              <span className="ml-1 text-amber-600 dark:text-amber-500">
                · {slopeCount}
                {de ? " Schr." : " slope"}
                {de ? "" : slopeCount > 1 ? "s" : ""}
              </span>
            )}
          </span>
        }
      >
        <RoomHeightSection
          t={t}
          lang={lang}
          corners={corners}
          ceilingHeight={ceilingHeight}
          setCeilingHeight={planner.setCeilingHeight}
          wallSlopes={wallSlopes}
          setWallSlopes={planner.setWallSlopes}
          roofActions={planner.roofActions}
          openings={planner.openings}
        />
      </InspectorGroup>

      <WallColorsGroup planner={planner} groups={groups} openCompare={openCompare} />
      <FloorGroup planner={planner} groups={groups} openCompare={openCompare} />
      {compare && (
        <CompareMaterialsDialog
          t={t}
          lang={lang}
          open={compare.open}
          onOpenChange={(open) => setCompare({ ...compare, open })}
          initialTab={compare.tab}
          before={compare.before}
          corners={corners}
          openings={openings}
          items={items}
          flooring={flooring}
          setFlooring={setFlooring}
          wallColors={wallColors}
          setWallColors={setWallColors}
          returnFocus={() => compareOpener.current?.focus()}
        />
      )}
    </div>
  );
}
