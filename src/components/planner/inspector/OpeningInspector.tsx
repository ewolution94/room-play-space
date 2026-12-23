import { Sliders, Trash2 } from "lucide-react";
import { ColourSwatches } from "@/components/planner/inspector/ColourSwatches";
import { LabeledField } from "@/components/planner/inspector/LabeledField";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NumberField } from "@/components/ui/number-field";
import { useDraft } from "@/hooks/use-draft";
import type { RoomPlanner } from "@/hooks/use-room-planner";
import { wallLabel } from "@/lib/hallway-shapes";
import { ROOF_WINDOW_SIZES, openingKindLabel } from "@/lib/openings";
import { roofWindowGeometry, roofWindowLength, roofWindowSill } from "@/lib/roof-windows";
import type { Opening } from "@/types/planner";

const OPENING_SWATCHES = [
  { name: "Anthracite", value: "#343a40" },
  { name: "Slate", value: "#475569" },
  { name: "Zinc", value: "#71717a" },
  { name: "White", value: "#f8fafc" },
  { name: "Oak/Wood", value: "#854d0e" },
  { name: "Forest", value: "#14532d" },
  { name: "Navy", value: "#1e3a8a" },
  { name: "Chocolate", value: "#451a03" },
];

/** One door or window. */
export function OpeningInspector({ planner, opening }: { planner: RoomPlanner; opening: Opening }) {
  const { t, lang, corners, wallSlopes, ceilingHeight, updateOpening, removeOpening } = planner;
  const de = lang === "de";
  const { draft, type, dirty } = useDraft(opening.id, {
    width: String(opening.width),
    position: String(Math.round(opening.position)),
  });
  const apply = () => {
    const width = parseFloat(draft.width);
    const position = parseFloat(draft.position);
    updateOpening(opening.id, {
      ...(width > 0 && { width }),
      ...(position >= 0 && { position }),
    });
  };
  const geo =
    opening.kind === "roof-window" &&
    roofWindowGeometry(opening, corners, wallSlopes, ceilingHeight);

  return (
    <div className="space-y-4 animate-in fade-in duration-200">
      <div className="flex items-center gap-2">
        <div className="relative flex items-center rounded-md border border-input bg-background focus-within:ring-1 focus-within:ring-ring focus-within:border-primary transition-all flex-1 h-8 px-2 text-xs font-semibold select-none capitalize">
          <Sliders className="h-3.5 w-3.5 mr-1.5 text-muted-foreground shrink-0" />
          {openingKindLabel(opening, t)} · {wallLabel(opening.wall, t, lang)}
        </div>
        <div className="flex gap-1 shrink-0">
          <Button
            aria-label={de ? "Löschen" : "Delete"}
            variant="outline"
            size="icon"
            className="h-8 w-8 text-destructive hover:bg-destructive/10 hover:text-destructive active:scale-95 transition-all"
            onClick={() => {
              removeOpening(opening.id);
              planner.setSelectedOpeningId(null);
            }}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs font-semibold text-muted-foreground">
          {de ? "Rahmen- & Paneelfarbe" : "Frame & Panel Color"}
        </Label>
        <ColourSwatches
          lang={lang}
          pickerLabel={t.color}
          swatches={OPENING_SWATCHES}
          value={opening.color || "#475569"}
          onPick={(color) => updateOpening(opening.id, { color })}
        />
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs font-semibold text-muted-foreground">
          {de ? "Maße & Position" : "Dimensions & Position"}
        </Label>
        <div className="grid grid-cols-2 gap-2">
          <LabeledField
            label={t.width}
            value={draft.width}
            onChange={type("width")}
            onEnter={apply}
          />
          <LabeledField
            label={de ? "Abstand ab Ecke" : "Pos from Corner"}
            value={draft.position}
            onChange={type("position")}
            onEnter={apply}
          />
        </div>
      </div>
      {opening.kind === "roof-window" && (
        <div className="space-y-1.5">
          <Label className="text-xs font-semibold text-muted-foreground">{t.roofWindow}</Label>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <span className="text-xs text-muted-foreground">{t.roofWindowSill}</span>
              <NumberField
                min={0}
                max={ceilingHeight}
                value={Math.round(roofWindowSill(opening))}
                onCommit={(v) => updateOpening(opening.id, { sill: v })}
                aria-label={t.roofWindowSill}
              />
            </div>
            <div className="space-y-1">
              <span className="text-xs text-muted-foreground">{t.roofWindowLength}</span>
              <NumberField
                min={10}
                max={1000}
                value={Math.round(roofWindowLength(opening))}
                onCommit={(v) => updateOpening(opening.id, { slopeLength: v })}
                aria-label={t.roofWindowLength}
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-1">
            {ROOF_WINDOW_SIZES.map(([w, l]) => {
              const current =
                Math.round(opening.width) === w && Math.round(roofWindowLength(opening)) === l;
              return (
                <Button
                  key={`${w}x${l}`}
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-pressed={current}
                  onClick={() => updateOpening(opening.id, { width: w, slopeLength: l })}
                  className={`h-6 px-1.5 text-xs ${current ? "border-primary text-primary" : ""}`}
                >
                  {w} × {l}
                </Button>
              );
            })}
          </div>
          {geo && (
            <p className="text-xs text-muted-foreground">
              {t.roofWindowTop(Math.round(geo.high))} · {Math.round(geo.pitch)}°
            </p>
          )}
        </div>
      )}
      {opening.kind === "door" && (
        <div className="space-y-1.5">
          <Label className="text-xs font-semibold text-muted-foreground">
            {de ? "Tür-Konfiguration" : "Door Configuration"}
          </Label>
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="outline"
              size="sm"
              type="button"
              className="h-8 text-[11px] font-medium"
              onClick={() =>
                updateOpening(opening.id, {
                  hinge: opening.hinge === "start" ? "end" : "start",
                })
              }
            >
              {t.flipHinge}
            </Button>
            <Button
              variant="outline"
              size="sm"
              type="button"
              className="h-8 text-[11px] font-medium"
              onClick={() =>
                updateOpening(opening.id, {
                  swing: opening.swing === "in" ? "out" : "in",
                })
              }
            >
              {t.flipSwing}
            </Button>
          </div>
        </div>
      )}

      <Button
        onClick={apply}
        size="sm"
        type="button"
        className="w-full h-8 text-xs font-semibold active:scale-95 transition-all mt-1"
        disabled={!dirty}
      >
        {t.apply}
      </Button>
    </div>
  );
}
