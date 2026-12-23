import { test } from "node:test";
import assert from "node:assert/strict";
import { PRESETS } from "@/lib/planner-presets";
import {
  SIDES,
  contrast,
  fromLab,
  linear,
  themeVariables,
  toLab,
  variables,
  type Rgb,
} from "./support/colour.ts";

// Reads the strengths from the styles and mixes as the browser does, so a change there that makes a
// name unreadable on some item of the catalogue fails here.
const sides = [
  ...SIDES.map(({ name, palette, dark }) => ({ name, vars: themeVariables(palette, dark) })),
  { name: "on paper", vars: variables(".on-paper") },
];

for (const { name, vars } of sides) {
  test(`${name}: a name is readable on every colour of the catalogue`, () => {
    const tint = parseFloat(vars["--item-tint"]) / 100;
    const paper = toLab(linear(vars["--item-paper"]));
    const ink = linear(vars["--item-ink"]);
    const catalogue = new Set(PRESETS.map((p) => p.color));
    // Picked by hand, the darkest and brightest there are: the halo around a name does the rest.
    const picked = ["#000000", "#ffffff", "#ffff00"];
    for (const colour of [...catalogue, ...picked]) {
      const own = toLab(linear(colour));
      const fill = fromLab(own.map((v, i) => v * tint + paper[i] * (1 - tint)) as Rgb);
      const ratio = contrast(ink, fill);
      assert.ok(ratio >= (catalogue.has(colour) ? 4.5 : 3), `${colour}: ${ratio.toFixed(2)}`);
    }
  });
}
