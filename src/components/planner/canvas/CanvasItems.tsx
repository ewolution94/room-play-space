import { itemFill, itemLine } from "@/lib/item-paint";
import { itemLabel } from "@/lib/item-label";
import { ItemSymbol } from "@/components/planner/ItemSymbol";
import React from "react";
import { RotateCw, Wand2 } from "lucide-react";
import { PRESET_BY_KEY, getDefaultHeight } from "@/lib/planner-presets";
import type { Item } from "@/types/planner";
import { HoverTooltip } from "@/components/ui/hover-tooltip";

interface CanvasItemsProps {
  /** Whether an item's size goes under its name, where it fits. */
  sizes: boolean;
  items: Item[];
  selectedIds: Set<string>;
  cm: (val: number) => number;
  onItemPointerDown: (e: React.PointerEvent, item: Item) => void;
  onRotateHandleDown: (e: React.PointerEvent, item: Item) => void;
  dragToRotateLabel: string;
  /** Tooltip clarifying the compact "L×W×H" figure on each box. */
  /** The same clarification printed inline after the numbers ("L×W×H" /
   * "L×B×H") -- three bare figures are ambiguous, and a tooltip only helps
   * someone who already thought to hover. */
  dimsAxesLabel: string;
  /** Items that are too tall for the sloped ceiling where they currently
   * sit, keyed by item id (see SlopeFitIssue in CanvasArea.tsx). Deliberately
   * a persistent marker rather than a drop-time toast: a layout you come back
   * to tomorrow should still tell you what's wrong with it. */
  slopeIssues?: Map<string, { available: number; required: number; shortfall: number }>;
  /** Overlaps and items in a door's swing or in front of a window, one line per item
   * (itemIssueText in lib/clearance.ts): a red dashed outline and the line as the tooltip. */
  warnings?: Map<string, string>;
}

// Base stacking order by layer -- "under" items (rugs, mats) always render
// beneath "main" furniture, which renders beneath "on-top" items (lamps,
// laptops, ...), which renders beneath "wall" items (sconces, art, mirrors
// -- mounted highest of all, so they should never visually disappear
// behind floor furniture in this 2D top-down view). Selected items are
// boosted above everything regardless of layer so they're never hidden
// mid-drag. Opacity gives the same tiers a visual read even when items
// overlap: under items read as translucent/beneath, on-top and wall items
// are nearly solid but slightly lifted.
// Two apart, so a selected item can rise above its own layer (+1) without covering the one on top
// of it: a selected desk used to hide the lamp and laptop standing on it. The selection's outline
// and rotate handle are drawn separately, over everything (SELECTION_Z). Openings are at 10-12.
const LAYER_BASE_Z: Record<string, number> = { under: 2, main: 4, "on-top": 6, wall: 8 };
const SELECTION_Z = 20;

