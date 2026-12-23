import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PALETTE_IDS, type Palette } from "@/lib/palettes";

// The app's colours as the browser works them out, for the tests that hold their contrast.

export type Rgb = [number, number, number];

const css = ["styles", "themes"]
  .map((file) => readFileSync(new URL(`../../src/${file}.css`, import.meta.url), "utf8"))
  .join("\n");

/** The variables one block sets, by its selector. */
export function variables(selector: string): Record<string, string> {
  const vars: Record<string, string> = {};
  for (let at = css.indexOf(`\n${selector} {`); at >= 0;) {
    const end = css.indexOf("\n}", at);
    for (const [, name, value] of css.slice(at, end).matchAll(/(--[\w-]+): ([^;]+);/g)) {
      vars[name] = value;
    }
    at = css.indexOf(`\n${selector} {`, end);
  }
  assert.ok(Object.keys(vars).length > 0, selector);
  return vars;
}

/** What a theme's variables come to on the page: its own block over the default's. */
export function themeVariables(palette: Palette, dark: boolean): Record<string, string> {
  const own = palette === "teal" ? "" : `[data-palette="${palette}"]`;
  return {
    ...variables(":root"),
    ...(own && variables(`:root${own}`)),
    ...(dark && variables(".dark")),
    ...(dark && own && variables(`.dark${own}`)),
  };
}

export const SIDES = PALETTE_IDS.flatMap((palette) =>
  [false, true].map((dark) => ({ palette, dark, name: `${palette}, ${dark ? "dark" : "light"}` })),
);

export const linear = (hex: string): Rgb =>
  [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
export const toLab = ([r, g, b]: Rgb): Rgb => {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
};
export const fromLab = ([L, a, b]: Rgb): Rgb => {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((c) => Math.min(1, Math.max(0, c))) as Rgb;
};
export const luminance = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
export const contrast = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
