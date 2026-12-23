import { getDefaultHeight } from "@/lib/planner-presets";
import type { Item, ItemLayer, ItemShape, Lang, Preset } from "@/types/planner";

/** About a desk's height: where a lamp or a laptop starts, until it's put down on something. */
const ON_TOP_ELEVATION = 75;
/** Eye height: where a picture, a sconce or a mirror hangs. Nothing underneath changes it later. */
export const WALL_MOUNT_ELEVATION = 150;

const elevationOf = (layer: ItemLayer) =>
  layer === "on-top" ? ON_TOP_ELEVATION : layer === "wall" ? WALL_MOUNT_ELEVATION : 0;

/** A catalogue entry as a piece of furniture, not yet anywhere. */
export function itemFromPreset(preset: Preset, lang: Lang): Item {
  const layer = preset.layer ?? "main";
  return {
    id: crypto.randomUUID(),
    name: lang === "de" ? preset.nameDe : preset.nameEn,
    width: preset.w,
    length: preset.l,
    // Its own, not looked up later by `icon`: an IKEA product or a My Catalog entry shares its icon
    // with a generic preset of another height.
    height: preset.h,
    color: preset.color,
    x: 10,
    y: 10,
    rotation: 0,
    kind: preset.iconUrl && preset.key === "chair-office" ? "chair" : "furniture",
    icon: preset.key,
    layer,
    shape: preset.shape ?? "rect",
    // For the same reason: the size its 3D model is judged against.
    catalogDims: { w: preset.w, h: preset.h ?? getDefaultHeight(preset.key), l: preset.l },
    elevation: preset.elevation ?? elevationOf(layer),
  };
}

export interface CustomItem {
  name: string;
  width: number;
  length: number;
  color: string;
  layer: ItemLayer;
  shape: ItemShape;
}

/** A piece described by hand. */
export const itemFromForm = (form: CustomItem): Item => ({
  ...form,
  name: form.name.trim(),
  id: crypto.randomUUID(),
  x: 10,
  y: 10,
  rotation: 0,
  kind: "furniture",
  elevation: elevationOf(form.layer),
});
