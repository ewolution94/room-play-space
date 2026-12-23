import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { DoorOpen, FilePlus2, Sparkles, Upload, Wand2, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { CreateSingleRoomFlow } from "@/components/dashboard/CreateSingleRoomFlow";
import { MobileCreateBlockedDialog } from "@/components/dashboard/MobileCreateBlockedDialog";
import { ExportImportDialog } from "@/components/planner/ExportImportDialog";
import { IkeaRoomWizard } from "@/components/room-creation/IkeaRoomWizard";
import { useCreateSingleRoom } from "@/hooks/use-create-single-room";
import { useCustomCatalog } from "@/hooks/use-custom-catalog";
import { useMobileViewOnly } from "@/hooks/use-mobile-view-only";
import { extractBundledCustomCatalog, mergeCustomCatalog } from "@/lib/custom-catalog";
import { generateDefaultApartmentLayout } from "@/lib/default-apartment";
import { createFloor, floorDisplayName } from "@/lib/floors";
import {
  addHome,
  createHome,
  parseImportedHome,
  saveActiveHomeId,
  withFreshIds,
} from "@/lib/homes";
import { buildHomeOfficeRoom } from "@/lib/room-templates";
import type { Home, Lang } from "@/types/planner";

export interface NewPlanOption {
  icon: LucideIcon;
  title: string;
  description: string;
  onSelect: () => void;
}

/**
 * The six ways to start something, for the "New" menu and for the cards an empty dashboard shows.
 * `dialogs` has to be rendered once by whoever uses it.
 *
 * Every home made here is new and independent; nothing is added to one that exists. On a phone the
 * examples stay open, as there's something to look at; the rest needs the editor, and says so.
 */
export function useNewPlan(lang: Lang) {
  const de = lang === "de";
  const navigate = useNavigate();
  const createSingleRoom = useCreateSingleRoom();
  const { isMobileViewOnly } = useMobileViewOnly();
  // Only here to receive a catalog bundled into an imported file.
  const customCatalog = useCustomCatalog();
  const [dialog, setDialog] = useState<"scratch" | "guided" | "import" | "blocked" | null>(null);
  const show = (name: NonNullable<typeof dialog>) => (open: boolean) =>
    setDialog(open ? name : null);
  const onComputer = (run: () => void) => (isMobileViewOnly ? () => setDialog("blocked") : run);

  const openHome = (home: Home, message: string) => {
    // Not saved (storage full): SaveFailedNotice says so, and there's no home to open.
    if (!addHome(home)) return;
    saveActiveHomeId(home.id);
    navigate({ to: "/home/$homeId", params: { homeId: home.id } });
    toast.success(message);
  };

  /** Preview only -- must not touch any state (see ExportImportDialog). */
  const validateImport = (_scopeId: string, raw: unknown, includeCatalog: boolean) => {
    const home = parseImportedHome(raw);
    if (!home) {
      return {
        ok: false as const,
        error: de
          ? "Ungültiges Format. Diese Datei sieht nicht wie ein exportiertes Zuhause aus."
          : "Invalid format. This file doesn't look like an exported home.",
      };
    }
    const rooms = home.floors.flatMap((f) => f.rooms);
    const items = rooms.reduce((n, r) => n + r.items.length, 0);
    const bundled = includeCatalog ? extractBundledCustomCatalog(raw) : [];
    return {
      ok: true as const,
      summaryLines: [
        home.name ?? (de ? "Ohne Namen (Standard wird vergeben)" : "Un-named (gets the default)"),
        de ? `${home.floors.length} Etagen` : `${home.floors.length} floors`,
        de ? `${rooms.length} Räume` : `${rooms.length} rooms`,
        de ? `${items} Objekte` : `${items} items`,
        ...home.floors.map((f, i) => `· ${floorDisplayName(f, i, lang)} (${f.rooms.length})`),
        ...(bundled.length > 0
          ? [
              de
                ? `+ ${bundled.length} Katalog-Objekt(e)`
                : `+ ${bundled.length} My Catalog item(s)`,
            ]
          : []),
      ],
    };
  };

  const applyImport = (_scopeId: string, raw: unknown, includeCatalog: boolean) => {
    const home = parseImportedHome(raw);
    if (!home) {
      toast.error(de ? "Fehler beim Importieren" : "Failed to import file");
      return;
    }
    const bundled = includeCatalog ? extractBundledCustomCatalog(raw) : [];
    if (bundled.length > 0) {
      customCatalog.replaceAll(mergeCustomCatalog(customCatalog.items, bundled));
    }
    // Fresh ids: importing the same file twice must not leave two homes sharing room ids.
    openHome(
      createHome(withFreshIds(home.floors), home.name),
      de ? "Zuhause importiert" : "Home imported",
    );
  };

  const room: NewPlanOption[] = [
    {
      icon: DoorOpen,
      title: de ? "Von Grund auf" : "From scratch",
      description: de ? "Leerer Raum, Größe selbst wählen" : "Empty room, you set the size",
      onSelect: onComputer(() => setDialog("scratch")),
    },
    {
      icon: Sparkles,
      title: de ? "Aus Beispiel" : "From example",
      description: de ? "Ein voll eingerichtetes Arbeitszimmer" : "A fully furnished home office",
      onSelect: () => createSingleRoom(buildHomeOfficeRoom(lang)),
    },
    {
      icon: Wand2,
      title: de ? "Geführt" : "Guided",
      description: de ? "Form wählen, Wände ziehen" : "Pick a shape, drag the walls",
      onSelect: onComputer(() => setDialog("guided")),
    },
  ];
  const home: NewPlanOption[] = [
    {
      icon: FilePlus2,
      title: de ? "Von Grund auf" : "From scratch",
      description: de ? "Leeres Erdgeschoss, Räume später" : "Empty ground floor, rooms later",
      onSelect: onComputer(() =>
        openHome(createHome(), de ? "Neues Zuhause erstellt" : "New home created"),
      ),
    },
    {
      icon: Sparkles,
      title: de ? "Aus Beispiel" : "From example",
      description: de
        ? "Voll eingerichtetes Beispiel-Erdgeschoss"
        : "A fully furnished example ground floor",
      onSelect: () =>
        openHome(
          createHome([createFloor(generateDefaultApartmentLayout(lang))]),
          de ? "Beispiel-Zuhause geladen" : "Example home loaded",
        ),
    },
    {
      icon: Upload,
      title: de ? "Aus Datei" : "From a file",
      description: de ? "Exportiertes Zuhause importieren" : "Import an exported home",
      onSelect: onComputer(() => setDialog("import")),
    },
  ];

  const dialogs = (
    <>
      <CreateSingleRoomFlow
        lang={lang}
        open={dialog === "scratch"}
        onOpenChange={show("scratch")}
      />
      <IkeaRoomWizard
        lang={lang}
        open={dialog === "guided"}
        onOpenChange={show("guided")}
        onCreate={createSingleRoom}
      />
      <MobileCreateBlockedDialog
        lang={lang}
        open={dialog === "blocked"}
        onOpenChange={show("blocked")}
      />
      <ExportImportDialog
        lang={lang}
        mode="import"
        open={dialog === "import"}
        onOpenChange={show("import")}
        title={de ? "Zuhause importieren" : "Import a home"}
        description={
          de
            ? "Erstellt ein neues Zuhause aus einer exportierten JSON-Datei. Vorhandene Zuhause bleiben unverändert."
            : "Creates a new home from an exported JSON file. Your existing homes are left untouched."
        }
        scopes={[{ id: "new-home", label: de ? "Neues Zuhause" : "New home" }]}
        validateImport={validateImport}
        applyImport={applyImport}
        includeOption={{
          label: de ? "Auch meinen Katalog übernehmen" : "Also import My Catalog items",
          hint: de
            ? "Enthält diese Datei Objekte aus einem Katalog, kommen die neuen in deinen."
            : "If this file includes saved catalog items, any new ones are added to My Catalog.",
        }}
      />
    </>
  );

  return { room, home, dialogs };
}
