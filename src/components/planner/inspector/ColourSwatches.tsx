import { Palette } from "lucide-react";
import { HoverTooltip } from "@/components/ui/hover-tooltip";

/** A few ready colours, and the browser's picker for any other. */
export function ColourSwatches({
  lang,
  swatches,
  value,
  onPick,
  pickerLabel,
}: {
  lang: string;
  swatches: { name: string; value: string }[];
  value: string;
  onPick: (color: string) => void;
  pickerLabel: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {swatches.map((sw) => {
        const isSelected = value.toLowerCase() === sw.value.toLowerCase();
        const label = lang === "de" ? `${sw.name} Farbton` : `${sw.name} finish`;
        return (
          <HoverTooltip key={sw.value} content={label}>
            <button
              aria-label={label}
              aria-pressed={isSelected}
              type="button"
              onClick={() => onPick(sw.value)}
              className={`h-6 w-6 rounded-full border transition-all duration-200 hover:scale-110 active:scale-95 will-change-transform ${
                isSelected
                  ? "ring-2 ring-primary ring-offset-1 border-transparent scale-110"
                  : "border-border/60"
              }`}
              style={{ backgroundColor: sw.value }}
            />
          </HoverTooltip>
        );
      })}
      <HoverTooltip content={pickerLabel}>
        <div className="relative h-6 w-6 shrink-0 rounded-full border border-border/60 hover:scale-110 transition-all duration-200 overflow-hidden flex items-center justify-center bg-muted/40 cursor-pointer will-change-transform">
          <Palette className="h-3 w-3 text-muted-foreground pointer-events-none" />
          <input
            type="color"
            aria-label={pickerLabel}
            value={value}
            onChange={(e) => onPick(e.target.value)}
            className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
          />
        </div>
      </HoverTooltip>
    </div>
  );
}
