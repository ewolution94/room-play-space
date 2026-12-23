import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { clearFrame, type Rect } from "@/lib/canvas-layout";
import { collidesWithOthers, nearestFreeSpot } from "@/lib/planner-math";
import type { Item } from "@/types/planner";

const STAGE = { w: 1072, h: 740 };
const INSPECTOR: Rect = { x: 16, y: 80, w: 288, h: 490 };
const OPTIONS: Rect = { x: 850, y: 56, w: 208, h: 270 };

describe("clearFrame", () => {
  const touches = (panels: Rect[], content: { w: number; h: number }) => {
    const f = clearFrame(STAGE, panels, content);
    const [w, h] = [content.w * f.scale, content.h * f.scale];
    const [x, y] = [f.cx - w / 2, f.cy - h / 2];
    assert.ok(x >= 0 && y >= 0 && x + w <= STAGE.w && y + h <= STAGE.h, "on the stage");
    return panels.some((p) => x < p.x + p.w && x + w > p.x && y < p.y + p.h && y + h > p.y);
  };

  test("a plan of any shape opens clear of the panels", () => {
    for (const content of [
      { w: 500, h: 400 },
      { w: 200, h: 900 },
      { w: 1200, h: 300 },
      { w: 2000, h: 1500 },
    ]) {
      assert.equal(touches([INSPECTOR], content), false);
      assert.equal(touches([INSPECTOR, OPTIONS], content), false);
    }
  });

  test("with nothing in the way it fills the stage above the controls", () => {
    const f = clearFrame(STAGE, [], { w: 100, h: 100 });
    assert.equal(f.cx, STAGE.w / 2);
    assert.ok(f.scale > 6);
  });

  test("on a stage the panel nearly fills, the plan takes the middle", () => {
    const f = clearFrame({ w: 330, h: 600 }, [{ x: 16, y: 40, w: 288, h: 490 }], {
      w: 400,
      h: 400,
    });
    assert.deepEqual([f.cx, f.cy], [165, 300]);
    assert.ok(f.scale > 0.5);
  });
});

describe("nearestFreeSpot", () => {
  const item = (patch: Partial<Item>): Item => ({
    id: "new",
    name: "Box",
    width: 60,
    length: 60,
    color: "#336699",
    kind: "furniture",
    x: 0,
    y: 0,
    rotation: 0,
    ...patch,
  });
  const corners = [
    { x: 0, y: 0 },
    { x: 500, y: 0 },
    { x: 500, y: 400 },
    { x: 0, y: 400 },
  ];
  const other = item({ id: "there", x: 200, y: 150 });

  test("a free spot is taken as it is", () => {
    assert.deepEqual(nearestFreeSpot(item({}), { x: 50, y: 60 }, [other], corners), {
      x: 50,
      y: 60,
    });
  });

  test("on top of something it lands beside it, touching", () => {
    const spot = nearestFreeSpot(item({}), { x: 215, y: 150 }, [other], corners)!;
    assert.equal(collidesWithOthers(item(spot), [other]), false);
    assert.ok(spot.x >= 259 && spot.x < 262, `${spot.x}`);
  });

  test("it stays in the room, and a full room has no spot", () => {
    const spot = nearestFreeSpot(item({}), { x: 900, y: -50 }, [other], corners)!;
    assert.ok(spot.x + 60 <= 500 && spot.y >= 0);
    const wall = item({ id: "full", width: 500, length: 400 });
    assert.equal(nearestFreeSpot(item({}), { x: 100, y: 100 }, [wall], corners), null);
    assert.ok(nearestFreeSpot(item({}), { x: 100, y: 100 }, [wall], corners, false));
  });
});
