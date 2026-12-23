import type { MouseEvent } from "react";
import { Columns2, LayoutGrid, PaintBucket, Palette } from "lucide-react";
import type { CompareTab } from "@/components/planner/CompareMaterialsDialog";
import { RoomPlanSvg } from "@/components/planner/RoomPlanSvg";
import { InspectorGroup } from "@/components/planner/sidebar/InspectorGroup";
import { Button } from "@/components/ui/button";
import { HoverTooltip } from "@/components/ui/hover-tooltip";
import type { useInspectorGroups } from "@/hooks/use-inspector-groups";
import type { RoomPlanner } from "@/hooks/use-room-planner";
import { FLOOR_MATERIALS } from "@/lib/floor-materials";
import { FloorSwatchPreview } from "@/lib/floor-pattern-svg";
import { NAMED_WALLS, wallColorKey, wallLabel } from "@/lib/hallway-shapes";

interface SurfaceGroupProps {
  planner: RoomPlanner;
  groups: ReturnType<typeof useInspectorGroups>;
  openCompare: (tab: CompareTab, opener: HTMLElement) => void;
}

/** Each wall's colour, and one for all of them. */
export function WallColorsGroup({ planner, groups, openCompare }: SurfaceGroupProps) {
  const { t, lang, corners, wallColors, setWallColors } = planner;
  const de = lang === "de";
  const wallKeys = corners.map((_, i) => wallColorKey(i, corners.length));
  return (
    <InspectorGroup
      title={de ? "Wandfarben" : "Wall Colors"}
      icon={<Palette className="h-3 w-3" />}
      open={groups.isOpen("walls")}
      onToggle={() => groups.toggle("walls")}
      summary={
        <span className="flex items-center gap-0.5">
          {wallKeys.slice(0, 6).map((k) => (
            <span
              key={k}
              className="h-2.5 w-2.5 rounded-full border border-border/50"
              style={{ backgroundColor: wallColors[k] || "#f1f5f9" }}
            />
          ))}
        </span>
      }
    >
      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-2">
          {Array.from({ length: corners.length }, (_, i) => i).map((i) => {
            const key = wallColorKey(i, corners.length);
            const currentColor = wallColors?.[key] || "#f1f5f9";
            const label = wallLabel(corners.length === 4 ? NAMED_WALLS[i] : i, t, lang);
            return (
              <div
                key={key}
                className="flex items-center gap-2 p-1.5 rounded-md border border-border/40 bg-background/40 hover:border-border/80 transition-all duration-200"
              >
                <HoverTooltip content={`${label} color`}>
                  <div
                    className="relative h-5 w-5 shrink-0 rounded-full border border-border/60 hover:scale-110 active:scale-95 transition-all duration-200 overflow-hidden shadow-sm flex items-center justify-center cursor-pointer"
                    style={{ backgroundColor: currentColor }}
                  >
                    <Palette className="h-2.5 w-2.5 text-muted-foreground pointer-events-none" />
                    <input
                      type="color"
                      value={currentColor}
                      onChange={(e) => {
                        const newCol = e.target.value;
                        setWallColors((prev) => ({
                          ...prev,
                          [key]: newCol,
                        }));
                      }}
                      className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                    />
                  </div>
                </HoverTooltip>
                <div className="flex flex-col min-w-0 flex-1">
                  <span className="text-xs font-medium text-foreground capitalize truncate leading-tight">
                    {label}
                  </span>
                  <span className="text-[11px] text-muted-foreground tabular-nums truncate leading-none">
                    {currentColor}
                  </span>
                </div>
                <HoverTooltip
                  content={
                    de ? "Diese Farbe auf alle Wände anwenden" : "Apply this color to all walls"
                  }
                >
                  <button
                    aria-label={
                      de ? "Diese Farbe auf alle Wände anwenden" : "Apply this color to all walls"
                    }
                    type="button"
                    onClick={() => {
                      setWallColors((prev) => {
                        const next = { ...prev };
                        for (const k of wallKeys) next[k] = currentColor;
                        return next;
                      });
                    }}
                    className="shrink-0 h-5 w-5 flex items-center justify-center rounded text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors disabled:opacity-40 disabled:pointer-events-none"
                  >
                    <PaintBucket className="h-3 w-3" />
                  </button>
                </HoverTooltip>
              </div>
            );
          })}
        </div>
        <CompareButton
          label={t.compareSideBySide}
          onClick={(e) => openCompare("walls", e.currentTarget)}
        />
      </div>
    </InspectorGroup>
  );
}

