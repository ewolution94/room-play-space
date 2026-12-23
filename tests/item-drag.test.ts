import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  dropItems,
  grab,
  moveItems,
  nudgeItems,
  snapMode,
  snapWay,
  turnItem,
  turnItemsByStep,
  withoutItems,
} from "@/lib/item-drag";
import { insideMarquee, marqueeBetween } from "@/lib/marquee";
import { rectCorners } from "@/lib/planner-math";
import type { Item } from "@/types/planner";

const corners = rectCorners({ x: 0, y: 0, width: 500, length: 400 });
const floor = { corners, collision: true };
const box = (id: string, x: number, y: number, more: Partial<Item> = {}): Item => ({
  id,
  name: id,
  x,
  y,
  width: 50,
  length: 50,
  color: "#888888",
  rotation: 0,
  kind: "furniture",
  ...more,
});
const at = (items: Item[], id: string) => {
  const { x, y } = items.find((i) => i.id === id)!;
  return [x, y];
};

describe("moving furniture", () => {
  test("goes the way from where it began, however many steps it takes", () => {
    const start = [box("a", 100, 100)];
    const move = grab(start, ["a"], "a");
    let items = start;
    for (let i = 1; i <= 30; i++) items = moveItems(items, move, { x: i, y: i / 3 }, floor);
    assert.deepEqual(items, moveItems(start, move, { x: 30, y: 10 }, floor));
    assert.deepEqual(at(items, "a"), [130, 110]);
  });

  test("stays on the floor", () => {
    const items = [box("a", 100, 100)];
    const moved = moveItems(items, grab(items, ["a"], "a"), { x: 9000, y: -9000 }, floor);
    assert.deepEqual(at(moved, "a"), [447, 3]);
  });

  test("slides along what's in the way, and stands still when both axes are blocked", () => {
    const items = [box("a", 100, 100), box("wall", 160, 0, { length: 400 })];
    const move = grab(items, ["a"], "a");
    assert.deepEqual(at(moveItems(items, move, { x: 30, y: 40 }, floor), "a"), [100, 140]);
    const boxedIn = [...items, box("below", 100, 155)];
    assert.equal(moveItems(boxedIn, move, { x: 30, y: 30 }, floor)[0], boxedIn[0]);
  });

  test("goes through everything with collision off", () => {
    const items = [box("a", 100, 100), box("b", 200, 100)];
    const free = { corners, collision: false };
    const move = grab(items, ["a"], "a");
    const over = moveItems(items, move, { x: 100, y: 0 }, free);
    assert.deepEqual(at(over, "a"), [200, 100]);
    assert.equal(dropItems(over, move, false), over);
    assert.deepEqual(at(dropItems(over, move, true), "a"), [100, 100], "and back with it on");
  });

  test("what stands on it comes along", () => {
    const items = [
      box("desk", 100, 100),
      box("lamp", 110, 110, { width: 10, length: 10, layer: "on-top", placedOnId: "desk" }),
      box("chair", 300, 300),
    ];
    const move = grab(items, ["desk"], "desk");
    assert.deepEqual([...move.start.keys()], ["desk", "lamp"]);
    const moved = moveItems(items, move, { x: 50, y: 0 }, floor);
    assert.deepEqual(at(moved, "lamp"), [160, 110]);
    assert.equal(moved[2], items[2], "the rest is untouched, not copied");
  });

  test("a lamp let go over a desk stands on it, and beside it on the floor", () => {
    const items = [
      box("desk", 100, 100, { height: 72 }),
      box("lamp", 300, 300, { width: 10, length: 10, layer: "on-top", elevation: 75 }),
    ];
    const move = grab(items, ["lamp"], "lamp");
    const over = moveItems(items, move, { x: -180, y: -180 }, floor);
    assert.equal(dropItems(over, move, true)[1].elevation, 72);
    assert.equal(dropItems(items, move, true)[1].elevation, 0);
  });
});

