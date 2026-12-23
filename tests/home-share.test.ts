import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { generateDefaultApartmentLayout } from "@/lib/default-apartment";
import { createFloor } from "@/lib/floors";
import { homeFromShare, homeToShare } from "@/lib/home-share";
import { itemFromPreset } from "@/lib/new-item";
import { importSchema } from "@/lib/planner-schema";
import { PRESETS } from "@/lib/planner-presets";
import { LONG_LINK, decodeShare, encodeShare, shareKind } from "@/lib/share";
import { readSharedPlan } from "@/lib/shared-plan";

const home = () => {
  const floors = [0, 1].map(() => createFloor(generateDefaultApartmentLayout("en")));
  // As the editor makes them: ids of their own, and places a mouse left them at.
  for (const room of floors.flatMap((f) => f.rooms)) {
    for (const it of room.items) Object.assign(it, { id: crypto.randomUUID(), x: it.x + 1 / 3 });
  }
  return { floors };
};
const strip = (floors: ReturnType<typeof home>["floors"]) =>
  floors.map((f) =>
    f.rooms.map((r) => [
      r.name,
      r.width,
      r.items.map((i) => [i.name, Math.round(i.x), Math.round(i.rotation)]),
      r.openings.length,
    ]),
  );

describe("sharing a home", () => {
  test("every floor, room and item arrives", async () => {
    const sent = home();
    const link = await encodeShare(homeToShare("Flat", sent), "home");
    assert.equal(shareKind(`#${link}`), "home");
    const got = await readSharedPlan(`#${link}`);
    assert.ok("plan" in got && got.plan.kind === "home");
    assert.equal(got.plan.name, "Flat");
    assert.deepEqual(strip(got.plan.floors), strip(sent.floors));
  });

  test("two furnished floors still make a link short enough for any app", async () => {
    const sent = home();
    const link = await encodeShare(homeToShare("Flat", sent), "home");
    assert.ok(link.length < LONG_LINK, `${link.length} letters`);
    assert.ok(link.length < (await encodeShare(sent, "home")).length * 0.7);
  });

  test("what stands on something still does, and no two ids are the same", () => {
    const sent = home();
    const [host, rider] = sent.floors[0].rooms[0].items;
    rider.placedOnId = host.id;
    const got = homeFromShare(homeToShare("Flat", sent));
    assert.ok(got.ok);
    const items = got.floors.flatMap((f) => f.rooms.flatMap((r) => r.items));
    assert.equal(items[1].placedOnId, items[0].id);
    assert.equal(new Set(items.map((i) => i.id)).size, items.length);
  });

  test("a room's link still opens as a room, and nonsense says why it can't", async () => {
    const link = await encodeShare({ room: { width: 300, length: 200 }, openings: [], items: [] });
    const got = await readSharedPlan(link);
    assert.ok("plan" in got && got.plan.kind === "room" && got.plan.room.width === 300);
    const bad = await readSharedPlan(await encodeShare({ floors: [] }, "home"));
    assert.ok("reason" in bad && bad.reason);
    assert.ok("reason" in (await readSharedPlan("#hello")));
    await assert.rejects(decodeShare("h1.%%"));
  });
});

test("every piece in the catalogue can be sent in a file or a link, flat rugs included", () => {
  const items = PRESETS.map((p) => itemFromPreset(p, "en"));
  const parsed = importSchema.safeParse({ room: { width: 900, length: 900 }, openings: [], items });
  assert.deepEqual(parsed.error?.issues ?? [], []);
});
