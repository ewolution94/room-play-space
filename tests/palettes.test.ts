import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PALETTES, PALETTE_IDS } from "@/lib/palettes";
import { SETTINGS_WORDS } from "@/components/settings/words";
import { SIDES, contrast, linear, themeVariables, variables } from "./support/colour.ts";

const TEXT = 4.5;
const SHAPE = 3;
const grounds = ["--ewo-bg", "--ewo-bg-raised", "--ewo-bg-sunk", "--stage", "--muted"];
const pairs: [string, string, number][] = [
  ...grounds.flatMap((ground): [string, string, number][] => [
    ["--ewo-fg", ground, TEXT],
    ["--ewo-fg-2", ground, TEXT],
  ]),
  ["--ewo-fg-3", "--ewo-bg", TEXT],
  ["--ewo-fg-3", "--ewo-bg-raised", TEXT],
  ["--ewo-bad", "--ewo-bg", TEXT],
  ["--ewo-bad", "--ewo-bg-raised", TEXT],
  ["--primary", "--ewo-bg", TEXT],
  ["--primary", "--ewo-bg-raised", TEXT],
  ["--primary-foreground", "--primary", TEXT],
  ["--accent-foreground", "--accent", TEXT],
  ["--ewo-fg-2", "--accent", TEXT],
  ["--primary", "--stage", SHAPE],
  ["--wall", "--stage", SHAPE],
  ["--wall", "--plain-floor", SHAPE],
  ["--scene-accent", "--scene-background", SHAPE],
];

for (const { name, palette, dark } of SIDES) {
  test(`${name}: everything can be read`, () => {
    const vars = themeVariables(palette, dark);
    for (const [ink, ground, least] of pairs) {
      const ratio = contrast(linear(vars[ink]), linear(vars[ground]));
      assert.ok(ratio >= least, `${ink} on ${ground}: ${ratio.toFixed(2)}`);
    }
  });

  test(`${name}: the browser's own bar has the page's colour`, () => {
    const page = PALETTES[palette].page[dark ? "dark" : "light"];
    assert.equal(themeVariables(palette, dark)["--ewo-bg"], page);
  });
}

test("a theme's dark side sets everything its light side does", () => {
  // Otherwise the light value would win in the dark: its selector is as strong as the dark one.
  for (const id of PALETTE_IDS.filter((id) => id !== "teal")) {
    const dark = variables(`.dark[data-palette="${id}"]`);
    for (const name of Object.keys(variables(`:root[data-palette="${id}"]`))) {
      assert.ok(name in dark, `${id}: ${name}`);
    }
  }
});

test("the script before the first paint knows the same themes", () => {
  const boot = readFileSync(new URL("../src/boot.js", import.meta.url), "utf8");
  const known = [...boot.matchAll(/^ {4}(\w+): \["(#\w{6})", "(#\w{6})"\],$/gm)].map(
    ([, id, light, dark]) => [id, { light, dark }],
  );
  assert.deepEqual(
    known,
    Object.entries(PALETTES).map(([id, { page }]) => [id, page]),
  );
});

test("every theme has its name in both languages", () => {
  for (const words of Object.values(SETTINGS_WORDS)) {
    assert.deepEqual(Object.keys(words.palettes), PALETTE_IDS);
  }
});
