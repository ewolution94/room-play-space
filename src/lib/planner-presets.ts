import chairBaseUrl from "@/assets/chair-base.png";
import { LIVING_PRESETS } from "@/lib/presets/living";
import { KITCHEN_BATH_PRESETS } from "@/lib/presets/kitchen-bath";
import { DECOR_DINING_PRESETS } from "@/lib/presets/decor-dining";
import { OFFICE_KIDS_PRESETS } from "@/lib/presets/office-kids";
import { OUTDOOR_HOBBY_PRESETS } from "@/lib/presets/outdoor-hobby";
import { ON_THINGS_PRESETS } from "@/lib/presets/on-things";
import { MORE_MODELS_PRESETS } from "@/lib/presets/more-models";
import type { Item, Preset } from "@/types/planner";

export { PRESET_ICON } from "@/lib/presets/icons";

/** The whole catalogue, in the order it's shown (lib/presets/). */
export const PRESETS: Preset[] = [
  ...LIVING_PRESETS,
  ...KITCHEN_BATH_PRESETS,
  ...DECOR_DINING_PRESETS,
  ...OFFICE_KIDS_PRESETS,
  ...OUTDOOR_HOBBY_PRESETS,
  ...ON_THINGS_PRESETS,
  ...MORE_MODELS_PRESETS,
];

export const PRESET_BY_KEY = Object.fromEntries(PRESETS.map((p) => [p.key, p]));

export function iconUrlForItem(it: Item): string | undefined {
  if (it.icon && PRESET_BY_KEY[it.icon]) return PRESET_BY_KEY[it.icon].iconUrl;
  // legacy back-compat
  if (it.kind === "chair") return chairBaseUrl;
  return undefined;
}

/**
 * Real-world height (cm) to use for the 3D view when an item doesn't carry
 * its own explicit `height`. The catalog (`PRESETS` above) is the source of
 * truth -- covers every current preset. The switch below only exists as a
 * fallback for items that predate the `h` field (old saved rooms) or that
 * don't match a catalog key at all (custom boxes), so it intentionally
 * keeps the same defaults this function always used for those legacy keys.
 */
export function getDefaultHeight(icon?: string, kind?: string): number {
  if (icon) {
    const presetH = PRESET_BY_KEY[icon]?.h;
    if (presetH !== undefined) return presetH;
  }
  if (kind === "chair") return 80;
  if (!icon) return 75; // default custom box height
  switch (icon) {
    case "chair-office":
      return 85;
    case "armchair":
      return 80;
    case "sofa":
      return 80;
    case "bed-double":
    case "bed-single":
      return 45;
    case "desk":
    case "round-table":
      return 75;
    case "coffee-table":
      return 45;
    case "side-table":
      return 55;
    case "bookshelf":
      return 180;
    case "wardrobe":
      return 200;
    case "filing-cabinet":
      return 120;
    case "stove":
    case "sink":
      return 90;
    case "fridge":
      return 180;
    case "toilet":
      return 75;
    case "bathtub":
      return 60;
    case "plant":
      return 80;
    case "floor-lamp":
      return 160;
    case "rug":
      return 0.5; // flat on floor
    default:
      return 75;
  }
}

/**
 * The actual 3D render height for an item, accounting for Item.placedOnId
 * (see that field's own doc comment in types/planner.ts). An item riding on
 * top of another ignores its own stored `elevation` entirely and instead
 * sits at its host's current top surface (host elevation + host height) --
 * computed fresh from `allItems` on every call rather than cached/stored,
 * so resizing or moving the host keeps every item riding on it visually
 * correct with no separate sync step. Falls back to the item's own
 * elevation (or 0) if the referenced host no longer exists (e.g. a
 * mid-flight state during an undo/redo snapshot swap) or placedOnId isn't set.
 */
export function resolveEffectiveElevation(item: Item, allItems: Item[]): number {
  if (item.placedOnId) {
    const host = allItems.find((h) => h.id === item.placedOnId);
    if (host) {
      const hostHeight = host.height ?? getDefaultHeight(host.icon, host.kind);
      return (host.elevation ?? 0) + hostHeight;
    }
  }
  return item.elevation ?? 0;
}
