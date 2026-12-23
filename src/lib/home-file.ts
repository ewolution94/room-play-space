import { extractBundledCustomCatalog } from "@/lib/custom-catalog";
import { buildExportFilename } from "@/lib/export-filename";
import { floorDisplayName, parseImportedFloors } from "@/lib/floors";
import { parseImportedHome } from "@/lib/homes";
import type {
  CustomCatalogItem,
  ExportPreviewData,
  Floor,
  ImportValidationResult,
  Lang,
} from "@/types/planner";

/** Each floor comes with the name to show: where it sits in its home is the caller's to know. */
function summarizeFloors(entries: { floor: Floor; displayName: string }[], lang: Lang): string[] {
  const totalRooms = entries.reduce((n, e) => n + e.floor.rooms.length, 0);
  const totalItems = entries.reduce(
    (n, e) => n + e.floor.rooms.reduce((m, r) => m + r.items.length, 0),
    0,
  );
  const totalOpenings = entries.reduce(
    (n, e) => n + e.floor.rooms.reduce((m, r) => m + r.openings.length, 0),
    0,
  );
  if (entries.length === 1) {
    return [
      entries[0].displayName,
      lang === "de" ? `${totalRooms} Räume` : `${totalRooms} rooms`,
      lang === "de" ? `${totalItems} Objekte` : `${totalItems} items`,
      lang === "de" ? `${totalOpenings} Öffnungen` : `${totalOpenings} openings`,
    ];
  }
  return [
    lang === "de" ? `${entries.length} Etagen` : `${entries.length} floors`,
    lang === "de" ? `${totalRooms} Räume insgesamt` : `${totalRooms} rooms total`,
    lang === "de" ? `${totalItems} Objekte insgesamt` : `${totalItems} items total`,
    ...entries.map((e) => `· ${e.displayName} (${e.floor.rooms.length})`),
  ];
}

/**
 * A home's file, for one of three scopes: the floor on screen ("current"), every floor ("all"), or the
 * home with its name ("home"). A bundled catalogue wraps a bare list of floors; without one the list
 * stays as bare as it always was.
 */
export function buildHomeFile({
  scopeId,
  name,
  label,
  floors,
  activeFloorId,
  catalog,
  lang,
}: {
  scopeId: string;
  name: string | null;
  label: string;
  floors: Floor[];
  activeFloorId: string;
  catalog: CustomCatalogItem[];
  lang: Lang;
}): ExportPreviewData {
  const base = (() => {
    if (scopeId === "home") {
      // The whole home: its floors AND its name, which is the only shape
      // that can be re-imported as a home somewhere else rather than as
      // a nameless pile of floors. No id -- see homeImportSchema.
      return {
        summaryLines: [
          label,
          ...summarizeFloors(
            floors.map((f, i) => ({ floor: f, displayName: floorDisplayName(f, i, lang) })),
            lang,
          ),
        ],
        filename: buildExportFilename(label),
        json: { name, floors } as unknown,
      };
    }
    if (scopeId === "current") {
      const idx = Math.max(
        0,
        floors.findIndex((f) => f.id === activeFloorId),
      );
      const floor = floors[idx] ?? floors[0];
      const displayName = floorDisplayName(floor, idx, lang);
      return {
        summaryLines: summarizeFloors([{ floor, displayName }], lang),
        filename: buildExportFilename(displayName),
        json: [floor] as unknown,
      };
    }
    return {
      summaryLines: summarizeFloors(
        floors.map((f, i) => ({ floor: f, displayName: floorDisplayName(f, i, lang) })),
        lang,
      ),
      filename: buildExportFilename(label),
      json: floors as unknown,
    };
  })();
  // Wraps the bare floors array into { floors, customCatalog } -- see
  // parseImportedFloors' own doc comment in lib/floors.ts for why this
  // only happens when there's actually something to bundle, so a plain
  // export (checkbox off, or nothing saved yet) stays the exact same
  // bare-array format it's always been.
  if (catalog.length === 0) return base;
  return {
    ...base,
    summaryLines: [
      ...base.summaryLines,
      lang === "de"
        ? `+ ${catalog.length} Katalog-Objekt(e)`
        : `+ ${catalog.length} My Catalog item(s)`,
    ],
    // A home export is already an object, so the catalog joins it as a
    // sibling key; a floors export is an array, so it gets wrapped. Both
    // shapes are what parseImportedHome/parseImportedFloors expect back.
    json:
      scopeId === "home"
        ? { ...(base.json as object), customCatalog: catalog }
        : { floors: base.json, customCatalog: catalog },
  };
}

/** What a file would bring into this scope, or what's wrong with it, before anything changes. */
export function checkHomeFile(
  scopeId: string,
  raw: unknown,
  includeCatalog: boolean,
  label: string,
  lang: Lang,
): ImportValidationResult {
  const imported = parseImportedFloors(raw);
  if (!imported) {
    return {
      ok: false,
      error:
        lang === "de"
          ? "Ungültiges Format. Diese Datei sieht nicht wie eine exportierte Etage aus."
          : "Invalid format. This file doesn't look like an exported floor.",
    };
  }
  const bundled = includeCatalog ? extractBundledCustomCatalog(raw) : [];
  const catalogLine =
    bundled.length > 0
      ? [
          lang === "de"
            ? `+ ${bundled.length} Katalog-Objekt(e)`
            : `+ ${bundled.length} My Catalog item(s)`,
        ]
      : [];
  if (scopeId === "home") {
    const home = parseImportedHome(raw);
    if (!home) {
      return {
        ok: false,
        error:
          lang === "de"
            ? "Ungültiges Format. Diese Datei sieht nicht wie ein exportiertes Zuhause aus."
            : "Invalid format. This file doesn't look like an exported home.",
      };
    }
    return {
      ok: true,
      summaryLines: [
        // Named explicitly because this scope overwrites the name too --
        // a file with no name of its own leaves the current one alone.
        home.name
          ? lang === "de"
            ? `Wird umbenannt in "${home.name}"`
            : `Will be renamed to "${home.name}"`
          : lang === "de"
            ? `Name unverändert ("${label}")`
            : `Name unchanged ("${label}")`,
        ...summarizeFloors(
          home.floors.map((f, i) => ({ floor: f, displayName: floorDisplayName(f, i, lang) })),
          lang,
        ),
        ...catalogLine,
      ],
    };
  }
  if (scopeId === "current" && imported.length > 1) {
    return {
      ok: true,
      summaryLines: [
        lang === "de"
          ? `Hinweis: Datei enthält ${imported.length} Etagen, nur die erste ersetzt die aktuelle.`
          : `Note: file contains ${imported.length} floors, only the first will replace the current floor.`,
        ...summarizeFloors(
          [{ floor: imported[0], displayName: floorDisplayName(imported[0], 0, lang) }],
          lang,
        ),
        ...catalogLine,
      ],
    };
  }
  return {
    ok: true,
    summaryLines: [
      ...summarizeFloors(
        imported.map((f, i) => ({ floor: f, displayName: floorDisplayName(f, i, lang) })),
        lang,
      ),
      ...catalogLine,
    ],
  };
}
