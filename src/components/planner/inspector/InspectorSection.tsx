import { ChevronDown, ChevronUp, Copy, GripVertical, Trash2 } from "lucide-react";
import { ItemInspector } from "@/components/planner/inspector/ItemInspector";
import { OpeningInspector } from "@/components/planner/inspector/OpeningInspector";
import { RoomInspector } from "@/components/planner/inspector/RoomInspector";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { HoverTooltip } from "@/components/ui/hover-tooltip";
import type { FloatingPanelState } from "@/hooks/use-floating-panel";
import type { RoomPlanner } from "@/hooks/use-room-planner";
import { wallLabel } from "@/lib/hallway-shapes";
import type { CatalogSaveDraft, Opening } from "@/types/planner";

function openingTitle({ kind }: Opening, de: boolean): string {
  if (kind === "door") return de ? "Tür-Details" : "Door Details";
  if (kind === "roof-window") return de ? "Dachfenster-Details" : "Roof Window Details";
  return de ? "Fenster-Details" : "Window Details";
}

/** What's selected, with everything that can be set on it; with nothing selected, the room. */
export function InspectorSection({
  planner,
  header,
  openSaveDialog,
}: {
  planner: RoomPlanner;
  /** Folding the panel, and moving it (use-floating-panel.ts). */
  header: FloatingPanelState["header"];
  openSaveDialog: (draft: CatalogSaveDraft) => void;
}) {
  const { t, lang, items, openings, selectedIds, selectedOpeningId } = planner;
  const de = lang === "de";
  const count = selectedIds.size;
  const opening = openings.find((o) => o.id === selectedOpeningId);
  const item = count === 1 ? items.find((i) => selectedIds.has(i.id)) : undefined;

  const title = opening
    ? openingTitle(opening, de)
    : item
      ? de
        ? "Objekt-Details"
        : "Item Details"
      : count > 1
        ? de
          ? "Mehrfachauswahl"
          : "Multiple Selection"
        : de
          ? "Raum-Details"
          : "Room Details";
  const badge = opening
    ? wallLabel(opening.wall, t, lang)
    : count > 0
      ? t.selectedCount(count)
      : null;
  const { isCollapsed, onToggleCollapse, onHeaderPointerDown, onHeaderKeyDown } = header;
  const foldLabel = isCollapsed ? (de ? "Erweitern" : "Expand") : de ? "Einklappen" : "Collapse";
  const Fold = isCollapsed ? ChevronDown : ChevronUp;

  return (
    <Card
      id="tour-inspector"
      className="shadow-md bg-card/95 backdrop-blur-md overflow-hidden flex min-h-0 flex-col"
      style={{ transform: "translate3d(0,0,0)", backfaceVisibility: "hidden" }}
    >
      <div
        className="px-4 py-2.5 text-[13px] font-semibold border-b flex items-center justify-between select-none cursor-move"
        onPointerDown={onHeaderPointerDown}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            data-drag-handle
            aria-label={de ? "Bedienfeld verschieben (Pfeiltasten)" : "Move panel (arrow keys)"}
            onKeyDown={onHeaderKeyDown}
            className="-m-1 shrink-0 cursor-move rounded p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <GripVertical className="h-3.5 w-3.5 text-muted-foreground" />
          </button>
          <span className="truncate">{title}</span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {badge && (
            <span
              className={`bg-accent text-accent-foreground rounded-full px-1.5 py-0.5 text-[11px] font-bold ${opening ? "capitalize" : ""}`}
            >
              {badge}
            </span>
          )}
          <HoverTooltip content={foldLabel}>
            <button
              aria-label={foldLabel}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleCollapse();
              }}
              className="p-0.5 rounded hover:bg-primary/10 transition-colors"
            >
              <Fold className="h-3.5 w-3.5" />
            </button>
          </HoverTooltip>
        </div>
      </div>
      {!isCollapsed && (
        <CardContent className="p-3 flex-1 min-h-0 overflow-y-auto">
          {opening ? (
            <OpeningInspector planner={planner} opening={opening} />
          ) : item ? (
            <ItemInspector planner={planner} item={item} openSaveDialog={openSaveDialog} />
          ) : count > 1 ? (
            <SelectionInspector planner={planner} count={count} />
          ) : (
            <RoomInspector planner={planner} />
          )}
        </CardContent>
      )}
    </Card>
  );
}

/** Several pieces at once. */
function SelectionInspector({ planner, count }: { planner: RoomPlanner; count: number }) {
  const { t, lang, duplicateSelected, removeSelected } = planner;
  const de = lang === "de";
  return (
    <div className="space-y-3 text-center py-2">
      <p className="text-xs text-muted-foreground">
        {de ? `${count} Möbelstücke ausgewählt.` : `${count} items currently selected.`}
      </p>
      <div className="flex justify-center gap-2">
        <Button
          variant="outline"
          size="sm"
          type="button"
          onClick={duplicateSelected}
          className="h-8 text-xs font-semibold"
        >
          <Copy className="mr-1 h-3.5 w-3.5" /> {t.duplicate}
        </Button>
        <Button
          variant="destructive"
          size="sm"
          type="button"
          onClick={removeSelected}
          className="h-8 text-xs font-semibold"
        >
          <Trash2 className="mr-1 h-3.5 w-3.5" />
          {de ? "Löschen" : "Delete"}
        </Button>
      </div>
    </div>
  );
}
