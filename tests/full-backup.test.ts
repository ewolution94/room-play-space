import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

class MemoryStorage {
  private data = new Map<string, string>();
  /** Room for this many letters. */
  limit = Infinity;
  get length() {
    return this.data.size;
  }
  key = (i: number) => [...this.data.keys()][i] ?? null;
  getItem = (k: string) => this.data.get(k) ?? null;
  removeItem = (k: string) => void this.data.delete(k);
  setItem = (k: string, v: string) => {
    const others = [...this.data].reduce(
      (n, [key, value]) => n + (key === k ? 0 : value.length),
      0,
    );
    if (others + v.length > this.limit) throw new Error("QuotaExceededError");
    this.data.set(k, v);
  };
}
let storage = new MemoryStorage();
Object.assign(globalThis, {
  window: {
    get localStorage() {
      return storage;
    },
    addEventListener() {},
  },
});

const { buildBackup, mergeBackup, readBackup, restoreBackup } = await import("@/lib/full-backup");
const { copyName, duplicateHome, duplicateSingleRoom } = await import("@/lib/duplicate");
const { addHome, createHome, loadHomes, updateHome } = await import("@/lib/homes");
const { createFloor } = await import("@/lib/floors");
const { addSingleRoom, loadSingleRooms, updateSingleRoom } = await import("@/lib/single-rooms");
const { createCustomCatalogItem, loadCustomCatalog, saveCustomCatalog } =
  await import("@/lib/custom-catalog");
type RoomLayout = import("@/types/planner").RoomLayout;

const room = (id: string, more: Partial<RoomLayout> = {}): RoomLayout => ({
  id,
  name: id,
  width: 300,
  length: 300,
  x: 0,
  y: 0,
  rotation: 0,
  color: "#cccccc",
  items: [],
  openings: [],
  ...more,
});
/** As it comes back from a file. */
const fromFile = () => readBackup(JSON.parse(JSON.stringify(buildBackup().json)))!;

beforeEach(() => {
  storage = new MemoryStorage();
});
const fill = () => {
  addHome({ ...createHome([createFloor([room("kitchen")])], "Flat"), id: "h1" });
  addSingleRoom(room("studio"));
  saveCustomCatalog([
    createCustomCatalogItem({ nameEn: "Shelf", nameDe: "Regal", w: 80, l: 30, color: "#aabbcc" }),
  ]);
  storage.setItem("planner-theme", "dark");
};

describe("backing up everything", () => {
  test("a new device gets it all back, settings included", () => {
    fill();
    const before = [loadHomes(), loadSingleRooms(), loadCustomCatalog()];
    const backup = fromFile();
    storage = new MemoryStorage();
    assert.equal(restoreBackup(backup, "en"), true);
    assert.deepEqual([loadHomes(), loadSingleRooms(), loadCustomCatalog()], before);
    assert.equal(storage.getItem("planner-theme"), "dark");
  });

  test("restoring where nothing has changed adds nothing", () => {
    fill();
    const result = mergeBackup(fromFile(), fromFile(), "en");
    assert.deepEqual([result.added, result.copies, result.known, result.newCatalog], [0, 0, 2, 0]);
  });

  test("a plan changed since comes back as a copy beside it, once", () => {
    fill();
    const backup = fromFile();
    updateSingleRoom("studio", { width: 500 });
    updateHome("h1", { floors: [createFloor([room("kitchen", { length: 700 })])] });
    storage.setItem("planner-theme", "light");
    assert.equal(restoreBackup(backup, "en"), true);
    assert.deepEqual(
      loadSingleRooms().map((r) => [r.name, r.width]),
      [
        ["studio", 500],
        ["studio (Copy)", 300],
      ],
    );
    const homes = loadHomes()!;
    assert.deepEqual(
      homes.map((h) => [h.name, h.floors[0].rooms[0].length]),
      [
        ["Flat", 700],
        ["Flat (Copy)", 300],
      ],
    );
    const ids = homes.flatMap((h) => [h.id, ...h.floors.flatMap((f) => f.rooms.map((r) => r.id))]);
    assert.equal(new Set(ids).size, ids.length, "no id twice");
    assert.equal(storage.getItem("planner-theme"), "light", "this device's settings stay");
    restoreBackup(backup, "en");
    assert.equal(loadSingleRooms().length + loadHomes()!.length, 4, "a second time adds nothing");
  });

  test("damaged entries are left out and counted, the rest comes", () => {
    fill();
    const file = JSON.parse(JSON.stringify(buildBackup().json));
    file.rooms.push({ id: "broken" });
    file.homes.push("nonsense");
    const backup = readBackup(file)!;
    assert.deepEqual([backup.damaged, backup.rooms.length, backup.homes.length], [2, 1, 1]);
  });

  test("other files aren't backups", () => {
    for (const raw of [null, 3, [], {}, { name: "Flat", floors: [] }, { type: "planum" }]) {
      assert.equal(readBackup(raw), null);
    }
  });

  test("when it doesn't fit, everything stays as it was", () => {
    fill();
    const backup = fromFile();
    storage = new MemoryStorage();
    addSingleRoom(room("mine"));
    const before = storage.getItem("planner-single-rooms");
    storage.limit = 500;
    assert.equal(restoreBackup(backup, "en"), false);
    assert.equal(storage.getItem("planner-single-rooms"), before);
    assert.deepEqual(loadHomes() ?? [], []);
  });
});

describe("duplicating a plan", () => {
  test("a home gets a copy of its own: nothing in it shares an id with the first", () => {
    fill();
    const copy = duplicateHome("h1", "en")!;
    assert.equal(copy.name, "Flat (Copy)");
    updateHome(copy.id, { floors: [] });
    assert.equal(loadHomes()!.find((h) => h.id === "h1")!.floors[0].rooms.length, 1);
    assert.notEqual(copy.floors[0].rooms[0].id, "kitchen");
  });

  test("a home without a name of its own is copied by the one it shows", () => {
    addHome({ ...createHome(), id: "x" });
    assert.equal(duplicateHome("x", "de")!.name, "Mein Zuhause (Kopie)");
  });

  test("a room too, and an unknown plan does nothing", () => {
    fill();
    assert.equal(duplicateSingleRoom("studio", "en")!.name, "studio (Copy)");
    assert.equal(loadSingleRooms().length, 2);
    assert.equal(duplicateSingleRoom("gone", "en"), null);
    assert.equal(duplicateHome("gone", "en"), null);
  });

  test("copies are counted, not nested", () => {
    assert.equal(copyName("A", [], "en"), "A (Copy)");
    assert.equal(copyName("A", ["A", "A (Copy)"], "en"), "A (Copy 2)");
    assert.equal(copyName("A (Copy)", ["A", "A (Copy)"], "en"), "A (Copy 2)");
    assert.ok(copyName("x".repeat(100), [], "de").length <= 100);
  });
});
