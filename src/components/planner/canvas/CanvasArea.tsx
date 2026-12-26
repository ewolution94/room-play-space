import { Suspense, lazy, useEffect, useMemo } from "react";
import { ArrowLeft } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { CanvasItems } from "@/components/planner/canvas/CanvasItems";
import { CanvasLoadingOverlay } from "@/components/planner/canvas/CanvasLoadingOverlay";
import { CanvasMarquee } from "@/components/planner/canvas/CanvasMarquee";
import { CanvasOpenings } from "@/components/planner/canvas/CanvasOpenings";
import { CanvasRuler } from "@/components/planner/canvas/CanvasRuler";
import { CanvasSnapGuides } from "@/components/planner/canvas/CanvasSnapGuides";
import { RoomDimensionBadge } from "@/components/planner/canvas/RoomDimensionBadge";
import { RoomFloor } from "@/components/planner/canvas/RoomFloor";
import { RoomViewOptions } from "@/components/planner/canvas/RoomViewOptions";
import { ScaleBar } from "@/components/planner/canvas/ScaleBar";
import { RulerButton, RulerNote } from "@/components/planner/canvas/RulerButton";
import { InspectorSection } from "@/components/planner/inspector/InspectorSection";
import { StageBar } from "@/components/planner/stage/StageBar";
import { FloatingPanel } from "@/components/planner/stage/FloatingPanel";
import { ThreeDViewFallback } from "@/components/planner/ThreeDViewFallback";
import { useFloatingPanel } from "@/hooks/use-floating-panel";
import type { RoomPlanner } from "@/hooks/use-room-planner";
import { useSettings } from "@/hooks/use-settings";
import { itemIssueText } from "@/lib/clearance";
import type { RoomInstance3D } from "@/scene/types";
import type { CatalogSaveDraft } from "@/types/planner";

// three.js is only fetched once someone looks at 3D.
const ThreeDView = lazy(() => import("../ThreeDView").then((m) => ({ default: m.ThreeDView })));

interface CanvasAreaProps {
  planner: RoomPlanner;
  isDark: boolean;
  /** Where the pill at the bottom left leads: the room's home, or the dashboard. */
  backUrl?: string;
  /** What it says when that isn't the home's overview. */
  backLabel?: string;
  /** For the inspector's "Save to My Catalog". */
  openSaveDialog: (draft: CatalogSaveDraft) => void;
}

