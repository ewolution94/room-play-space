import React from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Undo2,
  Redo2,
  Download,
  Upload,
  Eraser,
  Trash2,
  HelpCircle,
  MoreHorizontal,
  FileStack,
  LayoutDashboard,
  Ruler,
  Share2,
  Printer,
} from "lucide-react";
import type {
  ExportPreviewData,
  ImportValidationResult,
  Item,
  Lang,
  Opening,
} from "@/types/planner";
import type { TranslationStrings } from "@/lib/planner-translations";
import { Link } from "@tanstack/react-router";
import { PlanTitle } from "@/components/planner/PlanTitle";
import { SettingsButton } from "@/components/settings/SettingsButton";
import { ExportImportDialog } from "./ExportImportDialog";
import { MeasurementsDialog } from "./MeasurementsDialog";
import { ShareLinkDialog } from "./ShareLinkDialog";
import { HoverTooltip } from "@/components/ui/hover-tooltip";
import { keyLabel } from "@/lib/shortcuts";
import { measureItems } from "@/lib/measurements";

interface HeaderProps {
  /** Where this room is: a link to its home, or to the dashboard for a room on its own. */
  parent: React.ReactNode;
  roomName: string;
  onRename: (name: string) => void;
  t: TranslationStrings;
  lang: Lang;
  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;
  items: Item[];
  openings: Opening[];
  // The file dialogs also offer to take My Catalog along; the editor bundles it (RoomEditor.tsx).
  buildRoomExportPreview: (includeCatalog: boolean) => ExportPreviewData;
  /** The room as a share link carries it (lib/share.ts). */
  buildSharePayload: () => unknown;
  validateRoomImport: (raw: unknown, includeCatalog: boolean) => ImportValidationResult;
  applyRoomImport: (raw: unknown, includeCatalog: boolean) => void;
  customCatalogCount: number;
  setResetMode: (mode: "items" | "all" | null) => void;
  startTour: () => void;
  onOpenSettings: () => void;
  /** On a phone: only what looking needs. */
  viewOnly?: boolean;
}

