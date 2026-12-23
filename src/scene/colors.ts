import { DEFAULT_WALL_COLOR } from "@/lib/material-compare";

/** A wall nobody painted. */
export const UNPAINTED_WALL = "#fbfcfd";

/** What the colour theme sets in 3D: --scene-* in src/styles.css and src/themes.css. */
export interface SceneColors {
  background: string;
  gridMiddle: string;
  grid: string;
  /** The outline around what's selected. */
  accent: string;
}

const known = new Map<string, SceneColors>();

/**
 * The colours of a theme, read from the page, which has to be in it already (hooks/use-theme.ts puts
 * it there before anything draws again). The same theme always gives the same object.
 */
export function sceneColors(palette: string, isDark: boolean): SceneColors {
  const key = `${palette} ${isDark}`;
  let colors = known.get(key);
  if (!colors) known.set(key, (colors = readSceneColors()));
  return colors;
}

function readSceneColors(): SceneColors {
  const style = getComputedStyle(document.documentElement);
  const read = (name: string) => style.getPropertyValue(name).trim();
  return {
    background: read("--scene-background"),
    gridMiddle: read("--scene-grid-middle"),
    grid: read("--scene-grid"),
    accent: read("--scene-accent"),
  };
}

export const wallColor3d = (color: string | undefined) =>
  !color || color.toLowerCase() === DEFAULT_WALL_COLOR ? UNPAINTED_WALL : color;

function parseColor(hex: string): { r: number; g: number; b: number } {
  let cleanHex = hex.replace("#", "");
  if (cleanHex.length === 3) {
    cleanHex = cleanHex[0] + cleanHex[0] + cleanHex[1] + cleanHex[1] + cleanHex[2] + cleanHex[2];
  }
  const num = parseInt(cleanHex, 16) || 0;
  return {
    r: num >> 16,
    g: (num >> 8) & 0x00ff,
    b: num & 0x0000ff,
  };
}

export function darkenColor(hex: string, percent: number): string {
  const { r, g, b } = parseColor(hex);
  const factor = 1 - percent;
  const R = Math.round(r * factor);
  const G = Math.round(g * factor);
  const B = Math.round(b * factor);
  return `#${((1 << 24) + (R << 16) + (G << 8) + B).toString(16).slice(1)}`;
}

export function lightenColor(hex: string, percent: number): string {
  const { r, g, b } = parseColor(hex);
  const R = Math.round(r + (255 - r) * percent);
  const G = Math.round(g + (255 - g) * percent);
  const B = Math.round(b + (255 - b) * percent);
  return `#${((1 << 24) + (R << 16) + (G << 8) + B).toString(16).slice(1)}`;
}

/** Towards black (negative) or white (positive) by |offset| (0..1). */
export function shadeColor(hex: string, offset: number): string {
  if (offset === 0) return hex;
  return offset < 0 ? darkenColor(hex, -offset) : lightenColor(hex, offset);
}
