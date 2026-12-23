import { test } from "node:test";
import assert from "node:assert/strict";
import { itemLabel } from "@/lib/item-label";
import type { Item } from "@/types/planner";

const item = (patch: Partial<Item>): Item => ({
  id: "a",
  name: "Sofa",
  x: 0,
  y: 0,
  width: 200,
  length: 90,
  rotation: 0,
  color: "#336699",
  kind: "Sofa",
  ...patch,
});

test("a name and its size where there is room", () => {
  const label = itemLabel(item({}), 1, [], true);
  assert.equal(label?.size, true);
  assert.equal(label?.low, false);
  assert.equal(itemLabel(item({}), 1, [], false)?.size, false);
});

test("a name that would be cut is left out", () => {
  assert.equal(itemLabel(item({ width: 20, length: 20 }), 1, [], true), null);
  assert.equal(itemLabel(item({ name: "Wardrobe", width: 45 }), 1, [], true), null);
});

test("a quarter turn swaps the sides the text has", () => {
  const label = itemLabel(item({ rotation: 90 }), 1, [], true);
  assert.deepEqual([label?.width, label?.height], [90, 200]);
});

test("something standing on the middle moves the name down, or away", () => {
  const plant = item({
    id: "b",
    name: "Plant",
    layer: "on-top",
    width: 30,
    length: 30,
    x: 85,
    y: 30,
  });
  const table = item({});
  assert.equal(itemLabel(table, 1, [table, plant], true)?.low, true);
  const tray = { ...plant, y: 20, length: 65 };
  assert.equal(itemLabel(table, 1, [table, tray], true), null);
  const lampBelow = { ...plant, id: "c", y: 68, length: 20 };
  assert.equal(itemLabel(table, 1, [table, plant, lampBelow], true), null, "the edge is taken too");
  const rug = { ...plant, layer: "under" as const };
  assert.equal(itemLabel(table, 1, [table, rug], true)?.low, false);
});
