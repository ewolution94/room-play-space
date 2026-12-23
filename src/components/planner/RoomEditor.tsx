import { PlanViewer } from "@/components/viewer/PlanViewer";
import type { RoomLayout } from "@/types/planner";
import { EditorTour } from "@/components/planner/EditorTour";
import { useEditorTour } from "@/hooks/use-editor-tour";
import { CatalogDragChip } from "@/components/planner/CatalogDragChip";
import { useCatalogDrag } from "@/hooks/use-catalog-drag";
import { homeDisplayName, loadHomes } from "@/lib/homes";
import { useCallback, useEffect, useMemo, useState } from "react";
import { flushSync } from "react-dom";
import { Link, useNavigate } from "@tanstack/react-router";
import { useRoomPlanner } from "@/hooks/use-room-planner";
import { useTheme } from "@/hooks/use-theme";
import { useMobileViewOnly } from "@/hooks/use-mobile-view-only";
import { useSidebarCollapsed } from "@/hooks/use-sidebar-collapsed";
import { useCustomCatalog } from "@/hooks/use-custom-catalog";
import { useSettings } from "@/hooks/use-settings";
import type { CatalogSaveDraft, RoomSource } from "@/types/planner";
import { SWATCHES } from "@/lib/swatches";
import { extractBundledCustomCatalog, mergeCustomCatalog } from "@/lib/custom-catalog";
import { findSingleRoom } from "@/lib/single-rooms";
import { editorColumns } from "@/components/planner/editor-columns";
import { Header } from "@/components/planner/Header";
import { Sidebar } from "@/components/planner/sidebar";
import { SaveToCatalogDialog } from "@/components/planner/sidebar/SaveToCatalogDialog";
import { SettingsSheet } from "@/components/settings/SettingsSheet";
import { CanvasArea } from "@/components/planner/canvas";
import { RoomBlueprint } from "@/components/planner/RoomBlueprint";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

/**
 * A discriminated union rather than an optional `homeId`, so a floor room
 * cannot be opened without saying which Home it belongs to -- that fact is
 * the route's to supply, and inferring it by searching every home is the
 * pattern this split exists to remove (see RoomSource in types/planner.ts).
 */
type RoomEditorProps =
  | { source: Extract<RoomSource, "single">; roomId: string; homeId?: undefined }
  | { source: Extract<RoomSource, "floor">; roomId: string; homeId: string };

/**
 * The room editor itself -- header, sidebar, canvas, and the dialogs that
 * hang off them -- shared verbatim by both routes that can open a room:
 * /home/$homeId/room/$roomId (a room on one floor of a Home) and
 * /room/$roomId (a standalone single room). The two systems are
 * deliberately separate in storage and routing (see lib/single-rooms.ts),
 * but the editing experience is identical, so `source` is the only thing
 * that differs -- everything that varies with it is derived below rather
 * than passed in, so a route can't accidentally pair one system's storage
 * with the other's navigation.
 */
