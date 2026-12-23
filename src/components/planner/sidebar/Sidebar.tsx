import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Plus, Layers, BookmarkPlus, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import type { StartCatalogDrag } from "@/hooks/use-catalog-drag";
import type { RoomPlanner } from "@/hooks/use-room-planner";
import type { CatalogSaveDraft, UseCustomCatalogReturn } from "@/types/planner";
import { HoverTooltip } from "@/components/ui/hover-tooltip";
import { SWATCHES } from "@/lib/swatches";
import { CatalogSection } from "./CatalogSection";
import { CustomItemDialog } from "./CustomItemDialog";
import { OpeningsDialog } from "./OpeningsDialog";
import { ElementsListSection } from "./ElementsListSection";
import { MyCatalogSection } from "./MyCatalogSection";

interface SidebarProps {
  planner: RoomPlanner;
  startCatalogDrag: StartCatalogDrag;
  /** Owned by the editor: the inspector saves into the same list, through the same dialog. */
  customCatalog: UseCustomCatalogReturn;
  openSaveDialog: (draft: CatalogSaveDraft) => void;
  collapsed: boolean;
  onToggleCollapsed: () => void;
}

export function Sidebar({
  planner,
  startCatalogDrag,
  customCatalog,
  openSaveDialog,
  collapsed,
  onToggleCollapsed,
}: SidebarProps) {
  const {
    t,
    lang,
    items,
    openings,
    selectedIds,
    setSelectedIds,
    nName,
    setNName,
    nW,
    setNW,
    nL,
    setNL,
    nColor,
    setNColor,
    nLayer,
    setNLayer,
    nShape,
    setNShape,
    oKind,
    setOKind,
    oLeaves,
    setOLeaves,
    oSlopeLength,
    setOSlopeLength,
    oWall,
    setOWall,
    oPos,
    setOPos,
    oWidth,
    setOWidth,
    roomW,
    roomL,
    addPreset,
    addCustomBox,
    addOpening,
    removeOpening,
    removeItem,
    corners,
    selectedOpeningId,
    setSelectedOpeningId,
    openWalls,
    slopeIssues,
    placementIssues,
  } = planner;
  // The walls with a slope a roof window can sit in.
  const slopedWallKeys = Object.entries(planner.wallSlopes)
    .filter(([, s]) => s.run > 0 && s.kneeHeight < planner.ceilingHeight)
    .map(([key]) => key);
  const [activeTab, setActiveTab] = useState<"add" | "catalog" | "layers">("add");
  const [customBoxOpen, setCustomBoxOpen] = useState(false);
  const [openingOpen, setOpeningOpen] = useState(false);

  if (collapsed) {
    const railTabs: { key: typeof activeTab; icon: typeof Plus; badge: number }[] = [
      { key: "add", icon: Plus, badge: 0 },
      { key: "catalog", icon: BookmarkPlus, badge: customCatalog.items.length },
      { key: "layers", icon: Layers, badge: items.length + openings.length },
    ];
    return (
      <aside className="flex flex-col items-center gap-2 py-1 tablet:h-full tablet:shrink-0">
        <HoverTooltip content={lang === "de" ? "Seitenleiste einblenden" : "Expand sidebar"}>
          <Button
            aria-label={lang === "de" ? "Seitenleiste einblenden" : "Expand sidebar"}
            variant="outline"
            size="sm"
            onClick={onToggleCollapsed}
            className="h-9 w-9 p-0"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </Button>
        </HoverTooltip>
        <div className="flex flex-col gap-1.5 mt-1">
          {railTabs.map(({ key, icon: Icon, badge }) => (
            <HoverTooltip
              key={key}
              content={
                key === "add"
                  ? lang === "de"
                    ? "Hinzufügen"
                    : "Add"
                  : key === "catalog"
                    ? lang === "de"
                      ? "Mein Katalog"
                      : "My Catalog"
                    : lang === "de"
                      ? "Objekte"
                      : "Items"
              }
            >
              <Button
                aria-pressed={activeTab === key}
                variant={activeTab === key ? "default" : "outline"}
                size="sm"
                className="relative h-9 w-9 p-0"
                onClick={() => {
                  setActiveTab(key);
                  onToggleCollapsed();
                }}
              >
                <Icon className="h-4 w-4" />
                {badge > 0 && (
                  <span className="absolute -top-1.5 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-bold text-primary-foreground">
                    {badge}
                  </span>
                )}
              </Button>
            </HoverTooltip>
          ))}
        </div>
      </aside>
    );
  }

  return (
    <aside
      id="tour-sidebar"
      className="flex flex-col gap-4 tablet:h-full tablet:min-h-0 tablet:shrink-0"
    >
      {/* Navigation tabs */}
      <div className="flex items-center gap-1.5 shrink-0">
        <div className="grid flex-1 min-w-0 grid-cols-3 gap-1 rounded-lg border bg-muted/50 p-1">
          <Button
            aria-pressed={activeTab === "add"}
            variant={activeTab === "add" ? "default" : "ghost"}
            size="sm"
            onClick={() => setActiveTab("add")}
            className="h-8 px-1.5"
          >
            <Plus className="h-4 w-4 shrink-0 lg:hidden" />
            <span className="truncate max-lg:sr-only">{lang === "de" ? "Hinzufügen" : "Add"}</span>
          </Button>
          <Button
            aria-pressed={activeTab === "catalog"}
            variant={activeTab === "catalog" ? "default" : "ghost"}
            size="sm"
            onClick={() => setActiveTab("catalog")}
            className="h-8 relative px-1.5"
          >
            <BookmarkPlus className="h-4 w-4 shrink-0 lg:hidden" />
            <span className="truncate max-lg:sr-only">
              {lang === "de" ? "Mein Katalog" : "My Catalog"}
            </span>
            {customCatalog.items.length > 0 && (
              <span className="absolute -top-1.5 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-bold text-primary-foreground">
                {customCatalog.items.length}
              </span>
            )}
          </Button>
          <Button
            aria-pressed={activeTab === "layers"}
            variant={activeTab === "layers" ? "default" : "ghost"}
            size="sm"
            onClick={() => setActiveTab("layers")}
            className="h-8 relative px-1.5"
          >
            <Layers className="h-4 w-4 shrink-0 lg:hidden" />
            <span className="truncate max-lg:sr-only">{lang === "de" ? "Objekte" : "Items"}</span>
            {(items.length > 0 || openings.length > 0) && (
              <span className="absolute -top-1.5 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-bold text-primary-foreground">
                {items.length + openings.length}
              </span>
            )}
          </Button>
        </div>
        <HoverTooltip content={lang === "de" ? "Seitenleiste einklappen" : "Collapse sidebar"}>
          <Button
            aria-label={lang === "de" ? "Seitenleiste einklappen" : "Collapse sidebar"}
            variant="outline"
            size="sm"
            onClick={onToggleCollapsed}
            className="h-9 w-9 p-0 shrink-0"
          >
            <PanelLeftClose className="h-4 w-4" />
          </Button>
        </HoverTooltip>
      </div>

      {/* Tab Contents Scroll Area */}
      <div className="flex-1 min-h-0 overflow-y-auto space-y-4 pr-1">
        {activeTab === "add" ? (
          <>
            {/* Add Door/Window -- pinned above the furniture catalog
                instead of buried in a small button below it. This is a
                fundamental room-editing action (most rooms need at least
                one door), so it gets top billing and its own full-width row. */}
            <div className="px-1">
              <OpeningsDialog
                t={t}
                lang={lang}
                open={openingOpen}
                onOpenChange={setOpeningOpen}
                oKind={oKind}
                setOKind={setOKind}
                oLeaves={oLeaves}
                setOLeaves={setOLeaves}
                oSlopeLength={oSlopeLength}
                setOSlopeLength={setOSlopeLength}
                slopedWallKeys={slopedWallKeys}
                oWall={oWall}
                setOWall={setOWall}
                oPos={oPos}
                setOPos={setOPos}
                oWidth={oWidth}
                setOWidth={setOWidth}
                addOpening={addOpening}
                cornersCount={corners.length}
                corners={corners}
                openWalls={openWalls}
              />
            </div>

            {/* Your own box, for what the catalogue doesn't have: beside the door and window, not
                below a catalogue nobody scrolls to the end of (the user, 2026-12-23). */}
            <div className="px-1">
              <CustomItemDialog
                t={t}
                lang={lang}
                open={customBoxOpen}
                onOpenChange={setCustomBoxOpen}
                nName={nName}
                setNName={setNName}
                nW={nW}
                setNW={setNW}
                nL={nL}
                setNL={setNL}
                nColor={nColor}
                setNColor={setNColor}
                nLayer={nLayer}
                setNLayer={setNLayer}
                nShape={nShape}
                setNShape={setNShape}
                addCustomBox={addCustomBox}
                swatches={SWATCHES}
              />
            </div>

            {/* Catalog Preset Cards */}
            <CatalogSection
              t={t}
              lang={lang}
              addPreset={addPreset}
              startCatalogDrag={startCatalogDrag}
            />
          </>
        ) : activeTab === "catalog" ? (
          <MyCatalogSection
            lang={lang}
            addPreset={addPreset}
            startCatalogDrag={startCatalogDrag}
            customCatalog={customCatalog}
            openSaveDialog={openSaveDialog}
          />
        ) : (
          /* Placed elements lists */
          <ElementsListSection
            t={t}
            lang={lang}
            items={items}
            openings={openings}
            selectedIds={selectedIds}
            setSelectedIds={setSelectedIds}
            selectedOpeningId={selectedOpeningId}
            setSelectedOpeningId={setSelectedOpeningId}
            removeItem={removeItem}
            removeOpening={removeOpening}
            slopeIssues={slopeIssues}
            placementIssues={placementIssues}
          />
        )}
      </div>
    </aside>
  );
}
