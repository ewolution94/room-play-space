import { Square } from "lucide-react";
import { PRESET_ICON } from "@/lib/planner-presets";
import type { Lang, Preset } from "@/types/planner";

/** What follows the pointer while furniture is on its way from the catalogue to the plan. */
export function CatalogDragChip({
  chip,
  lang,
}: {
  chip: { preset: Preset; x: number; y: number } | null;
  lang: Lang;
}) {
  if (!chip) return null;
  const Icon = PRESET_ICON[chip.preset.key] ?? Square;
  return (
    <div
      className="pointer-events-none fixed left-0 top-0 z-[60] flex items-center gap-2 rounded-md border bg-popover px-2.5 py-1.5 text-xs font-medium shadow-md"
      style={{ transform: `translate(${chip.x + 12}px, ${chip.y + 8}px)` }}
    >
      <Icon className="h-4 w-4 text-primary" strokeWidth={1.5} />
      {lang === "de" ? chip.preset.nameDe : chip.preset.nameEn}
    </div>
  );
}
