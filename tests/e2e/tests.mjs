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
/** An item on the plan, by its name: from its tooltip, as a name that doesn't fit isn't drawn. */
const item = (page, name) => page.locator(`.cursor-all-scroll[title^="${name}: "]`).first();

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
  return Number(await page.locator("#tour-canvas").getAttribute("data-px-per-cm"));
}

/** Drags in small steps, as a hand would; `keys` are held for the whole drag. */
async function drag(page, locator, dx, dy, { keys = [], at } = {}) {
  const b = at ? null : await locator.boundingBox();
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

const TWO_FLOORS = [
  {
    ...EMPTY_HOME[0],
    floors: [
      {
        id: "f1",
        name: null,
        rooms: [
          { ...EMPTY_HOME[0].floors[0].rooms[0], items: [box("i1", "Crate", 100, 100)] },
          { ...EMPTY_HOME[0].floors[0].rooms[1], x: 600 },
        ],
      },
      { id: "f2", name: null, rooms: [room({ id: "c", name: "Attic", x: 200, y: 200 })] },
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
    await page.mouse.move(b.x + b.width + 40, b.y + b.height / 2 - 1, { steps: 12 });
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

  async "a room and a home open with nothing lying on them"(t) {
    const covered = (page, plan) =>
      page.evaluate((selector) => {
        const boxes = [...document.querySelectorAll(selector)].map((e) =>
          e.getBoundingClientRect(),
        );
        const r = {
          left: Math.min(...boxes.map((b) => b.left)),
          right: Math.max(...boxes.map((b) => b.right)),
          top: Math.min(...boxes.map((b) => b.top)),
          bottom: Math.max(...boxes.map((b) => b.bottom)),
        };
        return [...document.querySelectorAll("[data-covers-plan]")]
          .map((p) => p.getBoundingClientRect())
          .filter((q) => q.width > 0)
          .filter(
            (q) => r.left < q.right && r.right > q.left && r.top < q.bottom && r.bottom > q.top,
          ).length;
      }, plan);
    // Crates in the corners stand for the room.
    const items = [box("a", "Crate", 5, 5), box("b", "Chest", 435, 335)];
    const page = await t.page(withRoom({ items }));
    await openRoom(t, page);
    assert.equal(await covered(page, ".cursor-all-scroll"), 0, "room");

    const home = await t.page({ storage: fixture.storage });
    await home.goto(`${t.base}/dashboard`);
    await home
      .getByRole("link", { name: /My Home/ })
      .first()
      .click();
    await home.locator("svg text", { hasText: "Living Room" }).waitFor();
    await home.waitForTimeout(500);
    assert.equal(await covered(home, "#home-stage .cursor-all-scroll"), 0, "home");
  },

  async "furniture is dragged from the catalogue to its spot"(t) {
    const page = await t.page(withRoom({ items: [box("i1", "Crate", 220, 170)] }));
    const px = await openRoom(t, page);
    const tile = button(page, "Office chair");
    const b = await tile.boundingBox();
    const crate = await item(page, "Crate").boundingBox();
    const items = async () => (await stored(page, ROOMS))[0].items;
    const from = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    const to = { x: crate.x + crate.width / 2 + 120 * px, y: crate.y + crate.height / 2 + 90 * px };
    const pull = async (x, y, { drop = true } = {}) => {
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(x, y, { steps: 12 });
      if (drop) await page.mouse.up();
      await page.waitForTimeout(400);
    };
    await pull(to.x, to.y);
    const [, chair] = await items();
    near(chair.x + chair.width / 2, 250 + 120, 4, "where it was let go, across");
    near(chair.y + chair.length / 2, 200 + 90, 4, "where it was let go, down");
    await button(page, "Undo").click();
    await until(async () => (await items()).length === 1, "one undo to take it back");

    // On top of the crate: it lands beside it, touching.
    await pull(crate.x + crate.width / 2 + 10 * px, crate.y + crate.height / 2);
    const [, beside] = await items();
    const gap = Math.max(
      beside.x - 280,
      220 - (beside.x + beside.width),
      beside.y - 230,
      170 - (beside.y + beside.length),
    );
    assert.ok(gap >= -0.1 && gap < 1.5, `beside the crate, ${gap} cm off`);

    // Escape, and letting go outside the plan, add nothing; nor does letting go on the tile.
    await pull(to.x, to.y, { drop: false });
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await pull(from.x + 40, from.y + 20);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 30, from.y);
    await page.mouse.move(from.x, from.y);
    await page.mouse.up();
    await page.waitForTimeout(400);
    assert.equal((await items()).length, 2);
  },

  async "the header says where you are, and names are changed there"(t) {
    const page = await t.page({ storage: fixture.storage });
    await page.goto(`${t.base}/dashboard`);
    await page
      .getByRole("link", { name: /My Home/ })
      .first()
      .click();
    const heading = page.getByRole("heading", { level: 1 });
    const rename = async (name) => {
      await heading.getByRole("button").click();
      await page.getByRole("textbox", { name: "New name" }).fill(name);
      await page.keyboard.press("Enter");
      await until(async () => (await heading.textContent()) === name, `the name ${name}`);
    };
    await rename("Beach house");
    const home = (await stored(page, HOMES)).find((h) => h.name === "Beach house");
    const kitchen = home.floors[0].rooms.find((r) => r.name === "Kitchen");
    await page.goto(`${t.base}/home/${home.id}/room/${kitchen.id}`);
    await page.getByRole("link", { name: "Beach house" }).waitFor();
    await rename("Galley");
    await page.getByRole("link", { name: "Beach house" }).click();
    await page.locator("svg text", { hasText: "Galley" }).waitFor();
    await page.getByRole("link", { name: "Your plans" }).click();
    await page.getByRole("link", { name: /Beach house/ }).waitFor();
  },

  async "the dashboard shows your plans, and renames and deletes them"(t) {
    const page = await t.page({ storage: fixture.storage });
    await page.goto(`${t.base}/dashboard`);
    const cards = page.getByRole("main").getByRole("listitem");
    await cards.first().locator("svg svg").first().waitFor();
    const before = await cards.count();
    await page.getByRole("button", { name: /More for My Home/ }).click();
    await page.getByRole("menuitem", { name: "Rename" }).click();
    await page.getByRole("textbox", { name: "New name" }).fill("Attic flat");
    await page.keyboard.press("Enter");
    await until(async () => (await stored(page, HOMES))[0].name === "Attic flat", "the new name");
    await page.getByRole("button", { name: "More for Attic flat" }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await button(page, "Delete").click();
    await until(async () => (await stored(page, HOMES)).length === 0, "the delete");
    // The closing dialog hides the page from assistive tech for a moment, and from this too.
    await until(async () => (await cards.count()) === before - 1, "the other plan to stay");
  },

  async "the inspector floats and can be dragged anywhere, and its fields apply"(t) {
    const page = await t.page(withRoom({ items: [box("i1", "Crate", 300, 200)] }));
    await openRoom(t, page);
    const panel = page.locator('[data-covers-plan="inspector"]');
    // Once its entrance has played.
    const stage = await page.locator("#tour-canvas").boundingBox();
    await until(async () => (await panel.boundingBox()).x - stage.x > 16, "the panel in place");
    const before = await panel.boundingBox();
    await drag(page, page.getByText("Room Details"), 400, 60);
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
    await page.getByRole("link", { name: "Back to the home" }).click();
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
    await button(page, "3D").click();
    await drawn(page);
    await page.getByLabel("Show Item Labels").check();
    await page.waitForTimeout(300);
    await button(page, "2D").click();
    await item(page, "Desk").waitFor();
    await page.goto(`${t.base}/dashboard`);
    await button(page, "New").click();
    await page.getByRole("menuitem", { name: /example ground floor/ }).click();
    await page.waitForURL(/\/home\//);
    await button(page, "3D").click();
    await drawn(page);
  },

  async "3D rests while nothing moves, and draws again when something does"(t) {
    const page = await t.page({
      viewport: { width: 1000, height: 640 },
      ...withRoom({ width: 300, length: 300, items: [box("i1", "Crate", 100, 100)] }),
    });
    await page.addInitScript(() => {
      window.draws = 0;
      const { drawElements } = WebGL2RenderingContext.prototype;
      WebGL2RenderingContext.prototype.drawElements = function (...args) {
        window.draws++;
        return drawElements.apply(this, args);
      };
    });
    await openRoom(t, page);
    await button(page, "3D").click();
    await drawn(page);
    const draws = () => page.evaluate(() => window.draws);
    const rests = (what) =>
      until(
        async () => {
          const before = await draws();
          await page.waitForTimeout(700);
          return (await draws()) === before;
        },
        what,
        30000,
      );
    const wakes = async (what, act) => {
      await rests(`rest before ${what}`);
      const before = await draws();
      await act();
      await until(async () => (await draws()) > before, `a new picture for ${what}`);
    };
    const canvas = page.locator("#tour-canvas canvas");
    await rests("rest after opening");
    const first = await canvas.screenshot();
    await wakes("the sun", () => page.locator('input[type="range"][max="360"]').fill("200"));
    // The slider would keep the arrows for itself.
    await page.evaluate(() => document.activeElement?.blur());
    await wakes("the keys", () => page.keyboard.press("ArrowUp"));
    await wakes("an option", () => page.getByLabel("Show Ceiling").check());
    await rests("rest at the end");
    assert.ok(!first.equals(await canvas.screenshot()), "and it looks different");
  },

  async "a box selects furniture and rooms, and the wheel is the panel's over the panel"(t) {
    const items = [box("i1", "Crate", 220, 100), box("i2", "Trunk", 220, 240)];
    const page = await t.page(withRoom({ items }));
    const px = await openRoom(t, page);
    const a = await item(page, "Crate").boundingBox();
    const at = { x: a.x - 20 * px, y: a.y - 20 * px };
    await drag(page, null, 110 * px, 230 * px, { keys: ["Control"], at });
    // Ctrl went down after the press, so that only moved the view.
    const b = await item(page, "Crate").boundingBox();
    near(b.x - a.x, 110 * px, 2, "the view moved");
    await page.keyboard.down("Control");
    await drag(page, null, 110 * px, 230 * px, { at: { x: b.x - 20 * px, y: b.y - 20 * px } });
    await page.keyboard.up("Control");
    await page.getByText("Multiple Selection").waitFor();

    const home = await t.page({ storage: { [HOMES]: JSON.stringify(EMPTY_HOME) } });
    await home.goto(`${t.base}/home/h1`);
    const card = home.locator("#home-stage .cursor-all-scroll").first();
    await card.click();
    const zoom = home.getByRole("button", { name: "View Options" });
    const before = await zoom.textContent();
    await home.locator("#home-stage .w-72").hover();
    await home.mouse.wheel(0, 100);
    await home.waitForTimeout(200);
    assert.equal(await zoom.textContent(), before);
    await card.hover();
    await home.mouse.wheel(0, 100);
    await until(async () => (await zoom.textContent()) !== before, "the plan zoomed");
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

  async "a whole home goes by link, to look at and to keep"(t) {
    const page = await t.page({ storage: { [HOMES]: JSON.stringify(TWO_FLOORS) } });
    await page.goto(`${t.base}/home/h1`);
    await menu(page, "File", /Share link/);
    const link = await until(() => page.getByRole("dialog").getByRole("textbox").inputValue());
    // On a phone, which only looks.
    const phone = await t.page(PHONE);
    await phone.goto(link);
    await phone.getByRole("heading", { name: "Flat" }).waitFor();
    await phone.getByText("2 floors · 3 rooms").waitFor();
    const viewer = phone.locator("[data-viewer]");
    await viewer.getByText("Studio").first().tap();
    await button(phone, "Open").tap();
    await phone.getByRole("heading", { name: "Flat › Studio" }).waitFor();
    await viewer.getByText("Crate").first().waitFor();
    await button(phone, "All rooms").tap();
    await phone.getByLabel("Floor").selectOption({ index: 1 });
    await viewer.getByText("Attic").first().waitFor();
    assert.equal(await stored(phone, HOMES), null, "nothing saved by looking");
    await button(phone, "Open as a new home").tap();
    await phone.waitForURL(/\/home\//);
    const [kept] = await stored(phone, HOMES);
    assert.deepEqual(
      [kept.name, kept.floors.map((f) => f.rooms.map((r) => r.name))],
      ["Flat", [["Studio", "Bath"], ["Attic"]]],
    );
    assert.notEqual(kept.id, "h1");
  },

  async "everything goes into one backup and comes back, and nothing is overwritten"(t) {
    const page = await t.page({
      storage: {
        [HOMES]: JSON.stringify(TWO_FLOORS),
        [ROOMS]: JSON.stringify([room({ items: [box("i1", "Crate", 100, 100)] })]),
      },
    });
    await page.goto(`${t.base}/dashboard`);
    await button(page, "Settings").click();
    await page.getByRole("tab", { name: "Your data" }).click();
    await page.getByText("No backup yet").waitFor();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      button(page, "Download").click(),
    ]);
    const file = await download.path();
    assert.match(download.suggestedFilename(), /^planum-backup-.*\.json$/);
    await page.getByText(/Last backup/).waitFor();

    const restore = async (p) => {
      const dialog = p.getByRole("dialog");
      await dialog.locator('input[type="file"]').setInputFiles(file);
      await dialog.getByText("1 home · 1 single room").waitFor();
      return dialog;
    };
    // A new browser: from the empty dashboard.
    const other = await t.page();
    await other.goto(`${t.base}/dashboard`);
    await button(other, "Restore a backup").click();
    await (await restore(other)).getByRole("button", { name: "Restore", exact: true }).click();
    await other.getByRole("link", { name: /Flat/ }).first().waitFor();
    assert.deepEqual(await stored(other, HOMES), await stored(page, HOMES));

    // Here nothing has changed, so there's nothing to add; then a room does.
    await button(page, "Choose file…").click();
    const dialog = await restore(page);
    await dialog.getByText("Everything in it is here already.").waitFor();
    assert.equal(
      await dialog.getByRole("button", { name: "Restore", exact: true }).isDisabled(),
      true,
    );
    await page.evaluate((key) => {
      const rooms = JSON.parse(localStorage.getItem(key));
      rooms[0].items = [];
      localStorage.setItem(key, JSON.stringify(rooms));
    }, ROOMS);
    await dialog.locator('input[type="file"]').setInputFiles(file);
    await dialog.getByText(/1 plan has changed here since/).waitFor();
    await dialog.getByRole("button", { name: "Restore", exact: true }).click();
    await page.getByText("Test room (Copy)").waitFor();
    assert.deepEqual(
      (await stored(page, ROOMS)).map((r) => [r.name, r.items.length]),
      [
        ["Test room", 0],
        ["Test room (Copy)", 1],
      ],
    );
  },

  async "a plan is copied on the dashboard, and the copy is its own"(t) {
    const page = await t.page({ storage: { [HOMES]: JSON.stringify(TWO_FLOORS) } });
    await page.goto(`${t.base}/dashboard`);
    await button(page, "More for Flat").click();
    await page.getByRole("menuitem", { name: "Duplicate" }).click();
    await page.getByRole("link", { name: /Flat \(Copy\)/ }).click();
    await page.waitForURL(/\/home\//);
    await page.locator("#home-stage .cursor-all-scroll").first().click();
    await page.keyboard.press("Shift+ArrowLeft");
    const [first, copy] = await until(async () => {
      const homes = await stored(page, HOMES);
      return homes[1].floors[0].rooms[0].x === 190 && homes;
    });
    assert.equal(first.floors[0].rooms[0].x, 200);
    assert.notEqual(copy.floors[0].rooms[0].id, first.floors[0].rooms[0].id);
  },

  async "the bar at the bottom centre: ruler, 2D or 3D, and the keys"(t) {
    const page = await t.page({
      viewport: { width: 1000, height: 640 },
      ...withRoom({ items: [box("i1", "Crate", 100, 100)] }),
    });
    await openRoom(t, page);
    await page.getByPlaceholder("Search items…").fill("sofa");
    const offCentre = async () => {
      const stage = await page.locator("#tour-canvas").boundingBox();
      const [first, last] = await Promise.all(
        ["Ruler", "Keyboard and mouse"].map((name) => button(page, name).boundingBox()),
      );
      return (first.x + last.x + last.width) / 2 - (stage.x + stage.width / 2);
    };
    near(await offCentre(), 0, 2, "centred in 2D");
    // Turning the ruler on doesn't push the switch around.
    const spot = await button(page, "3D").boundingBox();
    await button(page, "Ruler").click();
    await page.getByText("Click two points to measure").waitFor();
    assert.deepEqual(await button(page, "3D").boundingBox(), spot);
    await button(page, "Ruler").click();
    await button(page, "3D").click();
    await drawn(page);
    near(await offCentre(), 0, 2, "centred in 3D");
    assert.equal(await button(page, "Ruler").isDisabled(), true);
    assert.equal(await page.locator("#tour-sidebar").isVisible(), false);
    await page.keyboard.press("?");
    await page.getByRole("dialog").getByText("Look around").waitFor();
    await page.keyboard.press("Escape");
    await button(page, "2D").click();
    assert.equal(await page.getByPlaceholder("Search items…").inputValue(), "sofa");
    await button(page, "Keyboard and mouse").click();
    await page.getByRole("dialog").getByText("Turn by 15°").waitFor();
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
    await page.getByRole("radio", { name: "Dark", exact: true }).click();
    await page.locator("ewo-switch", { hasText: "Quick entry" }).click();
    await page.getByRole("radio", { name: "Deutsch", exact: true }).click();
    await page.keyboard.press("Escape");
    await page.goto(`${t.base}/`, { waitUntil: "commit" });
    await page.waitForFunction(() => document.body);
    assert.equal(
      await page.evaluate(() => document.documentElement.classList.contains("dark")),
      true,
    );
    await page.waitForURL(/\/room\/r1$/);
    await button(page, "Datei").waitFor();
  },

  async "a colour theme: picked in the settings, there before the first paint, in 3D too"(t) {
    // Small: without a GPU every pixel of the 3D view costs.
    const page = await t.page({
      viewport: { width: 1000, height: 640 },
      ...withRoom({ items: [box("i1", "Crate", 100, 100)] }),
    });
    await openRoom(t, page);
    const colour = (name) =>
      page.evaluate(
        (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim(),
        name,
      );
    const look = () =>
      page.evaluate(() => [
        document.documentElement.dataset.palette,
        document.querySelector("meta[name=theme-color]").content,
      ]);
    assert.deepEqual(await look(), ["teal", "#ffffff"]);
    await button(page, "Settings").click();
    // The second pick comes before the page has followed the first: both count.
    await page.getByRole("radio", { name: "Blueprint", exact: true }).click();
    await page.getByRole("radio", { name: "Dark", exact: true }).click();
    await until(async () => (await look())[1] === "#0e2248", "the dark blueprint");
    assert.equal(await colour("--ewo-bg"), "#0e2248");
    await page.keyboard.press("Escape");

    await page.reload({ waitUntil: "commit" });
    await page.waitForFunction(() => document.body);
    assert.deepEqual(await look(), ["blueprint", "#0e2248"]);
    await item(page, "Crate").waitFor();

    // A corner of the 3D view, away from the room: the theme's own background.
    await page.getByRole("button", { name: "3D", exact: true }).click();
    const canvas = await drawn(page);
    const corner = async () => {
      const png = (await canvas.screenshot()).toString("base64");
      return page.evaluate(async (png) => {
        const image = new Image();
        image.src = `data:image/png;base64,${png}`;
        await image.decode();
        const c = Object.assign(document.createElement("canvas"), { width: 1, height: 1 });
        const ctx = c.getContext("2d");
        // Averaged over a patch at the left edge: grid lines cross it.
        ctx.drawImage(image, 4, image.height / 3, 60, 60, 0, 0, 1, 1);
        return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
      }, png);
    };
    const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 12);
    await until(async () => near(await corner(), [0x12, 0x29, 0x55]), "a blue background in 3D");

    // While 3D is open it follows a change.
    await button(page, "Settings").click();
    await page.getByRole("radio", { name: "Clay", exact: true }).click();
    await until(async () => (await look())[0] === "clay", "clay");
    await page.keyboard.press("Escape");
    await until(async () => near(await corner(), [0x23, 0x16, 0x0e]), "a brown background in 3D");
  },

  async "keys pressed in the settings stay there"(t) {
    const page = await t.page(withRoom({ items: [box("i1", "Crate", 100, 100)] }));
    await openRoom(t, page);
    await item(page, "Crate").click();
    const spot = await item(page, "Crate").boundingBox();
    await button(page, "Settings").click();
    await page.getByRole("radio", { name: "Clay", exact: true }).click();
    await page.keyboard.press("ArrowRight");
    await page.getByRole("radio", { name: "Forest", exact: true, checked: true }).waitFor();
    await page.keyboard.press("Delete");
    await page.keyboard.press("Escape");
    // Closed once the focus is back on the button: until then the keys are still the sheet's.
    await until(
      () => page.evaluate(() => document.activeElement?.getAttribute("aria-label") === "Settings"),
      "the settings to close",
    );
    assert.deepEqual(await item(page, "Crate").boundingBox(), spot);
    // And the plan has them back.
    await page.keyboard.press("Delete");
    await until(async () => (await item(page, "Crate").count()) === 0, "the crate to go");
  },

  async "view options are remembered, and the settings show the same ones"(t) {
    const page = await t.page(withRoom({ items: [box("i1", "Crate", 100, 100)] }));
    await openRoom(t, page);
    const flooring = page.getByRole("checkbox", { name: "Show Flooring" });
    await flooring.uncheck();
    await page.reload();
    await flooring.waitFor();
    assert.equal(await flooring.isChecked(), false);
    await button(page, "Settings").click();
    await page.getByRole("tab", { name: "Plan" }).click();
    await page.locator("[data-section=plan] ewo-switch", { hasText: "Flooring" }).click();
    await page.keyboard.press("Escape");
    await until(() => flooring.isChecked(), "the canvas to follow the settings");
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

  async "the tour is offered, walks through the editor and gives the view back"(t) {
    // Small: the tour ends in 3D, and without a GPU every pixel costs.
    const viewport = { width: 1100, height: 680 };
    const page = await t.page({
      viewport,
      ...withRoom({ items: [box("i1", "Crate", 100, 100)] }),
    });
    // The runner marks it as seen for every other test.
    await page.addInitScript(() => localStorage.removeItem("planner-tour-v1-done"));
    await openRoom(t, page);
    await button(page, "Show me").click();
    const ring = page.locator("ewo-tour .ring");
    const lit = (selector) =>
      until(
        async () => {
          const a = await ring.boundingBox();
          const b = await page.locator(selector).boundingBox();
          return a && b && Math.abs(a.x + 6 - b.x) < 2 && Math.abs(a.width - 12 - b.width) < 2;
        },
        `the light on ${selector}`,
        25000,
      );
    await page.getByRole("heading", { name: "Welcome to PLANUM" }).waitFor();
    await button(page, "Next").click();
    await lit("#tour-catalog");
    await page.keyboard.press("ArrowRight");
    await lit("#tour-canvas");
    assert.equal((await itemOf(page, "i1")).x, 100, "the arrows walk the tour, not the furniture");
    for (const stop of ["#tour-inspector", "#tour-ruler", "#tour-3d-toggle", "#tour-3d-controls"]) {
      await button(page, "Next").click();
      await lit(stop);
    }
    await button(page, "Done").click();
    await item(page, "Crate").waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem("planner-tour-v1-done")), "1");
  },

  async "printing leaves the dark screen dark, and a tooltip comes with its arrow"(t) {
    const page = await t.page({
      ...withRoom({ items: [box("i1", "Crate", 100, 100)] }),
      colorScheme: "dark",
    });
    await openRoom(t, page);
    const dark = () => page.evaluate(() => document.documentElement.classList.contains("dark"));
    assert.equal(await dark(), true);
    // What a browser does around its print dialog.
    await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
    await page.emulateMedia({ colorScheme: "light" });
    await page.waitForTimeout(100);
    assert.equal(await dark(), true, "while the dialog is open");
    await page.emulateMedia({ colorScheme: "dark" });
    await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
    await page.waitForTimeout(600);
    assert.equal(await dark(), true, "after it");
    await page.emulateMedia({ colorScheme: "light" });
    await until(async () => !(await dark()), "the system's real change");

    await button(page, "Settings").hover();
    const tip = page.locator("[data-radix-popper-content-wrapper] > div").first();
    await tip.waitFor();
    assert.equal(await tip.evaluate((el) => getComputedStyle(el).overflow), "visible");
  },

  async "a phone looks but doesn't edit, and 3D follows a turn"(t) {
    const page = await t.page({
      ...PHONE,
      ...withRoom({ items: [box("i1", "Crate", 100, 100, { width: 80 })] }),
    });
    await page.goto(`${t.base}/dashboard`);
    const wide = () => page.evaluate(() => document.documentElement.scrollWidth);
    assert.equal(await wide(), 390);
    await button(page, "New").tap();
    await page.getByRole("menuitem", { name: /Guided/ }).tap();
    await page.getByText("Not available on mobile").waitFor();
    await page.goto(`${t.base}/room/r1`);
    // The viewer: a tap says what it is, the list picks too, nothing moves.
    const viewer = page.locator("[data-viewer]");
    await viewer.getByText("Crate").first().waitFor();
    await page.waitForTimeout(300);
    assert.equal(await wide(), 390);
    const crate = async () => await viewer.locator("svg rect").first().boundingBox();
    const b = await crate();
    const middle = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    await page.touchscreen.tap(middle.x, middle.y);
    await page.getByRole("status").getByText("80 × 60 × 80 cm").waitFor();
    await button(page, "Close").tap();
    await button(page, "1 item").tap();
    await page.getByRole("dialog").getByRole("button", { name: /Crate/ }).tap();
    await page.getByRole("status").getByText("Crate").waitFor();
    await button(page, "Close").tap();
    // Pinched out around the crate, twice in a row: it grows and stays under the fingers.
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, ...points) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: points.map(([x, y], id) => ({ x, y, id })),
      });
    const { x, y } = middle;
    for (let again = 0; again < 2; again++) {
      const before = await crate();
      await touch("touchStart", [x - 30, y]);
      await touch("touchStart", [x - 30, y], [x + 30, y]);
      for (let i = 1; i <= 6; i++)
        await touch("touchMove", [x - 30 - i * 4, y], [x + 30 + i * 4, y]);
      await touch("touchEnd", [x - 54, y]);
      await touch("touchMove", [x - 30, y + 60]);
      await touch("touchEnd");
      await page.waitForTimeout(150);
      const after = await crate();
      near(after.width / before.width, 1.8, 0.15, "zoom");
      near(after.x + after.width / 2, x, 6, "under the fingers");
    }
    assert.equal((await itemOf(page, "i1")).x, 100);

    // 3D upright, and after a turn.
    await button(page, "3D").tap();
    const canvas = await drawn(page);
    assert.ok((await canvas.boundingBox()).height > 600, "3D filling the phone");
    await page.setViewportSize({ width: 844, height: 390 });
    await until(async () => (await canvas.boundingBox()).height < 390, "3D following the turn");
  },

  async "a phone goes through a home, room by room"(t) {
    const page = await t.page({ ...PHONE, storage: fixture.storage });
    await page.goto(`${t.base}/dashboard`);
    await page
      .getByRole("link", { name: /My Home/ })
      .first()
      .tap();
    const label = page.locator("[data-viewer] svg text", { hasText: "Living Room" });
    await label.waitFor();
    await page.waitForTimeout(300);
    const b = await label.boundingBox();
    await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
    await button(page, "Open").tap();
    await page.waitForURL(/\/room\//);
    await page
      .locator("[data-viewer]")
      .getByText(/items$/)
      .waitFor();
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
    await button(page, "3D").click();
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
  await button(page, "New").click();
  await page.getByRole("menuitem", { name: /fully furnished home office/ }).click();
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