export function Header({
  parent,
  roomName,
  onRename,
  t,
  lang,
  canUndo,
  canRedo,
  undo,
  redo,
  items,
  openings,
  buildRoomExportPreview,
  buildSharePayload,
  validateRoomImport,
  applyRoomImport,
  customCatalogCount,
  setResetMode,
  startTour,
  onOpenSettings,
  viewOnly,
}: HeaderProps) {
  const [exportOpen, setExportOpen] = React.useState(false);
  const [importOpen, setImportOpen] = React.useState(false);
  const [measurementsOpen, setMeasurementsOpen] = React.useState(false);
  const [shareOpen, setShareOpen] = React.useState(false);
  const roomScopes = [{ id: "room", label: lang === "de" ? "Dieser Raum" : "This room" }];
  return (
    <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/70">
      <div className="flex w-full items-center justify-between gap-4 px-4 py-3">
        <div id="tour-header" className="flex min-w-0 items-center gap-3">
          <Link
            to="/dashboard"
            aria-label="PLANUM, Dashboard"
            className="shrink-0 rounded-md transition-opacity hover:opacity-80"
          >
            <img src="/logo.svg" alt="PLANUM" className="h-9 w-9 object-contain" />
          </Link>
          <PlanTitle
            lang={lang}
            parent={parent}
            name={roomName}
            // A room always has a name: an emptied one keeps the old.
            onRename={viewOnly ? undefined : (name) => name && onRename(name)}
          />
        </div>
        {/* Mobile view-only mode: every editing action below (undo/redo/
            import/export/reset/tour) is meaningless with no sidebar or
            tools to act on -- keep just navigation and the settings. */}
        {viewOnly ? (
          <SettingsButton lang={lang} onClick={onOpenSettings} />
        ) : (
          <div className="flex shrink-0 items-center gap-2">
            {/* History: a single segmented control reads as one unit rather
                than two separate buttons, and is the most frequently used
                pair here -- kept unconditionally visible, unlike everything
                past it. */}
            <div className="flex items-center rounded-md border overflow-hidden shrink-0">
              <HoverTooltip content={keyLabel("Ctrl + Z", lang)}>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t.undo}
                  onClick={undo}
                  disabled={!canUndo}
                  className="rounded-none px-2 sm:px-3"
                >
                  <Undo2 className="h-4 w-4 lg:mr-1" />
                  <span className="hidden lg:inline">{t.undo}</span>
                </Button>
              </HoverTooltip>
              <div className="h-5 w-px bg-border" />
              <HoverTooltip content={keyLabel("Ctrl + Shift + Z", lang)}>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t.redo}
                  onClick={redo}
                  disabled={!canRedo}
                  className="rounded-none px-2 sm:px-3"
                >
                  <Redo2 className="h-4 w-4 lg:mr-1" />
                  <span className="hidden lg:inline">{t.redo}</span>
                </Button>
              </HoverTooltip>
            </div>

            {/* File operations grouped behind one menu instead of two
                standalone buttons -- export/import are related actions,
                reached about equally often, neither urgent enough to need
                one-click access. */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="gap-1.5 shrink-0">
                  <FileStack className="h-4 w-4" />
                  <span className="hidden sm:inline">{lang === "de" ? "Datei" : "File"}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem onClick={() => setExportOpen(true)}>
                  <Download className="mr-2 h-4 w-4" /> {t.export}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setImportOpen(true)}>
                  <Upload className="mr-2 h-4 w-4" /> {t.import}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setShareOpen(true)}>
                  <Share2 className="mr-2 h-4 w-4" /> {t.shareLink}
                </DropdownMenuItem>
                {/* The blueprint itself is RoomEditor's, rendered on beforeprint. */}
                <DropdownMenuItem onClick={() => window.print()}>
                  <Printer className="mr-2 h-4 w-4" /> {t.printBlueprint}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <SettingsButton lang={lang} onClick={onOpenSettings} />

            {/* Everything else -- the tour prompt and the two
                destructive reset actions -- lives behind one "More" menu.
                None of these are reached for on every visit, and tucking
                Clear items/Clear all behind a menu (rather than standalone
                buttons at the top level) also makes them harder to hit by
                accident. */}
            <DropdownMenu>
              <HoverTooltip content={lang === "de" ? "Mehr" : "More"}>
                <DropdownMenuTrigger asChild>
                  <Button
                    aria-label={lang === "de" ? "Mehr" : "More"}
                    variant="outline"
                    size="sm"
                    className="h-9 w-9 p-0 shrink-0"
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
              </HoverTooltip>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuItem onClick={startTour}>
                  <HelpCircle className="mr-2 h-4 w-4" /> {t.takeTheTour}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setMeasurementsOpen(true)}>
                  <Ruler className="mr-2 h-4 w-4" />
                  {t.measurements}
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to="/dashboard">
                    <LayoutDashboard className="mr-2 h-4 w-4" />
                    Dashboard
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => setResetMode("items")}
                  disabled={items.length === 0}
                  className="text-destructive focus:text-destructive"
                >
                  <Eraser className="mr-2 h-4 w-4" /> {t.resetItems}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => setResetMode("all")}
                  disabled={items.length === 0 && openings.length === 0}
                  className="text-destructive focus:text-destructive"
                >
                  <Trash2 className="mr-2 h-4 w-4" /> {t.resetAll}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
      </div>

      <ExportImportDialog
        lang={lang}
        mode="export"
        open={exportOpen}
        onOpenChange={setExportOpen}
        title={lang === "de" ? "Raum exportieren" : "Export Room"}
        description={
          lang === "de"
            ? "Speichert den aktuellen Raum als JSON-Datei."
            : "Saves the current room as a JSON file."
        }
        scopes={roomScopes}
        buildExport={(_scopeId, includeCatalog) => buildRoomExportPreview(includeCatalog)}
        includeOption={{
          label: lang === "de" ? "Meinen Katalog mitnehmen" : "Include My Catalog items",
          hint:
            customCatalogCount > 0
              ? lang === "de"
                ? `${customCatalogCount} Objekt(e) aus deinem Katalog kommen mit in die Datei.`
                : `${customCatalogCount} saved item(s) will be bundled into this file.`
              : lang === "de"
                ? "Dein Katalog ist noch leer."
                : "You have no saved catalog items yet.",
          disabled: customCatalogCount === 0,
        }}
      />
      <ExportImportDialog
        lang={lang}
        mode="import"
        open={importOpen}
        onOpenChange={setImportOpen}
        title={lang === "de" ? "Raum importieren" : "Import Room"}
        description={
          lang === "de"
            ? "Ersetzt den aktuellen Raum durch den Inhalt einer JSON-Datei."
            : "Replaces the current room with the contents of a JSON file."
        }
        scopes={roomScopes}
        validateImport={(_scopeId, raw, includeCatalog) => validateRoomImport(raw, includeCatalog)}
        applyImport={(_scopeId, raw, includeCatalog) => applyRoomImport(raw, includeCatalog)}
        includeOption={{
          label: lang === "de" ? "Auch meinen Katalog übernehmen" : "Also import My Catalog items",
          hint:
            lang === "de"
              ? "Enthält diese Datei Objekte aus einem Katalog, kommen die neuen in deinen."
              : "If this file includes saved catalog items, any new ones are added to My Catalog.",
        }}
      />

      <ShareLinkDialog
        t={t}
        open={shareOpen}
        onOpenChange={setShareOpen}
        buildPayload={buildSharePayload}
      />

      <MeasurementsDialog
        t={t}
        open={measurementsOpen}
        onOpenChange={setMeasurementsOpen}
        scope="room"
        filenameBase={lang === "de" ? "Masse" : "measurements"}
        rooms={[{ roomId: "room", roomName: t.roomLabel, rows: measureItems(items) }]}
      />
    </header>
  );
}
