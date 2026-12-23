import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { arrowWay, undoKey } from "@/lib/keys";
import { FLOOR_W, patchRoomLayout } from "@/lib/multi-room-actions";
import { grabRooms, moveRooms, nudgeRooms } from "@/lib/room-drag";
import type { RoomLayout } from "@/types/planner";

const room = (id: string, x: number, y: number, more: Partial<RoomLayout> = {}): RoomLayout => ({
  id,
  name: id,
  x,
  y,
  width: 300,
  length: 300,
  rotation: 0,
  color: "#ccc",
  items: [],
  openings: [],
  ...more,
});
const spots = (rooms: RoomLayout[]) => rooms.map((r) => [Math.round(r.x), Math.round(r.y)]);

describe("moving rooms", () => {
  test("a long step into a neighbour ends against it", () => {
    const rooms = [room("a", 0, 0), room("b", 500, 0)];
    const { rooms: moved } = moveRooms(rooms, grabRooms(rooms, ["a"]), { x: 450, y: 0 }, true);
    assert.ok(Math.abs(moved[0].x - 200.5) < 0.01);
    assert.equal(moved[0].y, 0);
  });

  test("stays on the floor, and goes anywhere with collision off", () => {
    const rooms = [room("a", 0, 0), room("b", 500, 0)];
    const move = grabRooms(rooms, ["a"]);
    assert.deepEqual(spots(moveRooms(rooms, move, { x: 500, y: -50 }, false).rooms)[0], [500, 0]);
    const far = moveRooms(rooms, move, { x: 99999, y: 0 }, false).rooms;
    assert.equal(far[0].x, FLOOR_W - 300);
  });

  test("says which room couldn't move, and leaves the rooms as they were", () => {
    const rooms = [room("a", 0, 0), room("b", 299.5, 0), room("c", 0, 299.5)];
    const result = moveRooms(rooms, grabRooms(rooms, ["a"]), { x: 40, y: 40 }, true);
    assert.deepEqual(result.blocked, ["a"]);
    assert.equal(result.rooms, rooms);
  });

  test("of two moved together, one can snag while the other goes on", () => {
    const rooms = [room("a", 0, 0), room("b", 0, 400), room("post", 300, 0)];
    const { rooms: moved } = moveRooms(rooms, grabRooms(rooms, ["a", "b"]), { x: 90, y: 0 }, true);
    assert.deepEqual(spots(moved).slice(0, 2), [
      [0, 0],
      [90, 400],
    ]);
  });

  test("the arrow keys move all of them or none", () => {
    const rooms = [room("a", 0, 0), room("b", 300, 0), room("c", 0, 400)];
    const both = new Set(["a", "c"]);
    assert.equal(nudgeRooms(rooms, both, { x: 10, y: 0 }, true), rooms);
    assert.deepEqual(spots(nudgeRooms(rooms, both, { x: 0, y: 10 }, true))[2], [0, 410]);
  });
});

describe("changing a room's fields", () => {
  test("a new size takes the corners along and stops at the neighbour", () => {
    const rooms = [room("a", 0, 0), room("b", 400, 0)];
    const [a] = patchRoomLayout(rooms, "a", { width: 900, name: "Hall" }, true);
    assert.equal(a.name, "Hall");
    assert.ok(a.width > 399 && a.width <= 400.5);
    assert.deepEqual(a.corners?.[2], { x: a.width, y: 300 });
  });

  test("an L ignores a width but takes the rest", () => {
    const corners = [
      [0, 0],
      [300, 0],
      [300, 100],
      [100, 100],
      [100, 300],
      [0, 300],
    ].map(([x, y]) => ({ x, y }));
    const [l] = patchRoomLayout([room("l", 0, 0, { corners })], "l", { width: 9, name: "L" }, true);
    assert.deepEqual([l.width, l.name, l.corners], [300, "L", corners]);
  });
});

describe("keys", () => {
  const key = (k: string, more = {}) => ({
    key: k,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    ...more,
  });
  test("undo and redo, on both systems", () => {
    assert.equal(undoKey(key("z", { ctrlKey: true })), "undo");
    assert.equal(undoKey(key("Z", { metaKey: true, shiftKey: true })), "redo");
    assert.equal(undoKey(key("y", { ctrlKey: true })), "redo");
    assert.equal(undoKey(key("z")), null);
  });
  test("arrows: a centimetre, ten with Shift", () => {
    assert.deepEqual(arrowWay(key("ArrowUp")), { x: 0, y: -1 });
    assert.deepEqual(arrowWay(key("ArrowRight", { shiftKey: true })), { x: 10, y: 0 });
    assert.equal(arrowWay(key("a")), null);
  });
});
