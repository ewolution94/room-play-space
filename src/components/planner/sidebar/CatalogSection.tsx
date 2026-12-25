import type { StartCatalogDrag } from "@/hooks/use-catalog-drag";
import React, { useMemo, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Package, Search, Square, X } from "lucide-react";
import type { Preset } from "@/types/planner";
import type { TranslationStrings } from "@/lib/planner-translations";
import { PRESET_ICON } from "@/lib/planner-presets";
import { buildCatalogByLayer } from "@/lib/custom-catalog";
import { CatalogTile } from "./CatalogTile";

type CatalogLayer = "main" | "under" | "on-top" | "wall";

// Filters a layer's category->presets map down to entries whose name (in
// the active language) matches the search query, dropping any category
// left with zero matches so CatalogGrid's empty-state only shows when the
// *whole* tab has nothing left, not per-category.
function filterCategorized(
  categorized: Record<string, Preset[]>,
  query: string,
  lang: string,
): Record<string, Preset[]> {
  const q = query.trim().toLowerCase();
  if (!q) return categorized;
  const result: Record<string, Preset[]> = {};
  for (const [cat, list] of Object.entries(categorized)) {
    const matches = list.filter((p) =>
      (lang === "de" ? p.nameDe : p.nameEn).toLowerCase().includes(q),
    );
    if (matches.length) result[cat] = matches;
  }
  return result;
}

interface CatalogSectionProps {
  t: TranslationStrings;
  lang: string;
  addPreset: (preset: Preset) => void;
  startCatalogDrag: StartCatalogDrag;
}

const LAYER_ORDER: CatalogLayer[] = ["main", "under", "on-top", "wall"];

function CatalogGrid({
  t,
  lang,
  categorized,
  addPreset,
  startCatalogDrag,
  isFiltering,
}: {
  t: TranslationStrings;
  lang: string;
  categorized: Record<string, Preset[]>;
  addPreset: (preset: Preset) => void;
  startCatalogDrag: StartCatalogDrag;
  isFiltering?: boolean;
}) {
  const entries = Object.entries(categorized);
  if (entries.length === 0) {
    return (
      <p className="text-[11px] text-muted-foreground text-center py-4">
        {isFiltering
          ? (t.catalogNoMatches ?? "No items match your search.")
          : lang === "de"
            ? "Keine Objekte in dieser Kategorie."
            : "No items in this category."}
      </p>
    );
  }
  return (
    <div className="space-y-3">
      {entries.map(([cat, list]) => (
        <div key={cat}>
          <div className="mb-1 text-[13px] font-semibold">{t.categories[cat] ?? cat}</div>
          <div className="grid grid-cols-3 gap-1">
            {list.map((p, i) => {
              const Icon = PRESET_ICON[p.key] ?? Square;
              const has3dModel = Boolean(p.kitModel);
              const label = lang === "de" ? p.nameDe : p.nameEn;
              return (
                <CatalogTile
                  // `p.key` is a functional field (the source Preset it renders
                  // as, e.g. resolveRenderMode's dimension comparison) and is
                  // deliberately shared by multiple IKEA_CATALOG entries (see
                  // customCatalogItemToPreset's doc comment) -- not unique
                  // enough for a React list key on its own, hence `${cat}-${i}`.
                  key={`${cat}-${i}`}
                  icon={Icon}
                  label={label}
                  title={`${label} (${p.w}×${p.l}cm)${has3dModel ? (lang === "de" ? " — echtes 3D-Modell" : " — real 3D model") : ""}`}
                  hasModel={has3dModel}
                  onAdd={() => addPreset(p)}
                  onDragStart={(e) => startCatalogDrag(e, p)}
                />
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

export function CatalogSection({ t, lang, addPreset, startCatalogDrag }: CatalogSectionProps) {
  const [activeLayer, setActiveLayer] = useState<CatalogLayer>("main");
  const [query, setQuery] = useState("");

  // Static -- PRESETS and IKEA_CATALOG never change at runtime, so this only
  // ever needs to run once per mount, not per keystroke/tab-switch.
  const categorizedByLayer = useMemo(() => buildCatalogByLayer(), []);

  const filteredByLayer = useMemo(() => {
    const out = {} as Record<CatalogLayer, Record<string, Preset[]>>;
    for (const layer of LAYER_ORDER) {
      out[layer] = filterCategorized(categorizedByLayer[layer], query, lang);
    }
    return out;
  }, [categorizedByLayer, query, lang]);

  return (
    <Card id="tour-catalog" className="">
      <div className="px-4 py-3 font-semibold text-sm border-b border-border/20 flex items-center gap-1.5">
        <Package className="h-4 w-4 text-primary" />
        {t.catalog}
      </div>
      <CardContent className="p-3">
        <div className="relative mb-2">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.catalogSearchPlaceholder ?? "Search items…"}
            className="h-8 pl-7 pr-7 text-xs"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground hover:text-foreground"
              aria-label={lang === "de" ? "Suche löschen" : "Clear search"}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <Tabs value={activeLayer} onValueChange={(v) => setActiveLayer(v as CatalogLayer)}>
          {/* As wide as their words: four equal columns ran the German ones into each other. */}
          <TabsList className="flex w-full">
            {LAYER_ORDER.map((layer) => (
              <TabsTrigger
                key={layer}
                value={layer}
                className="flex-auto px-0.5 text-[11px] max-lg:text-[10.5px] max-lg:tracking-tight"
              >
                {t.catalogLayers[layer] ?? layer}
              </TabsTrigger>
            ))}
          </TabsList>
          {LAYER_ORDER.map((layer) => (
            <TabsContent key={layer} value={layer} className="pt-1">
              <CatalogGrid
                t={t}
                lang={lang}
                categorized={filteredByLayer[layer]}
                addPreset={addPreset}
                startCatalogDrag={startCatalogDrag}
                isFiltering={query.trim().length > 0}
              />
            </TabsContent>
          ))}
        </Tabs>
      </CardContent>
    </Card>
  );
}
