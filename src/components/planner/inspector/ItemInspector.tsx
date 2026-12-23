import {
  ArrowUp,
  BookmarkPlus,
  Copy,
  Palette,
  RotateCw,
  Ruler,
  Sliders,
  Trash2,
  Wand2,
} from "lucide-react";
import { ColourSwatches } from "@/components/planner/inspector/ColourSwatches";
import { LabeledField, MeasureField } from "@/components/planner/inspector/LabeledField";
import { InspectorGroup } from "@/components/planner/sidebar/InspectorGroup";
import { Button } from "@/components/ui/button";
import { HoverTooltip } from "@/components/ui/hover-tooltip";
import { Input } from "@/components/ui/input";
import { useDraft } from "@/hooks/use-draft";
import { useInspectorGroups } from "@/hooks/use-inspector-groups";
import type { RoomPlanner } from "@/hooks/use-room-planner";
import { PRESET_BY_KEY, getDefaultHeight, resolveEffectiveElevation } from "@/lib/planner-presets";
import { SWATCHES } from "@/lib/swatches";
import type { CatalogSaveDraft, Item } from "@/types/planner";

/** One piece of furniture. */
export function ItemInspector({
  planner,
  item,
  openSaveDialog,
}: {
  planner: RoomPlanner;
  item: Item;
  openSaveDialog: (draft: CatalogSaveDraft) => void;
}) {
  const { t, lang, items, updateItem, removeItem, duplicateSelected } = planner;
  const de = lang === "de";
  const { isOpen: isGroupOpen, toggle: toggleGroup } = useInspectorGroups();
  const height = item.height ?? getDefaultHeight(item.icon, item.kind);
  // Standing on something, it's as high as that is.
  const elevation = resolveEffectiveElevation(item, items);
  const { draft, type, dirty } = useDraft(item.id, {
    width: String(item.width),
    length: String(item.length),
    height: String(height),
    elevation: String(elevation),
    rotation: String(item.rotation),
  });
  const apply = () => {
    const width = parseFloat(draft.width);
    const length = parseFloat(draft.length);
    const h = parseFloat(draft.height);
    const lift = parseFloat(draft.elevation);
    const rotation = parseFloat(draft.rotation);
    updateItem(item.id, {
      ...(width > 0 && { width }),
      ...(length > 0 && { length }),
      ...(h >= 0 && { height: h }),
      ...(!isNaN(lift) && { elevation: lift }),
      ...(!isNaN(rotation) && { rotation: ((rotation % 360) + 360) % 360 }),
    });
  };
  // The colour its 3D model comes in, when it has been given another: easy to forget, so it says so.
  const preset = item.icon ? PRESET_BY_KEY[item.icon] : undefined;
  const modelColor =
    preset?.kitModel && item.color.toLowerCase() !== preset.color.toLowerCase()
      ? preset.color
      : null;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <div className="relative flex items-center rounded-md border border-input bg-background focus-within:ring-1 focus-within:ring-ring focus-within:border-primary transition-all flex-1">
          <span className="pl-2 text-muted-foreground">
            <Sliders className="h-3.5 w-3.5" />
          </span>
          <Input
            value={item.name}
            onChange={(e) => updateItem(item.id, { name: e.target.value })}
            className="border-0 focus-visible:ring-0 focus-visible:ring-offset-0 pl-1.5 h-8 text-xs font-medium w-full bg-transparent"
          />
        </div>
        <div className="flex gap-1 shrink-0">
          <HoverTooltip content={t.duplicate}>
            <Button
              aria-label={t.duplicate}
              variant="outline"
              size="icon"
              className="h-8 w-8 hover:bg-accent active:scale-95 transition-all"
              onClick={duplicateSelected}
            >
              <Copy className="h-3.5 w-3.5" />
            </Button>
          </HoverTooltip>
          <HoverTooltip content={de ? "In meinem Katalog speichern" : "Save to My Catalog"}>
            <Button
              aria-label={de ? "In meinem Katalog speichern" : "Save to My Catalog"}
              variant="outline"
              size="icon"
              className="h-8 w-8 hover:bg-primary/10 hover:text-primary active:scale-95 transition-all"
              onClick={() =>
                openSaveDialog({
                  name: item.name,
                  w: item.width,
                  l: item.length,
                  h: height,
                  elevation,
                  color: item.color,
                  sourceKey: item.icon,
                  layer: item.layer,
                  shape: item.shape,
                })
              }
            >
              <BookmarkPlus className="h-3.5 w-3.5" />
            </Button>
          </HoverTooltip>
          <HoverTooltip content={de ? "Löschen" : "Delete"}>
            <Button
              aria-label={de ? "Löschen" : "Delete"}
              variant="outline"
              size="icon"
              className="h-8 w-8 text-destructive hover:bg-destructive/10 hover:text-destructive active:scale-95 transition-all"
              onClick={() => removeItem(item.id)}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </HoverTooltip>
        </div>
      </div>
      <InspectorGroup
        title={de ? "Farbe & Finish" : "Color & Finish"}
        icon={<Palette className="h-3 w-3" />}
        open={isGroupOpen("itemColor")}
        onToggle={() => toggleGroup("itemColor")}
        summary={
          <span className="flex items-center gap-1">
            {modelColor && <span className="h-1.5 w-1.5 rounded-full bg-primary" title="tinted" />}
            <span
              className="h-3 w-3 rounded-full border border-border/50"
              style={{ backgroundColor: item.color }}
            />
          </span>
        }
      >
        <div className={modelColor ? "space-y-2.5" : "space-y-1.5"}>
          {modelColor && (
            <div className="flex items-center justify-between gap-2 rounded-md border border-primary/40 bg-primary/10 px-2.5 py-2">
              <span className="flex items-center gap-2 text-[11px] font-medium text-primary leading-tight">
                <Wand2 className="h-3.5 w-3.5 shrink-0" />
                {de ? "3D-Modellfarbe wurde überschrieben" : "3D model color overridden"}
              </span>
              <HoverTooltip content={`Original: ${modelColor}`}>
                <button
                  type="button"
                  onClick={() => updateItem(item.id, { color: modelColor })}
                  className="shrink-0 cursor-pointer rounded-md bg-primary px-2 py-1 text-xs font-semibold text-primary-foreground hover:bg-primary/90 active:scale-95 transition-all disabled:opacity-40 disabled:pointer-events-none disabled:cursor-not-allowed"
                >
                  {de ? "Zurücksetzen" : "Reset"}
                </button>
              </HoverTooltip>
            </div>
          )}
          <ColourSwatches
            lang={lang}
            pickerLabel={t.color}
            swatches={SWATCHES}
            value={item.color}
            onPick={(color) => updateItem(item.id, { color })}
          />
        </div>
      </InspectorGroup>
      <InspectorGroup
        title={de ? "Maße & Position" : "Dimensions & Position"}
        icon={<Ruler className="h-3 w-3" />}
        open={isGroupOpen("itemSize")}
        onToggle={() => toggleGroup("itemSize")}
        summary={
          <span className="text-xs tabular-nums text-muted-foreground">
            {Math.round(Number(draft.length) || 0)}×{Math.round(Number(draft.width) || 0)}×
            {Math.round(Number(draft.height) || 0)}
          </span>
        }
      >
        <div className="space-y-1.5">
          <div className="grid grid-cols-2 gap-2">
            <LabeledField
              label={t.width}
              value={draft.width}
              onChange={type("width")}
              onEnter={apply}
            />
            <LabeledField
              label={t.length}
              value={draft.length}
              onChange={type("length")}
              onEnter={apply}
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <LabeledField
              label={t.height}
              value={draft.height}
              onChange={type("height")}
              onEnter={apply}
            />
            <div className="space-y-1">
              <span className="text-xs text-muted-foreground">{t.elevation}</span>
              <HoverTooltip
                content={
                  item.placedOnId
                    ? de
                      ? "Wird automatisch aus der Höhe des Objekts darunter berechnet"
                      : "Automatically derived from the item it's placed on"
                    : ""
                }
              >
                <MeasureField
                  label={t.elevation}
                  value={draft.elevation}
                  onChange={type("elevation")}
                  onEnter={apply}
                  icon={<ArrowUp className="h-3.5 w-3.5" />}
                  disabled={!!item.placedOnId}
                />
              </HoverTooltip>
            </div>
          </div>
          <div className="space-y-1">
            <span className="text-xs text-muted-foreground">
              {de ? "Auf anderem Objekt platzieren" : "Place on top of"}
            </span>
            <select
              value={item.placedOnId ?? ""}
              onChange={(e) => {
                const hostId = e.target.value || undefined;
                updateItem(item.id, {
                  placedOnId: hostId,
                  ...(hostId ? {} : { elevation: 0 }),
                });
              }}
              className="w-full h-8 rounded-md border border-input bg-background px-2 text-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring focus-visible:border-primary transition-all disabled:opacity-50"
            >
              <option value="">{de ? "Keins (auf dem Boden)" : "None (on the floor)"}</option>
              {items
                .filter((i) => i.id !== item.id && i.placedOnId !== item.id)
                .map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
            </select>
          </div>
        </div>
      </InspectorGroup>
      <InspectorGroup
        title={de ? "Drehung" : "Rotation"}
        icon={<RotateCw className="h-3 w-3" />}
        open={isGroupOpen("itemRotation")}
        onToggle={() => toggleGroup("itemRotation")}
        summary={
          <span className="text-xs tabular-nums text-muted-foreground">
            {Math.round(Number(draft.rotation) || 0)}°
          </span>
        }
      >
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <MeasureField
              label={t.rotation}
              value={draft.rotation}
              onChange={type("rotation")}
              onEnter={apply}
              icon={<RotateCw className="h-3.5 w-3.5" />}
              unit="°"
              className="flex-1"
            />
            <div className="flex gap-1 shrink-0">
              {[-45, 45, 90].map((deg) => (
                <Button
                  key={deg}
                  variant="outline"
                  size="sm"
                  type="button"
                  className="h-8 px-2 text-xs font-semibold active:scale-95 transition-all"
                  onClick={() => {
                    const newRotation = (((item.rotation + deg) % 360) + 360) % 360;
                    updateItem(item.id, { rotation: newRotation });
                  }}
                >
                  {deg > 0 ? `+${deg}` : deg}°
                </Button>
              ))}
            </div>
          </div>
        </div>
      </InspectorGroup>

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