export function RoomEditor({ roomId, source, homeId }: RoomEditorProps) {
  const isSingle = source === "single";
  const navigate = useNavigate();
  const { isDark } = useTheme();
  const { isMobileViewOnly } = useMobileViewOnly();
  const planner = useRoomPlanner(roomId, source, homeId);
  const { t, resetMode, setResetMode, confirmReset } = planner;
  const { collapsed: sidebarCollapsed, toggle: toggleSidebarCollapsed } = useSidebarCollapsed();

  // The printed blueprint (RoomBlueprint.tsx) exists only while printing, so the editor doesn't
  // redraw a hidden plan on every drag. beforeprint covers Ctrl/Cmd+P as well as the File menu;
  // flushSync puts it on the page before the browser lays out the print.
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    const before = () => flushSync(() => setPrinting(true));
    const after = () => setPrinting(false);
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, []);
  const { recordLastActive } = useSettings();
  // A standalone room reached by a stale/bogus id has nothing behind it --
  // without this the editor would happily open on useRoomPlanner's
  // fully-furnished default office (its no-saved-room fallback) and then
  // silently discard every edit, since updateSingleRoom no-ops on an id
  // that isn't in the store. Bounce to the dashboard instead, and don't
  // record the dead id as "where you left off" on the way out. Only the
  // single-room store is checked: a floor room's id is resolved against
  // its home by useRoomPlanner itself, and the home route's behavior here
  // is deliberately left exactly as it was.
  useEffect(() => {
    if (isSingle && !findSingleRoom(roomId)) {
      navigate({ to: "/dashboard", replace: true });
      return;
    }
    recordLastActive(
      isSingle ? { type: "single-room", roomId } : { type: "room", roomId, homeId: homeId! },
    );
  }, [isSingle, roomId, homeId, recordLastActive, navigate]);
  const tour = useEditorTour();
  // The room as it is now, for the phone's viewer.
  const {
    roomW,
    roomL,
    corners,
    items,
    openings,
    wallColors,
    flooring,
    ceilingHeight,
    wallSlopes,
  } = planner;
  const viewed = useMemo<RoomLayout[]>(
    () => [
      {
        id: roomId ?? "room",
        name: planner.roomName ?? planner.t.roomLabel,
        x: 0,
        y: 0,
        rotation: 0,
        color: "",
        width: roomW,
        length: roomL,
        corners,
        items,
        openings,
        wallColors,
        flooring,
        ceilingHeight,
        wallSlopes,
      },
    ],
    [
      roomId,
      planner.roomName,
      planner.t,
      roomW,
      roomL,
      corners,
      items,
      openings,
      wallColors,
      flooring,
      ceilingHeight,
      wallSlopes,
    ],
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const closeSettings = useCallback(() => setSettingsOpen(false), []);

  // Where the canvas's bottom-left back pill goes. A floor room returns to
  // its own home's floor plan -- the id is why the route has to pass it,
  // rather than the pill guessing which home to land in. A standalone room
  // has no overview at all, so it returns to the dashboard, under a label
  // that says so rather than the "Back to Overview" wording that made
  // single rooms feel like part of the multi-room system.
  const backUrl = isSingle ? "/dashboard" : `/home/${homeId}`;
  const backLabel = isSingle
    ? planner.lang === "de"
      ? "Zurück zum Dashboard"
      : "Back to Dashboard"
    : undefined;

  const [homes] = useState(() => (isSingle ? [] : (loadHomes() ?? [])));
  const homeIndex = homes.findIndex((h) => h.id === homeId);
  const homeName = homeIndex > -1 ? homeDisplayName(homes[homeIndex], homeIndex, planner.lang) : "";

  const catalogDrag = useCatalogDrag({
    stageRef: planner.stageRef,
    preview: planner.previewPreset,
    finish: planner.finishPreset,
  });

  // My Catalog is owned here because the sidebar's list and the inspector's "Save to My Catalog" open the
  // same dialog on the same list, and those two are siblings.
  const customCatalog = useCustomCatalog();
  const [saveDraft, setSaveDraft] = useState<CatalogSaveDraft | null>(null);
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const openSaveDialog = (draft: CatalogSaveDraft) => {
    setSaveDraft(draft);
    setSaveDialogOpen(true);
  };
  const handleSaveDialogSave = (values: {
    name: string;
    w: number;
    l: number;
    h: number;
    elevation: number;
    color: string;
  }) => {
    if (saveDraft?.editingId) {
      customCatalog.updateItem(saveDraft.editingId, {
        nameEn: values.name,
        nameDe: values.name,
        w: values.w,
        l: values.l,
        h: values.h,
        elevation: values.elevation,
        color: values.color,
      });
    } else {
      customCatalog.addItem({
        nameEn: values.name,
        nameDe: values.name,
        w: values.w,
        l: values.l,
        h: values.h,
        elevation: values.elevation,
        color: values.color,
        sourceKey: saveDraft?.sourceKey,
        layer: saveDraft?.layer,
        shape: saveDraft?.shape,
      });
    }
  };

  // Bundles/extracts/merges the current My Catalog list into this room's
  // export/import -- use-room-planner.ts's own buildRoomExportPreview/
  // validateRoomImport/applyRoomImport know nothing about custom catalogs;
  // these wrap them with that behavior.
  const buildRoomExportPreviewWithCatalog = (includeCatalog: boolean) => {
    const preview = planner.buildRoomExportPreview();
    if (!includeCatalog || customCatalog.items.length === 0) return preview;
    return {
      ...preview,
      json: { ...(preview.json as Record<string, unknown>), customCatalog: customCatalog.items },
    };
  };

  const validateRoomImportWithCatalog = (raw: unknown, includeCatalog: boolean) => {
    const base = planner.validateRoomImport(raw);
    if (!base.ok || !includeCatalog) return base;
    const bundled = extractBundledCustomCatalog(raw);
    if (bundled.length === 0) return base;
    return {
      ...base,
      summaryLines: [
        ...base.summaryLines,
        planner.lang === "de"
          ? `+ ${bundled.length} Katalog-Objekt(e)`
          : `+ ${bundled.length} My Catalog item(s)`,
      ],
    };
  };

  const applyRoomImportWithCatalog = (raw: unknown, includeCatalog: boolean) => {
    planner.applyRoomImport(raw);
    if (!includeCatalog) return;
    const bundled = extractBundledCustomCatalog(raw);
    if (bundled.length === 0) return;
    customCatalog.replaceAll(mergeCustomCatalog(customCatalog.items, bundled));
  };

  return (
    <>
      <div className="min-h-screen tablet:h-screen tablet:overflow-hidden flex flex-col bg-background print:hidden">
        <Header
          parent={
            isSingle ? (
              <Link to="/dashboard">{planner.lang === "de" ? "Deine Pläne" : "Your plans"}</Link>
            ) : (
              <Link to="/home/$homeId" params={{ homeId: homeId! }}>
                {homeName}
              </Link>
            )
          }
          roomName={planner.roomName ?? planner.t.roomLabel}
          onRename={planner.setRoomName}
          t={planner.t}
          lang={planner.lang}
          canUndo={planner.canUndo}
          canRedo={planner.canRedo}
          undo={planner.undo}
          redo={planner.redo}
          items={planner.items}
          openings={planner.openings}
          buildRoomExportPreview={buildRoomExportPreviewWithCatalog}
          buildSharePayload={planner.buildSharePayload}
          validateRoomImport={validateRoomImportWithCatalog}
          applyRoomImport={applyRoomImportWithCatalog}
          customCatalogCount={customCatalog.items.length}
          setResetMode={planner.setResetMode}
          startTour={tour.start}
          onOpenSettings={() => setSettingsOpen(true)}
          viewOnly={isMobileViewOnly}
        />

        <SettingsSheet
          open={settingsOpen}
          onClose={closeSettings}
          viewOnly={isMobileViewOnly}
          onTakeTour={() => {
            setSettingsOpen(false);
            tour.start();
          }}
        />

        <AlertDialog open={resetMode !== null} onOpenChange={(o) => !o && setResetMode(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{resetMode === "all" ? t.resetAll : t.resetItems}</AlertDialogTitle>
              <AlertDialogDescription>
                {resetMode === "all" ? t.confirmResetAll : t.confirmReset}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t.cancel}</AlertDialogCancel>
              <AlertDialogAction onClick={confirmReset}>{t.confirm}</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <CatalogDragChip chip={catalogDrag.chip} lang={planner.lang} />

        <EditorTour
          {...tour}
          t={planner.t}
          viewOnly={isMobileViewOnly}
          threeDActive={planner.threeDActive}
          setThreeDActive={planner.setThreeDActive}
        />

        <SaveToCatalogDialog
          lang={planner.lang}
          open={saveDialogOpen}
          onOpenChange={setSaveDialogOpen}
          draft={saveDraft}
          onSave={handleSaveDialogSave}
          swatches={SWATCHES}
        />

        {isMobileViewOnly ? (
          <main className="flex min-h-0 flex-1 flex-col p-2">
            <PlanViewer
              t={planner.t}
              lang={planner.lang}
              rooms={viewed}
              openWalls={planner.openWalls}
              threeD={planner.threeDActive}
              setThreeD={planner.setThreeDActive}
            />
          </main>
        ) : (
          <div className={editorColumns(sidebarCollapsed, planner.threeDActive)}>
            {/* Out of sight in 3D, where nothing is edited; it keeps its tab and search. */}
            <div className={planner.threeDActive ? "hidden" : "contents"}>
              <Sidebar
                planner={planner}
                startCatalogDrag={catalogDrag.start}
                customCatalog={customCatalog}
                openSaveDialog={openSaveDialog}
                collapsed={sidebarCollapsed}
                onToggleCollapsed={toggleSidebarCollapsed}
              />
            </div>

            <CanvasArea
              planner={planner}
              isDark={isDark}
              backUrl={backUrl}
              backLabel={backLabel}
              openSaveDialog={openSaveDialog}
            />
          </div>
        )}
      </div>
      {printing && (
        <RoomBlueprint
          t={planner.t}
          lang={planner.lang}
          name={planner.roomName ?? planner.t.roomLabel}
          corners={planner.corners}
          openings={planner.openings}
          items={planner.items}
          ceilingHeight={planner.ceilingHeight}
          wallSlopes={planner.wallSlopes}
        />
      )}
    </>
  );
}