/** The floor's material, each shown as it would look in this room, and its colour. */
export function FloorGroup({ planner, groups, openCompare }: SurfaceGroupProps) {
  const { t, lang, corners, openings, items, wallColors, flooring, setFlooring } = planner;
  const de = lang === "de";
  const material = FLOOR_MATERIALS.find((m) => m.key === flooring.key);
  const floorName = (de ? material?.nameDe : material?.nameEn) ?? "";
  return (
    <InspectorGroup
      title={de ? "Bodenbelag" : "Flooring"}
      icon={<LayoutGrid className="h-3 w-3" />}
      open={groups.isOpen("floor")}
      onToggle={() => groups.toggle("floor")}
      summary={
        <span className="flex items-center gap-1">
          <span className="h-4 w-4 overflow-hidden rounded-sm border border-border/50">
            <FloorSwatchPreview materialKey={flooring.key} color={flooring.color} size={16} />
          </span>
          <span className="max-w-[70px] truncate text-xs text-muted-foreground">{floorName}</span>
        </span>
      }
    >
      <div className="space-y-2">
        <div className="grid grid-cols-5 gap-1.5">
          {FLOOR_MATERIALS.map((mat) => {
            const isSelected = flooring.key === mat.key;
            const previewColor = isSelected ? flooring.color : mat.defaultColor;
            const name = de ? mat.nameDe : mat.nameEn;
            return (
              <HoverTooltip
                key={mat.key}
                className="p-1.5"
                content={
                  // This room in that material, before committing to it.
                  <span className="block w-44 space-y-1">
                    <span aria-hidden="true" className="block">
                      <RoomPlanSvg
                        corners={corners}
                        openings={openings}
                        items={items}
                        flooring={{ key: mat.key, color: previewColor }}
                        wallColors={wallColors}
                        title={name}
                        className="h-32 w-full text-slate-700"
                      />
                    </span>
                    <span className="block text-center">{name}</span>
                  </span>
                }
              >
                <button
                  aria-label={name}
                  aria-pressed={isSelected}
                  type="button"
                  onClick={() => setFlooring({ key: mat.key, color: mat.defaultColor })}
                  className={`aspect-square w-full block rounded-md overflow-hidden border transition-all duration-150 active:scale-95 ${
                    isSelected
                      ? "border-primary ring-1 ring-primary"
                      : "border-border/40 hover:border-border/80"
                  }`}
                >
                  <FloorSwatchPreview materialKey={mat.key} color={previewColor} size={32} />
                </button>
              </HoverTooltip>
            );
          })}
        </div>
        <div className="flex items-center gap-2 p-1.5 rounded-md border border-border/40 bg-background/40 hover:border-border/80 transition-all duration-200">
          <HoverTooltip content={de ? "Bodenfarbe" : "Floor color"}>
            <div
              className="relative h-5 w-5 shrink-0 rounded-full border border-border/60 hover:scale-110 active:scale-95 transition-all duration-200 overflow-hidden shadow-sm flex items-center justify-center cursor-pointer"
              style={{ backgroundColor: flooring.color }}
            >
              <Palette className="h-2.5 w-2.5 text-muted-foreground pointer-events-none" />
              <input
                type="color"
                value={flooring.color}
                onChange={(e) => setFlooring((prev) => ({ ...prev, color: e.target.value }))}
                className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
              />
            </div>
          </HoverTooltip>
          <div className="flex flex-col min-w-0">
            <span className="text-xs font-medium text-foreground capitalize truncate leading-tight">
              {floorName}
            </span>
            <span className="text-[11px] text-muted-foreground tabular-nums truncate leading-none">
              {flooring.color}
            </span>
          </div>
        </div>
        <CompareButton
          label={t.compareSideBySide}
          onClick={(e) => openCompare("floor", e.currentTarget)}
        />
      </div>
    </InspectorGroup>
  );
}

function CompareButton({
  label,
  onClick,
}: {
  label: string;
  onClick: (e: MouseEvent<HTMLButtonElement>) => void;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={onClick}
      className="h-7 w-full gap-1.5 text-[11px]"
    >
      <Columns2 className="h-3 w-3" />
      {label}
    </Button>
  );
}
