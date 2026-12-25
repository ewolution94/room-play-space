import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { HOMES_KEY, addHome, createHome, loadHomes, removeHome, updateHome } from "@/lib/homes";
import {
  SINGLE_ROOMS_KEY,
  addSingleRoom,
  loadSingleRooms,
  removeSingleRoom,
  updateSingleRoom,
} from "@/lib/single-rooms";
import { CUSTOM_CATALOG_KEY, loadCustomCatalog, saveCustomCatalog } from "@/lib/custom-catalog";
import { MULTI_FLOORS_KEY } from "@/lib/floors";
import { UNREADABLE_KEY, readRoom } from "@/lib/saved-data";
import { loadUnreadable, removeUnreadable } from "@/lib/unreadable";
import { onSaveFailure, type Backup } from "@/lib/storage";
import { SAVE_DELAY_MS, cancelPendingSaves, scheduleSave } from "@/lib/pending-save";
import { importSchema } from "@/lib/planner-schema";
import { parseImportedHome } from "@/lib/homes";
import type { RoomLayout } from "@/types/planner";

const store = new Map<string, string>();
let full = false;

beforeEach(() => {
  store.clear();
  full = false;
  cancelPendingSaves();
  (globalThis as unknown as { window: unknown }).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (full) throw new Error("QuotaExceededError");
        store.set(k, v);
      },
      removeItem: (k: string) => store.delete(k),
    },
  };
});

const room = (id: string, extra: object = {}): RoomLayout => ({
  id,
  name: id,
  width: 300,
  length: 200,
  x: 0,
  y: 0,
  rotation: 0,
  color: "#3b82f6",
  items: [],
  openings: [],
  ...extra,
});
const put = (key: string, value: unknown) => store.set(key, JSON.stringify(value));
const stored = (key: string) => JSON.parse(store.get(key)!);
const damaged = { id: "bad", name: "No width", x: 0 };

describe("a damaged single room", () => {
  test("doesn't hide the others", () => {
    put(SINGLE_ROOMS_KEY, [room("a"), damaged, room("b")]);
    assert.deepEqual(
      loadSingleRooms().map((r) => r.id),
      ["a", "b"],
    );
  });

  test("survives adding, changing and deleting other rooms, and is reported", () => {
    put(SINGLE_ROOMS_KEY, [damaged, room("a")]);
    addSingleRoom(room("b"));
    updateSingleRoom("a", { width: 555 });
    removeSingleRoom("b");
    assert.deepEqual(stored(SINGLE_ROOMS_KEY), [room("a", { width: 555 }), damaged]);
    assert.deepEqual(loadUnreadable(), [damaged]);
  });

  test("goes only when the person removes it", () => {
    put(SINGLE_ROOMS_KEY, [damaged, room("a")]);
    removeUnreadable();
    assert.deepEqual(stored(SINGLE_ROOMS_KEY), [room("a")]);
    assert.deepEqual(loadUnreadable(), []);
  });

  test("text that isn't JSON is copied aside before anything is written over it", () => {
    store.set(SINGLE_ROOMS_KEY, "[{ cut off");
    assert.deepEqual(loadUnreadable(), ["[{ cut off"]);
    addSingleRoom(room("a"));
    assert.deepEqual(
      loadSingleRooms().map((r) => r.id),
      ["a"],
    );
    assert.deepEqual(loadUnreadable(), ["[{ cut off"]);
    removeUnreadable();
    assert.equal(store.has(UNREADABLE_KEY), false);
    assert.equal(loadSingleRooms().length, 1);
  });

  test("and if it can't be copied aside, it isn't written over", () => {
    store.set(SINGLE_ROOMS_KEY, "[{ cut off");
    full = true;
    assert.equal(addSingleRoom(room("a")), false);
    assert.equal(store.get(SINGLE_ROOMS_KEY), "[{ cut off");
  });
});

describe("readRoom", () => {
  test("a complete room comes back as it is", () => {
    const r = room("a");
    assert.equal(readRoom(r), r);
  });
  test("harmless gaps are filled", () => {
    const { items: _i, openings: _o, name: _n, y: _y, ...rest } = room("a");
    assert.deepEqual(readRoom(rest), room("a", { name: "Room" }));
  });
  test("what can't be drawn is refused", () => {
    for (const bad of [
      null,
      [],
      { ...room("a"), width: null },
      { ...room("a"), length: 0 },
      { ...room("a"), items: [null] },
      { ...room("a"), corners: [{ x: 1 }] },
    ])
      assert.equal(readRoom(bad), null);
  });
});