export function CanvasItems({
  items,
  sizes,
  selectedIds,
  cm,
  onItemPointerDown,
  onRotateHandleDown,
  dragToRotateLabel,
  dimsAxesLabel,
  slopeIssues,
  warnings,
}: CanvasItemsProps) {
  // Whole cm -- a dragged item's raw float would otherwise render 15 digits
  // in a box a few pixels wide.
  const round = (v: number) => Math.round(v);
  return (
    <>
      {items.map((it) => {
        const isSelected = selectedIds.has(it.id);
        const layer = it.layer ?? "main";
        const shape = it.shape ?? "rect";
        const baseZ = LAYER_BASE_Z[layer] ?? LAYER_BASE_Z.main;
        // A real Kenney 3D model (see Preset.kitModel) whose color has been
        // changed away from the preset's own default is "tinted" -- the 3D
        // view recolors the model's original materials to match (see
        // tintKitMaterial in src/scene/kit-cache.ts), which is easy to forget was
        // done since the 2D box here always just shows it.color regardless.
        // A quiet corner marker (see below) is the only 2D-side hint that
        // what's rendered in 3D isn't the model's stock appearance.
        const preset = it.icon ? PRESET_BY_KEY[it.icon] : undefined;
        const isKitTinted =
          !!preset?.kitModel && it.color.toLowerCase() !== preset.color.toLowerCase();
        const slopeIssue = slopeIssues?.get(it.id);
        const warning = warnings?.get(it.id);
        const label = itemLabel(it, cm(1), items, sizes);
        return (
          <div
            key={it.id}
            onPointerDown={(e) => onItemPointerDown(e, it)}
            className="absolute flex cursor-all-scroll items-center justify-center text-center text-xs font-medium"
            style={{
              left: cm(it.x),
              top: cm(it.y),
              width: cm(it.width),
              height: cm(it.length),
              color: "var(--item-ink)",
              touchAction: "none",
              userSelect: "none",
              transform: `rotate(${it.rotation}deg)`,
              transformOrigin: "center center",
              // The selection outline is drawn over this one, further down. The slope warning
              // still reads through via the badge there.
              outline: warning
                ? "2px dashed var(--ewo-bad)"
                : slopeIssue
                  ? "2px dashed var(--ewo-warn)"
                  : undefined,
              outlineOffset: warning || slopeIssue ? 2 : undefined,
              zIndex: isSelected ? baseZ + 1 : baseZ,
            }}
            title={
              [
                `${it.name}: ${round(it.length)} × ${round(it.width)} × ${round(it.height ?? getDefaultHeight(it.icon, it.kind))} cm ${dimsAxesLabel}`,
                warning,
                slopeIssue &&
                  `Needs ${Math.round(slopeIssue.required)} cm, only ${Math.round(slopeIssue.available)} cm available here`,
              ]
                .filter(Boolean)
                .join(" · ") || undefined
            }
          >
            {/* Visible swatch -- separate from the outer hit box so the
                collision/drag/rotation footprint always stays the full
                width x length rectangle even when the item is drawn as a
                circle (e.g. a round table or rug). */}
            <div
              className="absolute inset-0 border"
              style={{
                background: itemFill(it.color),
                borderColor: itemLine(it.color),
                borderRadius: shape === "circle" ? "50%" : "3px",
              }}
            />
            {isKitTinted && (
              <span
                className="pointer-events-none absolute -right-1.5 -top-1.5 flex h-4.5 w-4.5 items-center justify-center rounded-full border border-background bg-primary text-primary-foreground shadow-sm"
                aria-hidden="true"
              >
                <Wand2 className="h-2.5 w-2.5" strokeWidth={3} />
              </span>
            )}
            <svg
              className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
              viewBox={`0 0 ${it.width} ${it.length}`}
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <ItemSymbol item={it} />
            </svg>
            {label && (
              <div
                className="pointer-events-none absolute left-1/2 top-1/2 flex flex-col items-center text-center text-xs font-medium leading-[15px]"
                style={{
                  width: label.width,
                  height: label.height,
                  justifyContent: label.low ? "flex-end" : "center",
                  paddingBottom: label.low ? (layer === "under" ? 10 : 2) : 0,
                  transform: `translate(-50%, -50%) rotate(${-it.rotation}deg)`,
                }}
              >
                <span className="item-name">{it.name}</span>
                {label.size && (
                  <span className="item-name text-[11px] font-normal leading-[14px] tabular-nums">
                    {round(it.width)} × {round(it.length)}
                  </span>
                )}
              </div>
            )}
          </div>
        );
      })}

      {/* The selection: outline, headroom badge and rotate handle, above every item, so what's
          selected stays clear even under something else. Only the handle takes the pointer. */}
      {items.map((it) => {
        if (!selectedIds.has(it.id)) return null;
        const slopeIssue = slopeIssues?.get(it.id);
        return (
          <div
            key={`selection-${it.id}`}
            className="pointer-events-none absolute"
            style={{
              left: cm(it.x),
              top: cm(it.y),
              width: cm(it.width),
              height: cm(it.length),
              transform: `rotate(${it.rotation}deg)`,
              transformOrigin: "center center",
              outline: "2px solid var(--primary)",
              outlineOffset: 2,
              zIndex: SELECTION_Z,
            }}
          >
            {/* Available headroom, shown on the item that's currently
                selected -- which includes the one being dragged, since a
                drag selects it and `items` updates live, so this reads as a
                continuous "max NNN cm here" while you move something under
                a slope. Counter-rotated so the text stays upright on a
                rotated item. */}
            {slopeIssue && (
              <span
                className="pointer-events-none absolute -top-6 left-1/2 whitespace-nowrap rounded-full bg-amber-500 px-2 py-0.5 text-xs font-semibold text-amber-950 shadow-sm"
                style={{ transform: `translateX(-50%) rotate(${-it.rotation}deg)` }}
              >
                {Math.round(slopeIssue.available)} cm · −{Math.round(slopeIssue.shortfall)} cm
              </span>
            )}
            {selectedIds.size === 1 && (
              <>
                <div
                  className="pointer-events-none absolute left-1/2 h-6 w-px -translate-x-1/2 bg-foreground/60"
                  style={{ top: -24 }}
                />
                <HoverTooltip content={dragToRotateLabel}>
                  {/* Finger-sized on a touch screen (36px), centred on the same point. */}
                  <div
                    role="button"
                    aria-label={dragToRotateLabel}
                    onPointerDown={(e) => onRotateHandleDown(e, it)}
                    className="pointer-events-auto absolute left-1/2 flex h-5 w-5 -translate-x-1/2 cursor-grab items-center justify-center rounded-full border border-foreground bg-background text-foreground shadow active:cursor-grabbing pointer-coarse:-mt-2 pointer-coarse:h-9 pointer-coarse:w-9"
                    style={{
                      top: -34,
                      touchAction: "none",
                    }}
                  >
                    <RotateCw className="h-3 w-3" strokeWidth={2.5} />
                  </div>
                </HoverTooltip>
              </>
            )}
          </div>
        );
      })}
    </>
  );
}