describe("snapping", () => {
  const keys = { shiftKey: false, altKey: false };

  test("Shift is the grid, Alt is free, the switch turns off the magnet only", () => {
    assert.equal(snapMode(keys, true), "magnet");
    assert.equal(snapMode(keys, false), "free");
    assert.equal(snapMode({ ...keys, altKey: true }, true), "free");
    assert.equal(snapMode({ ...keys, shiftKey: true }, false), "grid");
  });

  test("the grabbed item snaps and the others keep their distance to it", () => {
    const items = [box("a", 100, 100), box("b", 203, 250)];
    const move = grab(items, ["a", "b"], "a");
    const grid = snapWay(items, move, { x: 12.4, y: 0.7 }, corners, "grid", 1);
    assert.deepEqual([grid.x, grid.y], [10, 0]);
    const near = snapWay(items, move, { x: -92, y: 40 }, corners, "magnet", 1);
    assert.equal(near.x, -97, "to the wall's face");
    assert.equal(near.guides[0].axis, "x");
  });

  test("the pull is in pixels: zoomed in, it reaches less far", () => {
    const items = [box("a", 100, 100)];
    const move = grab(items, ["a"], "a");
    const way = { x: -92, y: 33 };
    assert.equal(snapWay(items, move, way, corners, "magnet", 1).x, -97);
    assert.equal(snapWay(items, move, way, corners, "magnet", 4).x, -92);
  });
});

describe("turning", () => {
  test("by hand: steps with Shift, a pull at right angles, or free", () => {
    const items = [box("a", 200, 200)];
    const angle = (deg: number, mode: "grid" | "magnet" | "free") =>
      turnItem(items, "a", deg, mode, floor)[0].rotation;
    assert.equal(angle(40, "grid"), 45);
    assert.equal(angle(88, "magnet"), 90);
    assert.equal(angle(88, "free"), 88);
    assert.equal(angle(-10, "free"), 350);
  });

  test("by key: 15 degrees either way, not into a neighbour", () => {
    const items = [box("a", 200, 200)];
    const ids = new Set(["a"]);
    assert.equal(turnItemsByStep(items, ids, false, floor)[0].rotation, 15);
    assert.equal(turnItemsByStep(items, ids, true, floor)[0].rotation, 345);
    const tight = [...items, box("b", 251, 200)];
    assert.equal(turnItemsByStep(tight, ids, false, floor)[0].rotation, 0);
  });
});

describe("keys and removal", () => {
  test("arrows move the selection as one, or not at all", () => {
    const items = [box("a", 100, 100), box("b", 100, 200), box("c", 151, 200)];
    const ids = new Set(["a", "b"]);
    assert.equal(nudgeItems(items, ids, { x: 10, y: 0 }, floor), items);
    const up = nudgeItems(items, ids, { x: 0, y: -10 }, floor);
    assert.deepEqual(
      [at(up, "a"), at(up, "b")],
      [
        [100, 90],
        [100, 190],
      ],
    );
  });

  test("without its desk, a lamp stays where it was, on the floor", () => {
    const items = [box("desk", 0, 0), box("lamp", 5, 5, { placedOnId: "desk", elevation: 72 })];
    const [lamp] = withoutItems(items, new Set(["desk"]));
    assert.deepEqual([lamp.id, lamp.placedOnId, lamp.elevation, lamp.x], ["lamp", undefined, 0, 5]);
  });
});

describe("the selection box", () => {
  const items = [box("a", 0, 0), box("b", 100, 0)];
  test("takes what has its middle inside, drawn in any direction", () => {
    const rect = marqueeBetween({ x: 60, y: 60 }, { x: -5, y: -5 });
    assert.deepEqual(rect, { x: -5, y: -5, w: 65, h: 65 });
    assert.deepEqual(insideMarquee(rect, items), ["a"]);
  });
  test("a click selects nothing", () => {
    const click = marqueeBetween({ x: 25, y: 25 }, { x: 25.5, y: 25 });
    assert.deepEqual(insideMarquee(click, items), []);
  });
});
