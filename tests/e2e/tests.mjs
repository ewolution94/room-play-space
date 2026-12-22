// What Planum's browser tests check: the behaviour that lives in pointer handlers and the 3D view,
// where unit tests don't reach. Run by run.mjs.

import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const FIXTURE = fileURLToPath(new URL("./fixtures/current.json", import.meta.url));
const fixture = existsSync(FIXTURE) ? JSON.parse(readFileSync(FIXTURE, "utf8")) : null;

const PHONE = {
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
  deviceScaleFactor: 2,
};
const ROOMS = "planner-single-rooms";
const HOMES = "planner-homes-v1";

// --- helpers ------------------------------------------------------------------------------------

async function until(check, what, ms = 5000) {
  const end = Date.now() + ms;
  let last;
  for (;;) {
    try {
      const value = await check();
      if (value) return value;
    } catch (error) {
      last = error;
    }
    if (Date.now() > end) throw last ?? new Error(`Timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 50));
  }
}

const stored = (page, key) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "null"), key);
const button = (page, name) => page.getByRole("button", { name, exact: true });
/** An item on the plan, by its name. */
const item = (page, name) => page.locator(".cursor-all-scroll", { hasText: name }).first();

const box = (id, name, x, y, extra = {}) => ({
  id,
  name,
  width: 60,
  length: 60,
  height: 80,
  color: "#5cbdb9",
  x,
  y,
  rotation: 0,
  kind: "furniture",
  layer: "main",
  shape: "rect",
  elevation: 0,
  ...extra,
});
const room = (extra = {}) => ({
  id: "r1",
  name: "Test room",
  width: 500,
  length: 400,
  x: 0,
  y: 0,
  rotation: 0,
  color: "#3b82f6",
  items: [],
  openings: [],
  ...extra,
});
const withRoom = (extra) => ({ storage: { [ROOMS]: JSON.stringify([room(extra)]) } });
const itemOf = async (page, id) => (await stored(page, ROOMS))[0].items.find((i) => i.id === id);

/** Opens the room and says how many pixels a centimetre is. */
async function openRoom(t, page, id = "r1") {
  await page.goto(`${t.base}/room/${id}`);
  await page.locator("#tour-canvas").waitFor();
  // This room's own first item: the server-drawn version used to show the example room first.
  const [{ items }] = await stored(page, ROOMS);
  await item(page, items[0].name).waitFor();
  await page.waitForTimeout(500);
  const text = await page.getByText(/1cm ≈/).textContent();
  return Number(/≈ ([\d.]+)px/.exec(text)[1]);
}

/** Drags in small steps, as a hand would; `keys` are held for the whole drag. */
async function drag(page, locator, dx, dy, { keys = [], at } = {}) {
  const b = await locator.boundingBox();
  const from = at ?? { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (const key of keys) await page.keyboard.down(key);
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 15 });
  await page.mouse.up();
  for (const key of keys) await page.keyboard.up(key);
  await page.waitForTimeout(400);
}

async function menu(page, name, entry) {
  await button(page, name).click();
  await page.getByRole("menuitem", { name: entry }).click();
}

/** Whether the 3D view shows a picture rather than one flat colour. */
async function drawn(page) {
  const canvas = page.locator("#tour-canvas canvas, main canvas").first();
  await canvas.waitFor({ timeout: 15000 });
  await until(async () => (await canvas.screenshot()).length > 12000, "a drawn 3D view", 15000);
  return canvas;
}

const near = (a, b, by, what) =>
  assert.ok(Math.abs(a - b) <= by, `${what}: ${a} should be within ${by} of ${b}`);

const EMPTY_HOME = [
  {
    id: "h1",
    name: "Flat",
    floors: [
      {
        id: "f1",
        name: null,
        rooms: [
          room({ id: "a", name: "Studio", width: 400, length: 300, x: 200, y: 200 }),
          room({ id: "b", name: "Bath", width: 200, length: 300, x: 800, y: 200 }),
        ],
      },
    ],
  },
];

// --- tests --------------------------------------------------------------------------------------

export const tests = {
  async "a drag moves an item, is saved, and undoes and redoes"(t) {
    const page = await t.page(withRoom({ items: [box("i1", "Crate", 100, 100)] }));
    const px = await openRoom(t, page);
    await drag(page, item(page, "Crate"), 120 * px, 80 * px, { keys: ["Alt"] });
    const moved = await itemOf(page, "i1");
    near(moved.x, 220, 2, "x");
    near(moved.y, 180, 2, "y");
    await button(page, "Undo").click();
    await until(async () => (await itemOf(page, "i1")).x === 100, "the undo");
    await item(page, "Crate").click();
    assert.equal(await button(page, "Redo").isEnabled(), true, "a click keeps Redo");
    await button(page, "Redo").click();
    await until(async () => (await itemOf(page, "i1")).x === moved.x, "the redo");
    await page.reload();
    await item(page, "Crate").waitFor();
    assert.equal((await itemOf(page, "i1")).x, moved.x);
  },

  async "an item snaps to a wall, Shift keeps the 5 cm grid, Alt is free"(t) {
    const page = await t.page(withRoom({ items: [box("i1", "Crate", 380, 250)] }));
    const px = await openRoom(t, page);
    // To 5 cm from the right wall's inner face (3 cm in): pulled in.
    await drag(page, item(page, "Crate"), 52 * px, 0);
    near((await itemOf(page, "i1")).x, 437, 0.01, "against the wall");
    await drag(page, item(page, "Crate"), -103.4 * px, -51.7 * px, { keys: ["Shift"] });
    const grid = await itemOf(page, "i1");
    assert.deepEqual([grid.x, grid.y].map(Math.round), [335, 200]);
    near(grid.x % 5, 0, 0.01, "x on the grid");
    await drag(page, item(page, "Crate"), -31.3 * px, 0, { keys: ["Alt"] });
    near((await itemOf(page, "i1")).x, grid.x - 31.3, 1, "a free move");
  },

  async "furniture stops at furniture, unless collision is off"(t) {
    const items = [box("i1", "Crate", 150, 200), box("i2", "Block", 340, 200)];
    const page = await t.page(withRoom({ items }));
    const px = await openRoom(t, page);
    await drag(page, item(page, "Crate"), 190 * px, 0, { keys: ["Alt"] });
    const blocked = await itemOf(page, "i1");
    assert.ok(
      blocked.x + 60 <= 340.01 || blocked.y + 60 <= 200.01 || blocked.y >= 259.99,
      `no overlap at ${blocked.x}, ${blocked.y}`,
    );
    await page.getByLabel("Enable Collision").uncheck();
    const start = await itemOf(page, "i1");
    await drag(page, item(page, "Crate"), (340 - start.x) * px, (200 - start.y) * px, {
      keys: ["Alt"],
    });
    near((await itemOf(page, "i1")).x, 340, 3, "on top of the block");
  },

  async "what rides on a desk moves with it, and stays visible while it's selected"(t) {
    const items = [
      box("d", "Desk", 150, 100, { width: 160, length: 80 }),
      box("l", "Lamp", 170, 120, {
        width: 30,
        length: 30,
        layer: "on-top",
        elevation: 80,
        placedOnId: "d",
      }),
    ];
    const page = await t.page(withRoom({ items }));
    const px = await openRoom(t, page);
    const desk = await item(page, "Desk").boundingBox();
    await drag(page, item(page, "Desk"), 60 * px, 90 * px, {
      keys: ["Alt"],
      at: { x: desk.x + desk.width - 20, y: desk.y + desk.height - 12 },
    });
    near((await itemOf(page, "l")).x, 230, 2, "the lamp's x");
    near((await itemOf(page, "l")).y, 210, 2, "the lamp's y");
    const lamp = await item(page, "Lamp").boundingBox();
    const onTop = await item(page, "Lamp").evaluate(
      (el, p) => el.contains(document.elementFromPoint(p.x, p.y)),
      { x: lamp.x + lamp.width / 2, y: lamp.y + lamp.height / 2 },
    );
    assert.equal(onTop, true);
  },

  async "keys and the handle: nudge, turn, copy, delete"(t) {
    const page = await t.page(withRoom({ items: [box("i1", "Crate", 200, 150, { width: 80 })] }));
    await openRoom(t, page);
    await item(page, "Crate").click();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Shift+ArrowDown");
    await until(async () => (await itemOf(page, "i1")).x === 201, "1 cm right");
    assert.equal((await itemOf(page, "i1")).y, 160);
    await page.keyboard.press("r");
    await until(async () => (await itemOf(page, "i1")).rotation === 15, "15 degrees");
    const handle = page.getByRole("button", { name: /rotate/i }).last();
    const b = await item(page, "Crate").boundingBox();
    const h = await handle.boundingBox();
    await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
    await page.mouse.down();
    // A quarter turn, close to a right angle: eased onto it.
    await page.mouse.move(b.x + b.width + 40, b.y + b.height / 2 + 2, { steps: 12 });
    await page.mouse.up();
    await until(async () => (await itemOf(page, "i1")).rotation === 90, "the quarter turn");
    await page.keyboard.press("Control+d");
    await until(async () => (await stored(page, ROOMS))[0].items.length === 2, "the copy");
    await page.keyboard.press("Delete");
    await until(async () => (await stored(page, ROOMS))[0].items.length === 1, "the delete");
  },

  async "furniture from the catalogue lands in sight of the floating panels"(t) {
    const page = await t.page(withRoom({ items: [box("i1", "Crate", 300, 300)] }));
    await openRoom(t, page);
    for (const name of ["Sofa", "Bookshelf"]) {
      await button(page, name).click();
      await page.waitForTimeout(250);
      const covered = await item(page, name).evaluate((el) => {
        const r = el.getBoundingClientRect();
        return [...document.querySelectorAll("[data-covers-plan]")].some((p) => {
          const q = p.getBoundingClientRect();
          return (
            r.left < q.right - 1 &&
            r.right > q.left + 1 &&
            r.top < q.bottom - 1 &&
            r.bottom > q.top + 1
          );
        });
      });
      assert.equal(covered, false, name);
    }
    await page.getByPlaceholder("Search items…").fill("billy");
    await button(page, "BILLY Bookcase").waitFor();
    assert.equal(await button(page, "Sofa").count(), 0);
  },

  async "the inspector floats and can be dragged anywhere, and its fields apply"(t) {
    const page = await t.page(withRoom({ items: [box("i1", "Crate", 300, 200)] }));
    await openRoom(t, page);
    const panel = page.locator('[data-covers-plan="inspector"]');
    // Once its entrance has played.
    const stage = await page.locator("#tour-canvas").boundingBox();
    await until(async () => (await panel.boundingBox()).x - stage.x > 16, "the panel in place");
    const before = await panel.boundingBox();
    await drag(page, page.getByText("Room Inspector"), 400, 60);
    const after = await panel.boundingBox();
    near(after.x - before.x, 400, 2, "the panel's x");
    near(after.y - before.y, 60, 2, "the panel's y");
    const width = panel.getByRole("textbox").first();
    await width.fill("450");
    await button(page, "Apply dimensions").click();
    await until(async () => (await stored(page, ROOMS))[0].width === 450, "the new width");
  },

  async "a door is added, dragged along its wall, and undone"(t) {
    const page = await t.page(
      withRoom({
        items: [box("i1", "Crate", 300, 200)],
        openings: [{ id: "o1", wall: "bottom", position: 300, width: 90, kind: "door" }],
      }),
    );
    const px = await openRoom(t, page);
    const doors = async () => (await stored(page, ROOMS))[0].openings;
    const door = page.locator('#tour-canvas div[style*="cursor: move"]').first();
    await drag(page, door, 40 * px, 0);
    near(Math.abs((await doors())[0].position - 300), 40, 3, "moved along the wall");
    await button(page, "Undo").click();
    await until(async () => (await doors())[0].position === 300, "the undo");
    await button(page, "Add Door / Window").click();
    await page.getByRole("dialog").getByRole("button", { name: /^Add/ }).last().click();
    await until(async () => (await doors()).length === 2, "a second door");
  },

  async "the wizard builds an L-shaped room"(t) {
    const page = await t.page();
    await page.goto(`${t.base}/dashboard`);
    await page.getByRole("button", { name: /Guided/ }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "L-Shape" }).click();
    await dialog.getByRole("button", { name: "Next" }).click();
    await dialog.getByRole("button", { name: /No slopes/ }).click();
    await dialog.getByRole("textbox").last().fill("Den");
    await dialog.getByRole("button", { name: "Create Room" }).click();
    await page.waitForURL(/\/room\//);
    const [made] = await stored(page, ROOMS);
    assert.equal(made.name, "Den");
    assert.equal(made.corners.length, 6);
  },

  async "a home: move a room, open it at once, edit it, come back"(t) {
    const page = await t.page({ storage: { [HOMES]: JSON.stringify(EMPTY_HOME) } });
    await page.goto(`${t.base}/home/h1`);
    const rooms = async () => (await stored(page, HOMES))[0].floors[0].rooms;
    const label = page.locator("svg text", { hasText: "Bath" });
    await label.waitFor();
    await page.waitForTimeout(600);
    const b = await label.boundingBox();
    const at = { x: b.x + b.width / 2, y: b.y + b.height + 12 };
    await page.mouse.click(at.x, at.y);
    assert.equal(await button(page, "Undo").isEnabled(), false, "a click isn't a step");
    await page.waitForTimeout(500);
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x, at.y + 60, { steps: 12 });
    await page.mouse.up();
    await page.mouse.dblclick(at.x, at.y + 60);
    await page.waitForURL(/\/home\/h1\/room\/b/);
    await button(page, "Sofa").waitFor();
    await page.waitForTimeout(500);
    const y = (await rooms()).find((r) => r.id === "b").y;
    assert.ok(y > 220, `moved down, ${y}`);
    await button(page, "Sofa").click();
    await until(async () => (await rooms()).find((r) => r.id === "b").items.length, "the sofa");
    await page.getByRole("link", { name: "Back to Overview" }).click();
    await page.waitForURL(/\/home\/h1$/);
    await label.waitFor();
    assert.equal((await rooms()).find((r) => r.id === "b").y, y);
    await page.getByRole("button", { name: "Add floor" }).click();
    await until(async () => (await stored(page, HOMES))[0].floors.length === 2, "the new floor");
  },

  async "rooms on a floor don't overlap"(t) {
    const page = await t.page({ storage: { [HOMES]: JSON.stringify(EMPTY_HOME) } });
    await page.goto(`${t.base}/home/h1`);
    const label = page.locator("svg text", { hasText: "Bath" });
    await label.waitFor();
    await page.waitForTimeout(600);
    const b = await label.boundingBox();
    await drag(page, label, -260, 0, { at: { x: b.x + b.width / 2, y: b.y + b.height + 12 } });
    const [a, bath] = (await stored(page, HOMES))[0].floors[0].rooms;
    assert.ok(bath.x < 800, "it moved");
    assert.ok(bath.x >= a.x + a.width - 0.5, `beside the studio, not in it: ${bath.x}`);
  },

  async "3D draws a room and a home, and goes back to 2D"(t) {
    // Small: without a GPU every pixel costs.
    const page = await t.page({ viewport: { width: 1000, height: 640 } });
    await page.goto(`${t.base}/dashboard`);
    await page.getByRole("button", { name: /fully furnished home office/ }).click();
    await page.waitForURL(/\/room\//);
    await button(page, "3D Mode").click();
    await drawn(page);
    await page.getByLabel("Show Item Labels").check();
    await page.waitForTimeout(300);
    await button(page, "2D Mode").click();
    await item(page, "Desk").waitFor();
    await page.goto(`${t.base}/dashboard`);
    await page.getByRole("button", { name: /example ground floor/ }).click();
    await page.waitForURL(/\/home\//);
    await button(page, "3D View").click();
    await drawn(page);
  },

  async "a share link opens a copy on another device"(t) {
    const page = await t.page(withRoom({ name: "Attic", items: [box("i1", "Crate", 100, 100)] }));
    await openRoom(t, page);
    await menu(page, "File", /Share link/);
    const link = await until(() => page.getByRole("dialog").getByRole("textbox").inputValue());
    const other = await t.page();
    await other.goto(link);
    await other.getByRole("heading", { name: "Attic" }).waitFor();
    assert.equal(await stored(other, ROOMS), null, "nothing saved by looking");
    await button(other, "Open as a new room").click();
    await other.waitForURL(/\/room\//);
    assert.equal((await stored(other, ROOMS))[0].items[0].name, "Crate");
  },

  async "a room's file goes out and comes back in"(t) {
    const page = await t.page(withRoom({ name: "Attic", items: [box("i1", "Crate", 100, 100)] }));
    await openRoom(t, page);
    await menu(page, "File", "Export");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page
        .getByRole("dialog")
        .getByRole("button", { name: /Download|Export/ })
        .last()
        .click(),
    ]);
    assert.match(download.suggestedFilename(), /^attic-.*\.json$/);
    const file = await download.path();
    await item(page, "Crate").click();
    await page.keyboard.press("Delete");
    await until(async () => (await stored(page, ROOMS))[0].items.length === 0, "the delete");
    await menu(page, "File", "Import");
    await page.locator("input[type=file]").setInputFiles(file);
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /Import/ })
      .last()
      .click();
    await until(async () => (await stored(page, ROOMS))[0].items.length === 1, "the import");
  },

  async "what an earlier version wrote still opens: its storage, link and home file"(t) {
    assert.ok(fixture, "fixtures/current.json is missing: run with --record on the older version");
    const page = await t.page({ storage: fixture.storage });
    await page.goto(`${t.base}/dashboard`);
    await page
      .getByRole("link", { name: /Home Office/ })
      .first()
      .waitFor();
    await page
      .getByRole("link", { name: /My Home/ })
      .last()
      .click();
    await page.locator("svg text", { hasText: "Living Room" }).waitFor();
    const before = JSON.parse(fixture.storage[HOMES]);
    await page.waitForTimeout(600);
    assert.deepEqual(await stored(page, HOMES), before, "opening it changes nothing");

    await page.goto(`${t.base}/share${fixture.shareHash}`);
    await page.getByRole("heading", { name: "Home Office" }).waitFor();
    await page.getByText("20 items").waitFor();

    const other = await t.page();
    await other.goto(`${t.base}/dashboard`);
    await other.getByRole("button", { name: /From a file/ }).click();
    await other.locator("input[type=file]").setInputFiles({
      name: "home.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ name: before[0].name, floors: before[0].floors })),
    });
    await other
      .getByRole("dialog")
      .getByRole("button", { name: /Import/ })
      .last()
      .click();
    await other.waitForURL(/\/home\//);
    assert.equal((await stored(other, HOMES))[0].floors[0].rooms.length, 7);
  },

  async "data from before homes, and the old addresses, still lead somewhere"(t) {
    const floors = [{ id: "f", name: null, rooms: [room({ id: "old", name: "Old room" })] }];
    const page = await t.page({
      storage: { "planner-multi-floors": JSON.stringify(floors), "planner-lang": "de" },
    });
    await page.goto(`${t.base}/rooms`);
    await page.waitForURL(/\/home\/[^/]+$/);
    await page.locator("svg text", { hasText: "Old room" }).waitFor();
    await page.goto(`${t.base}/rooms/old`);
    await page.waitForURL(/\/home\/[^/]+\/room\/old$/);
    await button(page, "Datei").waitFor();

    const older = await t.page({
      storage: { "planner-multi-rooms": JSON.stringify([room({ id: "oldest" })]) },
    });
    await older.goto(`${t.base}/rooms/oldest`);
    await older.waitForURL(/\/room\/oldest$/);
  },

  async "settings hold: language, theme before the first paint, quick entry"(t) {
    const page = await t.page(withRoom({ items: [box("i1", "Crate", 100, 100)] }));
    await openRoom(t, page);
    await page.goto(`${t.base}/dashboard`);
    await button(page, "Settings").click();
    await button(page, "DE").click();
    await page.getByRole("switch").last().click();
    await page.keyboard.press("Escape");
    await button(page, "Dunkelmodus aktivieren").click();
    await page.goto(`${t.base}/`, { waitUntil: "commit" });
    await page.waitForFunction(() => document.body);
    assert.equal(
      await page.evaluate(() => document.documentElement.classList.contains("dark")),
      true,
    );
    await page.waitForURL(/\/room\/r1$/);
    await button(page, "Datei").waitFor();
  },

  async "a damaged room and a full storage cost nothing else"(t) {
    const good = room({ items: [box("i1", "Crate", 200, 150)] });
    const page = await t.page({
      storage: { [ROOMS]: JSON.stringify([{ id: "bad", name: "Bad" }, good]) },
    });
    await page.goto(`${t.base}/dashboard`);
    await page.getByText("One saved entry can't be opened").waitFor();
    await page
      .getByRole("link", { name: /Test room/ })
      .last()
      .click();
    await item(page, "Crate").waitFor();
    await page.waitForTimeout(500);
    await page.evaluate(() => {
      window.setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = () => {
        throw new DOMException("full", "QuotaExceededError");
      };
    });
    await item(page, "Crate").click();
    await page.keyboard.press("ArrowRight");
    await page.getByText("Not saved").waitFor();
    await item(page, "Crate").waitFor();
    await page.evaluate(() => (Storage.prototype.setItem = window.setItem));
    await page.keyboard.press("ArrowRight");
    await page.getByText("Not saved").waitFor({ state: "detached" });
    const saved = await stored(page, ROOMS);
    assert.deepEqual(saved.map((r) => r.id).sort(), ["bad", "r1"]);
    assert.equal(saved.find((r) => r.id === "r1").items[0].x, 202);
  },

  async "the blueprint is there for printing"(t) {
    const page = await t.page(withRoom({ items: [box("i1", "Crate", 100, 100)] }));
    await openRoom(t, page);
    await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
    await page.emulateMedia({ media: "print" });
    await page.getByText("60 × 60 × 80").waitFor();
    assert.equal(await button(page, "Undo").isVisible(), false);
  },

  async "a phone looks but doesn't edit, and 3D follows a turn"(t) {
    const page = await t.page({ ...PHONE, ...withRoom({ items: [box("i1", "Crate", 100, 100)] }) });
    await page.goto(`${t.base}/dashboard`);
    const wide = () => page.evaluate(() => document.documentElement.scrollWidth);
    assert.equal(await wide(), 390);
    await page.getByRole("button", { name: /Guided/ }).tap();
    await page.getByText("Not available on mobile").waitFor();
    await page.goto(`${t.base}/room/r1`);
    await item(page, "Crate").waitFor();
    assert.equal(await wide(), 390);
    assert.equal(await page.locator('[data-covers-plan="inspector"]').count(), 0);
    await page.setViewportSize({ width: 844, height: 390 });
    await button(page, "3D Mode").tap();
    const canvas = await drawn(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await until(async () => (await canvas.boundingBox()).height > 600, "3D filling the phone");
  },

  async "an address that doesn't exist says so"(t) {
    const page = await t.page();
    const response = await page.goto(`${t.base}/nowhere`);
    assert.equal(response.status(), 404);
    await page.getByText("Page not found").waitFor();
    // The browser logs the 404 itself.
    t.problems.length = 0;
    await page.getByRole("link", { name: "Go home" }).click();
    await page.waitForURL(/\/dashboard$/);
  },

  async "after one visit it opens offline, 3D included"(t) {
    const page = await t.page(withRoom({ items: [box("i1", "Crate", 100, 100)] }));
    await page.goto(`${t.base}/dashboard`);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await until(
      () =>
        page.evaluate(async () => {
          const shell = await (await caches.open("planum-shell-v1")).match("/precache.json");
          return !!shell && !!navigator.serviceWorker.controller;
        }),
      "the offline copy",
      20000,
    );
    await page.context().setOffline(true);
    await page.goto(`${t.base}/room/r1`);
    await item(page, "Crate").waitFor();
    await button(page, "3D Mode").click();
    await drawn(page);
    await page.goto(`${t.base}/`);
    await page.waitForURL(/\/dashboard$/);
    // Census's beacon and the worker's own update check can't get out; the app doesn't mind.
    const left = t.problems.filter(
      (p) => !/#418|404|ERR_INTERNET_DISCONNECTED|ERR_FAILED|Failed to fetch/.test(p),
    );
    t.problems.length = 0;
    assert.deepEqual(left, []);
  },
};

/** Writes the fixture above from the app as it is: an example room and home, and a share link. */
export async function record(t) {
  const page = await t.page();
  await page.goto(`${t.base}/dashboard`);
  await page.getByRole("button", { name: /example ground floor/ }).click();
  await page.waitForURL(/\/home\//);
  await page.waitForTimeout(800);
  await page.goto(`${t.base}/dashboard`);
  await page.getByRole("button", { name: /fully furnished home office/ }).click();
  await page.waitForURL(/\/room\//);
  await page.waitForTimeout(800);
  await menu(page, "File", /Share link/);
  const link = await until(() => page.getByRole("dialog").getByRole("textbox").inputValue());
  const storage = await page.evaluate(() =>
    Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith("planner-"))),
  );
  const recorded = { shareHash: new URL(link).hash, storage };
  writeFileSync(FIXTURE, JSON.stringify(recorded, null, 1) + "\n");
}