/** The room on its stage, in 2D with everything floating over it, or in 3D. */
export function CanvasArea({
  planner,
  isDark,
  backUrl,
  backLabel,
  openSaveDialog,
}: CanvasAreaProps) {
  const { t, lang, stageRef, scale, cm, threeDActive, rulerMode, openings, placementIssues } =
    planner;
  const { selectedIds, selectedOpeningId } = planner;
  const { settings } = useSettings();
  const inspector = useFloatingPanel(stageRef, planner.stageSize.w);
  const { setCollapsed } = inspector;
  useEffect(() => {
    if (selectedIds.size > 0 || selectedOpeningId) setCollapsed(false);
  }, [selectedIds, selectedOpeningId, setCollapsed]);

  const itemWarnings = useMemo(
    () =>
      itemIssueText(placementIssues, openings, {
        overlaps: t.overlapsItem,
        door: t.blocksDoor,
        window: t.blocksWindow,
      }),
    [placementIssues, openings, t],
  );

  const panCursor = planner.isPanning ? "grabbing" : "grab";
  const selecting = planner.multiSelectMode || planner.ctrlHeld;
  const cursor = threeDActive
    ? undefined
    : rulerMode
      ? "crosshair"
      : selecting
        ? undefined
        : panCursor;
  const flat = !threeDActive && scale > 0;
  const back = backLabel ?? (lang === "de" ? "Zurück zum Zuhause" : "Back to the home");

  return (
    <main className="min-w-0 flex-1 min-h-0 tablet:h-full flex flex-col gap-2">
      <div
        ref={stageRef}
        id="tour-canvas"
        data-px-per-cm={scale}
        className="relative min-h-0 flex-1 w-full rounded-lg border bg-stage overflow-hidden"
        onPointerDown={threeDActive ? undefined : planner.onStagePointerDown}
        onPointerMove={threeDActive ? undefined : planner.onStagePointerMove}
        onPointerUp={threeDActive ? undefined : planner.onStagePointerUp}
        style={{ touchAction: threeDActive ? "auto" : "none", cursor }}
      >
        <RoomDimensionBadge
          roomW={planner.roomW}
          roomL={planner.roomL}
          selectedLabel={selectedIds.size > 0 ? t.selectedCount(selectedIds.size) : undefined}
        />
        <CanvasLoadingOverlay ready={planner.stageReady} />

        {threeDActive && <Room3D planner={planner} isDark={isDark} />}
        {flat && (
          <>
            <div
              className="absolute box-content"
              style={{
                left: planner.offsetX,
                top: planner.offsetY,
                width: planner.roomPxW,
                height: planner.roomPxL,
              }}
            >
              <RoomFloor planner={planner} />
              <CanvasOpenings
                openings={openings}
                setOpenings={planner.setOpenings}
                corners={planner.corners}
                wallSlopes={planner.wallSlopes}
                ceilingHeight={planner.ceilingHeight}
                scale={scale}
                cm={cm}
                pushHistoryOnChange={planner.pushHistoryOnChange}
                lang={lang}
                selectedOpeningId={selectedOpeningId}
                setSelectedOpeningId={planner.setSelectedOpeningId}
                openWalls={planner.openWalls}
                blockedOpenings={placementIssues.blockedOpenings}
              />
              <CanvasItems
                items={planner.incoming ? [...planner.items, planner.incoming] : planner.items}
                sizes={settings.view.sizes}
                selectedIds={selectedIds}
                cm={cm}
                onItemPointerDown={planner.onItemPointerDown}
                onRotateHandleDown={planner.onRotateHandleDown}
                dragToRotateLabel={t.dragToRotate}
                dimsAxesLabel={t.dimsAxes}
                slopeIssues={planner.slopeIssues}
                warnings={itemWarnings}
              />
              <CanvasMarquee marqueeRect={planner.marqueeRect} cm={cm} />
              {settings.view.guides && <CanvasSnapGuides guides={planner.snapGuides} cm={cm} />}
              <CanvasRuler
                rulerMode={rulerMode}
                rulerStart={planner.rulerStart}
                rulerEnd={planner.rulerEnd}
                rulerHover={planner.rulerHover}
                cm={cm}
                roomPxW={planner.roomPxW}
                roomPxL={planner.roomPxL}
              />
            </div>
            <RoomViewOptions planner={planner} makeRoom={inspector.makeRoom} />
          </>
        )}

        {backUrl && (
          <Link
            to={backUrl}
            aria-label={back}
            title={back}
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute bottom-3 left-3 z-20 flex h-10 items-center gap-1.5 rounded-full border border-border/40 bg-background/80 px-3 text-xs font-medium text-muted-foreground shadow-lg backdrop-blur-md transition-colors select-none hover:bg-accent hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {/* A narrow stage has no room for the words beside the bar. */}
            <span className="max-lg:hidden">{back}</span>
          </Link>
        )}
        <StageBar
          lang={lang}
          view="room"
          threeD={threeDActive}
          setThreeD={planner.setThreeDActive}
          tools={<RulerButton planner={planner} />}
          note={rulerMode && !threeDActive && <RulerNote planner={planner} />}
        />
        {flat && <ScaleBar scale={scale} />}
        {!threeDActive && (
          <FloatingPanel panel={inspector} coversPlan>
            <InspectorSection
              planner={planner}
              header={inspector.header}
              openSaveDialog={openSaveDialog}
            />
          </FloatingPanel>
        )}
      </div>
    </main>
  );
}

/** The room as the 3D view takes rooms: a list of one, new only when something in it is. */
function Room3D({ planner, isDark }: { planner: RoomPlanner; isDark: boolean }) {
  const { roomW: width, roomL: length, corners, items, openings, openWalls } = planner;
  const { wallColors, flooring, ceilingHeight, wallSlopes } = planner;
  const rooms = useMemo<RoomInstance3D[]>(
    () => [
      {
        id: "single-room",
        x: 0,
        y: 0,
        width,
        length,
        corners,
        items,
        openings,
        wallColors,
        openWalls,
        flooring,
        ceilingHeight,
        wallSlopes,
      },
    ],
    [
      width,
      length,
      corners,
      items,
      openings,
      wallColors,
      openWalls,
      flooring,
      ceilingHeight,
      wallSlopes,
    ],
  );
  return (
    <Suspense fallback={<ThreeDViewFallback />}>
      <ThreeDView
        lang={planner.lang}
        rooms={rooms}
        selectedIds={planner.selectedIds}
        isDark={isDark}
      />
    </Suspense>
  );
}
