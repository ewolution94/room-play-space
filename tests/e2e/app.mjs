// What Folio's runner needs to know about Planum (folio/e2e/README.md): the checks every app gets.
// From development/:  node folio/e2e/run.mjs room-play-space [--grep words]
// Dragging, undo, the 3D view and the phone viewer are in tests.mjs beside it, Planum's own from before.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/** What a visitor of the version before had on the device. */
const { storage: SAVED, shareHash } = JSON.parse(
  readFileSync(new URL("./fixtures/current.json", import.meta.url), "utf8"),
);
const home = JSON.parse(SAVED["planner-homes-v1"])[0];
const single = JSON.parse(SAVED["planner-single-rooms"])[0];
const without = Object.fromEntries(
  Object.entries(SAVED).filter(([key]) => !["planner-settings-v1", "planner-theme"].includes(key)),
);

export default {
  langKey: "planner-lang",
  seed: without,
  // The Mac's own graphics: in software the first page takes seconds to let go.
  chromiumArgs: ["--use-angle=metal"],
  start: { env: () => ({ PLANUM_CENSUS: "" }) },
  align: ["header > div", "main"],
  pages: [
    { name: "dashboard", path: "/dashboard", ready: "h1, h2" },
    { name: "home", align: "an editor over the whole screen", path: `/home/${home.id}`, ready: "#tour-canvas, main" },
    { name: "room", align: "an editor over the whole screen", path: `/room/${single.id}`, ready: "#tour-canvas, main" },
    { name: "shared plan", align: "the plan fills the screen", path: `/share${shareHash}`, ready: "h1" },
  ],
  storage: [
    {
      key: "planner-homes-v1",
      value: [home, { ...home, id: "second", name: "Second" }],
      id: (h) => h?.id,
      precious: true,
    },
    {
      key: "planner-single-rooms",
      value: [single, { ...single, id: "second", name: "Second" }],
      id: (r) => r?.id,
      precious: true,
    },
    { key: "planner-settings-v1", value: JSON.parse(SAVED["planner-settings-v1"]) },
    {
      key: "planner-inspector-groups-v1",
      value: JSON.parse(SAVED["planner-inspector-groups-v1"]),
      page: "room",
    },
    {
      key: "planner-active-floor-by-home-v1",
      value: JSON.parse(SAVED["planner-active-floor-by-home-v1"]),
      page: "home",
    },
    {
      key: "planner-custom-catalog-v1",
      value: [{ id: "c1", name: "Shelf", width: 80, length: 30, height: 200, color: "#5cbdb9" }],
      page: "room",
    },
    { key: "planner-palette", value: "forest" },
    { key: "planner-theme", value: "dark" },
  ],
  // The editor's panels lie over the plan, movable and closable: the names under them aren't cut.
  layoutSkip: [".item-name"],
  sheets: [
    {
      name: "settings",
      opener: (page) => page.getByRole("button", { name: /^(Settings|Einstellungen)$/ }).first(),
    },
  ],

  tests: {
    "the home's list of rooms works by keyboard": async (t) => {
      const page = await t.page(t.DESK);
      await page.goto(`${t.base}/home/${home.id}`);
      const room = page.getByRole("button", { name: /^Kitchen/ }).last();
      await room.focus();
      await page.keyboard.press("Enter");
      await t.until(
        async () => (await room.getAttribute("aria-pressed")) === "true",
        "the kitchen to be picked",
      );
      await page.keyboard.press(" ");
      await t.until(
        async () => (await room.getAttribute("aria-pressed")) === "false",
        "the kitchen to be let go",
      );
    },
    "on an upright tablet the inspector and the view options are open one at a time": async (t) => {
      const page = await t.page({ viewport: { width: 768, height: 1024 } });
      const options = page.getByRole("button", { name: "View Options" });
      const [grid, inspector] = [
        page.getByRole("checkbox", { name: "Show Grid Lines" }),
        page.locator("[data-stage-overlay][data-covers-plan=inspector]"),
      ];
      const apart = async () => {
        await page.waitForTimeout(500); // the folding
        const [a, b] = [
          await inspector.boundingBox(),
          await page.locator('[data-covers-plan=""]', { has: grid }).boundingBox(),
        ];
        assert.ok(
          a.x + a.width <= b.x || b.x + b.width <= a.x || a.y >= b.y + b.height,
          JSON.stringify([a, b]),
        );
      };
      await page.goto(`${t.base}/room/${single.id}`);
      await inspector.waitFor();
      const tall = (await inspector.boundingBox()).height;
      assert.equal(await grid.isVisible(), false);
      await options.click();
      await grid.waitFor();
      await t.until(
        async () => (await inspector.boundingBox()).height < tall / 2,
        "the inspector folded",
      );
      await apart();
      await inspector
        .getByRole("button", { name: /Expand|Unfold|Collapse|Fold/ })
        .first()
        .click();
      await t.until(async () => !(await grid.isVisible()), "the options folded");
      // With room for both, both stay as they were.
      await page.setViewportSize({ width: 1280, height: 900 });
      await grid.waitFor();
      await apart();
    },
    "the editor's bar is one line on an upright tablet, the catalogue's tabs stand apart": async (
      t,
    ) => {
      const page = await t.page({
        lang: "de",
        viewport: { width: 768, height: 1024 },
        storage: { "planner-settings-v1": '{"lang":"de"}' },
      });
      await page.goto(`${t.base}/room/${single.id}`);
      await page.getByRole("tab", { name: "Hauptmöbel" }).waitFor();
      assert.ok((await page.locator("header").first().boundingBox()).height < 72);
      const tabs = await page
        .getByRole("tab", { name: /^(Hauptmöbel|Unterlagen|Aufsätze|Wand)$/ })
        .evaluateAll((all) =>
          all.map((el) => {
            const words = document.createRange();
            words.selectNodeContents(el);
            const { left, right } = words.getBoundingClientRect();
            return [left, right];
          }),
        );
      assert.equal(tabs.length, 4);
      for (let i = 1; i < 4; i++) assert.ok(tabs[i][0] - tabs[i - 1][1] >= 3, JSON.stringify(tabs));
    },
  },
};
