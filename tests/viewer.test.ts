import { test } from "node:test";
import assert from "node:assert/strict";
import { zoomTo } from "@/lib/pinch";
import { itemAt } from "@/lib/plan-hit";
import type { Item } from "@/types/planner";

const item = (id: string, patch: Partial<Item>): Item => ({
  id,
  name: id,
  x: 0,
  y: 0,
  width: 100,
  length: 50,
  rotation: 0,
  color: "#336699",
  kind: "furniture",
  ...patch,
});

test("zooming keeps the spot under the fingers under them", () => {
  const view = { scale: 2, x: 30, y: -10 };
  const under = (v: typeof view, s: { x: number; y: number }) => [
    (s.x - v.x) / v.scale,
    (s.y - v.y) / v.scale,
  ];
  const from = { x: 200, y: 120 };
  const to = { x: 260, y: 90 };
  assert.deepEqual(under(zoomTo(view, 5, from), from), under(view, from));
  assert.deepEqual(under(zoomTo(view, 0.5, from, to), to), under(view, from));
});

test("a tap finds the topmost item, also a turned one", () => {
  const desk = item("desk", {});
  const lamp = item("lamp", { x: 40, y: 10, width: 10, length: 10, layer: "on-top" });
  const rug = item("rug", { x: -50, y: -50, width: 300, length: 300, layer: "under" });
  const all = [lamp, desk, rug];
  assert.equal(itemAt(all, { x: 45, y: 15 }, 5)?.id, "lamp");
  assert.equal(itemAt(all, { x: 90, y: 40 }, 0)?.id, "desk");
  assert.equal(itemAt(all, { x: 200, y: 200 }, 5)?.id, "rug");
  // Turned by 90 degrees the desk reaches from y = -25 to 75.
  const turned = item("desk", { rotation: 90 });
  assert.equal(itemAt([turned], { x: 50, y: 70 }, 0)?.id, "desk");
  assert.equal(itemAt([turned], { x: 95, y: 25 }, 0), null);
});

test("a finger beside something small still means it; far off means nothing", () => {
  const lamp = item("lamp", { width: 10, length: 10 });
  assert.equal(itemAt([lamp], { x: 18, y: 5 }, 10)?.id, "lamp");
  assert.equal(itemAt([lamp], { x: 40, y: 5 }, 10), null);
});
