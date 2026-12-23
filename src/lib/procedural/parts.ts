/**
 * Low-poly procedural furniture shapes for presets that have no matching
 * Kenney kit model (see Preset.kitModel in types/planner.ts and the mapping
 * in planner-presets.ts -- roughly 70 of ~130 presets have a real .glb;
 * these generators fill in a meaningful chunk of the rest so the 3D view
 * doesn't fall back to a plain flat box for every recognizable piece of
 * furniture).
 *
 * Each generator is a pure function: given the item's actual current
 * width/height/length (cm -- NOT the preset default, so it reshapes live as
 * the user drags the inspector sliders, same as the plain box fallback
 * already does) plus a small params bag, it returns a flat list of
 * primitive parts (box/cylinder/cone/sphere) in a local coordinate frame:
 * x in [-w/2, w/2], z in [-l/2, l/2], y in [0, h] -- exactly the same
 * footprint-centered, floor-based frame src/scene/items.ts already positions
 * the plain box fallback in, so a procedural group drops in at the exact
 * same outerGroup position/rotation math the kit-model path uses.
 *
 * Every part is rendered with the preset's own base color (via
 * src/scene/colors.ts's lighten/darken helpers and the same
 * material/roughness treatment getMaterialParams already applies to the
 * box path), offset per-part by `colorOffset` -- this is what keeps these
 * shapes visually in the same family as both the flat boxes and the
 * Kenney models (simple, low-detail primitives; no per-part custom
 * colors; same lighting response) rather than introducing a clashing
 * third visual style.
 */

export type ProceduralPartShape = "box" | "cylinder" | "cone" | "sphere";

export interface ProceduralPart {
  shape: ProceduralPartShape;
  /** Center position, cm, relative to the item's own footprint center/floor. */
  x: number;
  y: number;
  z: number;
  /**
   * Full extent along each axis, cm. For "box" this is the literal
   * width/height/depth. For "cylinder"/"cone"/"sphere" these are applied as
   * a non-uniform scale on a unit primitive (diameter along x, height along
   * y, diameter along z) -- an elliptical cross-section is fine, exactly
   * like the existing circle-shaped box-fallback path in src/scene/items.ts.
   */
  sx: number;
  sy: number;
  sz: number;
  /**
   * -1..1: darkens (negative) or lightens (positive) this part relative to
   * the item's own base color, so accent details (drawer lines, an inset
   * panel, a firebox opening, a lamp shade) read as visually distinct
   * without every preset needing a second explicit color. Omitted/0 uses
   * the base color as-is.
   */
  colorOffset?: number;
}

export interface Dimensions3D {
  w: number;
  h: number;
  l: number;
}

export type Params = Record<string, number | boolean | string>;
export type ProceduralGenerator = (dims: Dimensions3D, params: Params) => ProceduralPart[];

export function num(params: Params, key: string, fallback: number): number {
  const v = params[key];
  return typeof v === "number" ? v : fallback;
}
export function bool(params: Params, key: string, fallback = false): boolean {
  const v = params[key];
  return typeof v === "boolean" ? v : fallback;
}
export function str(params: Params, key: string, fallback: string): string {
  const v = params[key];
  return typeof v === "string" ? v : fallback;
}
