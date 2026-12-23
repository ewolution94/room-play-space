/**
 * The colour themes. Their colours are in src/styles.css (Teal) and src/themes.css (the others); this
 * is what the rest has to know before or without the styles.
 *
 * `swatch` is the light side's accent, for the settings. `page` is --background as hex, for theme-color:
 * the browser chrome around the page and, installed to a home screen, the status bar. src/boot.js
 * repeats `page`; tests/palettes.test.ts keeps all of them the same.
 */
export const PALETTES = {
  teal: { swatch: "#0b7480", page: { light: "#ffffff", dark: "#0b1120" } },
  blueprint: { swatch: "#1b56ca", page: { light: "#f9fbff", dark: "#0e2248" } },
  clay: { swatch: "#a74728", page: { light: "#fefaf8", dark: "#1a1009" } },
  forest: { swatch: "#226837", page: { light: "#f9fcf9", dark: "#0b160d" } },
  berry: { swatch: "#a52365", page: { light: "#fdfafc", dark: "#1a0e15" } },
  graphite: { swatch: "#252728", page: { light: "#fbfbfb", dark: "#121314" } },
} as const;

export type Palette = keyof typeof PALETTES;
export const PALETTE_IDS = Object.keys(PALETTES) as Palette[];
export const DEFAULT_PALETTE: Palette = "teal";

export const isPalette = (value: unknown): value is Palette =>
  typeof value === "string" && Object.hasOwn(PALETTES, value);