describe("damage inside a home", () => {
  const home = (floors: unknown[]) => ({ id: "h", name: "Flat", floors });

  test("costs only that room, and stays on its floor through a save", () => {
    put(HOMES_KEY, [home([{ id: "f", name: null, rooms: [room("a"), damaged] }])]);
    const loaded = loadHomes()!;
    assert.deepEqual(
      loaded[0].floors[0].rooms.map((r) => r.id),
      ["a"],
    );
    updateHome("h", { floors: [{ ...loaded[0].floors[0], rooms: [room("a"), room("b")] }] });
    assert.deepEqual(
      stored(HOMES_KEY)[0].floors[0].rooms.map((r: RoomLayout) => r.id),
      ["a", "b", "bad"],
    );
    assert.deepEqual(loadUnreadable(), [damaged]);
  });

  test("a damaged home doesn't bring back old data or lose the good ones", () => {
    put(HOMES_KEY, [{ id: "x" }, home([])]);
    put(MULTI_FLOORS_KEY, [{ id: "ghost", name: null, rooms: [room("old")] }]);
    assert.deepEqual(
      loadHomes()!.map((h) => h.id),
      ["h"],
    );
    addHome(createHome());
    removeHome("h");
    assert.equal(loadHomes()!.length, 1);
    assert.deepEqual(loadUnreadable(), [{ id: "x" }]);
  });

  test("an unparseable store is set aside when older data takes its place", () => {
    store.set(HOMES_KEY, "{{{");
    put(MULTI_FLOORS_KEY, [{ id: "f", name: null, rooms: [room("old")] }]);
    assert.equal(loadHomes()!.length, 1);
    assert.deepEqual(loadUnreadable(), ["{{{"]);
  });
});

test("one damaged catalog item doesn't empty My Catalog", () => {
  const good = {
    id: "c",
    nameEn: "Box",
    nameDe: "Kiste",
    w: 10,
    l: 10,
    color: "#fff",
    createdAt: 1,
  };
  put(CUSTOM_CATALOG_KEY, [good, { id: "bad" }]);
  assert.deepEqual(loadCustomCatalog(), [good]);
  saveCustomCatalog([good, { ...good, id: "d" }]);
  assert.equal(stored(CUSTOM_CATALOG_KEY).length, 3);
});

describe("a full storage", () => {
  test("doesn't throw, says so with an importable copy, and clears once a save works", async () => {
    const seen: (Backup | null | undefined)[] = [];
    const off = onSaveFailure((b) => seen.push(b));
    addSingleRoom(room("a", { name: "Küche" }));
    addHome({ id: "h", name: "Flat", floors: [{ id: "f", name: null, rooms: [room("r")] }] });

    full = true;
    updateSingleRoom("a", { width: 400 });
    await Promise.resolve();
    const single = seen.at(-1)!;
    assert.equal(importSchema.parse(single.json).room.width, 400);
    assert.match(single.filename, /^kuche-.*\.json$/);

    updateHome("h", { name: "House" });
    await Promise.resolve();
    assert.equal(parseImportedHome(seen.at(-1)!.json)?.name, "House");

    full = false;
    updateSingleRoom("a", { width: 400 });
    updateHome("h", { name: "House" });
    await Promise.resolve();
    assert.equal(seen.at(-1), undefined);
    off();
  });
});

describe("scheduleSave", () => {
  test("many changes become one write, after the pause", async () => {
    let writes = 0;
    for (let i = 0; i < 90; i++) scheduleSave("room:a", () => writes++);
    assert.equal(writes, 0);
    await new Promise((r) => setTimeout(r, SAVE_DELAY_MS + 50));
    assert.equal(writes, 1);
  });

  test("reading a store runs what's pending first", () => {
    addSingleRoom(room("a"));
    scheduleSave("room:a", () => updateSingleRoom("a", { width: 777 }));
    assert.equal(loadSingleRooms()[0].width, 777);
  });
});

describe("a room whose furniture or doors have lost a number", () => {
  test("is drawn, and nothing in it is dropped", () => {
    const table = { id: "t", name: "Table", width: "text", length: null, x: 40 };
    const read = readRoom(room("a", { items: [table], openings: [{}, { id: "d", width: 90 }] }))!;
    const numbers = (v: object, keys: string[]) =>
      keys.map((k) => (v as Record<string, unknown>)[k]);
    assert.deepEqual(
      numbers(read.items[0], ["width", "length", "x", "y", "rotation"]),
      [50, 50, 40, 0, 0],
    );
    assert.equal(read.items[0].name, "Table");
    assert.deepEqual(
      read.openings.map((o) => [o.position, o.width]),
      [
        [0, 0],
        [0, 90],
      ],
    );
  });

  test("a sound room comes back as it is", () => {
    const sound = room("a", { items: [{ id: "t", width: 1, length: 2, x: 3, y: 4, rotation: 5 }] });
    assert.equal(readRoom(sound), sound);
  });
});
