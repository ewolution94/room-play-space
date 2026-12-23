import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { rectCorners } from "@/lib/planner-math";
import { arrowPan, sceneBounds, startPosition } from "@/scene/camera";
import { disposeTree, own } from "@/scene/dispose";
import {
  applyFade,
  ceilingInTheWay,
  isInTheWay,
  pitchFade,
  startFading,
  stepFade,
  wallInTheWay,
} from "@/scene/fade";
import { addKitModel } from "@/scene/kit-cache";
import { SceneContent } from "@/scene/scene-content";
import type { RoomInstance3D, SceneState } from "@/scene/types";
import { buildWalls, subtractOpenSpans } from "@/scene/walls";
import type { Item } from "@/types/planner";

// Textures draw on a canvas; under Node one that swallows everything will do.
const nothing = () => {};
const context = new Proxy(
  {},
  { get: (_, name) => (name === "measureText" ? () => ({ width: 40 }) : nothing), set: () => true },
);
// Models are asked for and never come, unless a test brings them.
Object.assign(globalThis, {
  Request: class {},
  fetch: () => new Promise(nothing),
  document: { createElement: () => ({ width: 0, height: 0, getContext: () => context }) },
});

const item = (id: string, x: number, more: Partial<Item> = {}): Item => ({
  id,
  name: id,
  x,
  y: 100,
  width: 80,
  length: 40,
  height: 70,
  color: "#8b5e34",
  rotation: 0,
  kind: "furniture",
  ...more,
});
const room = (id: string, x: number, more: Partial<RoomInstance3D> = {}): RoomInstance3D => ({
  id,
  x,
  y: 0,
  width: 400,
  length: 300,
  corners: rectCorners({ x: 0, y: 0, width: 400, length: 300 }),
  items: [],
  openings: [],
  wallColors: {},
  openWalls: new Map(),
  ...more,
});
const state = (rooms: RoomInstance3D[], more: Partial<SceneState> = {}): SceneState => ({
  rooms,
  selectedIds: new Set(),
  isDark: false,
  colors: { background: "#fff", gridMiddle: "#ccc", grid: "#eee", accent: "#1a9aa6" },
  labels: false,
  flooring: true,
  ceiling: false,
  sunlight: true,
  sunAngle: 45,
  lighting: false,
  lightsOff: new Set(),
  wallFade: 0.25,
  ...more,
});
const all = (root: THREE.Object3D) => {
  const found = new Set<THREE.Object3D>();
  root.traverse((o) => found.add(o));
  return found;
};
/** What an update leaves standing and what it builds. */
function changes(content: SceneContent, next: SceneState) {
  const before = all(content.root);
  content.update(next);
  const after = all(content.root);
  return {
    added: [...after].filter((o) => !before.has(o)).length,
    removed: [...before].filter((o) => !after.has(o)).length,
  };
}
const NONE = { added: 0, removed: 0 };

describe("the 3D scene changes only what changed", () => {
  const two = () => [
    room("a", 0, { items: [item("desk", 50), item("shelf", 200)] }),
    room("b", 400, { items: [item("bed", 100)] }),
  ];

  test("the same rooms again, as new objects, build nothing", () => {
    const content = new SceneContent();
    content.update(state(two()));
    assert.deepEqual(changes(content, state(structuredClone(two()))), NONE);
  });

  test("the sun and the fading build nothing", () => {
    const content = new SceneContent();
    content.update(state(two()));
    assert.deepEqual(
      changes(content, state(two(), { sunAngle: 200, sunlight: false, wallFade: 0.9 })),
      NONE,
    );
  });

  test("a moved, lifted or turned item is the same object somewhere else", () => {
    const content = new SceneContent();
    content.update(state([room("a", 0, { items: [item("desk", 50)] })]));
    const moved = item("desk", 90, { rotation: 90, elevation: 30 });
    assert.deepEqual(changes(content, state([room("a", 0, { items: [moved] })])), NONE);
    const desk = content.root.children.find((o) => o.rotation.y !== 0)!;
    assert.deepEqual(desk.position.toArray(), [130, 30, 120]);
    assert.equal(desk.rotation.y, -Math.PI / 2, "clockwise on the plan");
  });

  test("a new colour rebuilds that item and nothing else", () => {
    const content = new SceneContent();
    content.update(state(two()));
    const rooms = two();
    rooms[0].items[0].color = "#ff0000";
    // The item's group and its box.
    assert.deepEqual(changes(content, state(rooms)), { added: 2, removed: 2 });
  });

  test("a painted wall rebuilds its own room's walls", () => {
    const content = new SceneContent();
    content.update(state(two()));
    const rooms = two();
    rooms[1].wallColors = { top: "#ff0000" };
    const { added, removed } = changes(content, state(rooms));
    // One group for the room, and a group and a box for each of its four walls.
    assert.deepEqual([added, removed], [9, 9]);
  });

  test("what's gone is taken away, and switches put things in and out", () => {
    const content = new SceneContent();
    content.update(state(two()));
    const full = all(content.root).size;
    content.update(state(two(), { labels: true, ceiling: true }));
    assert.ok(all(content.root).size > full);
    content.update(state(two()));
    assert.equal(all(content.root).size, full);
    content.update(state([]));
    assert.equal(content.root.children.length, 0);
  });

  test("a lamp shines only while the light is on and it isn't switched off", () => {
    const lights = (more: Partial<SceneState>) => {
      const content = new SceneContent();
      const lamp = item("lamp", 50, { icon: "floor-lamp" });
      content.update(state([room("a", 0, { items: [lamp] })], more));
      return [...all(content.root)].filter((o) => o instanceof THREE.Light).length;
    };
    assert.equal(lights({}), 0);
    assert.equal(lights({ lighting: true }), 1);
    assert.equal(lights({ lighting: true, lightsOff: new Set(["lamp"]) }), 0);
  });

  test("a box stands in for a model until it's loaded, and shared models are never freed", () => {
    const content = new SceneContent();
    const sofa = item("sofa", 50, { icon: "sofa" });
    const rooms = [room("a", 0, { items: [sofa] })];
    content.update(state(rooms));
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    let freed = 0;
    mesh.geometry.addEventListener("dispose", () => freed++);
    addKitModel("loungeDesignSofa.glb", new THREE.Group().add(mesh));
    content.update(state(rooms));
    const shared = [...all(content.root)].filter((o) => o.userData.sharedFromKitCache);
    assert.equal(shared.length, 1);
    content.dispose();
    assert.equal(freed, 0);
  });
});

describe("walls in 3D", () => {
  test("an open span has no wall at all, and a door leaves a lintel", () => {
    assert.deepEqual(subtractOpenSpans([{ start: 0, end: 400 }], [{ start: 100, end: 200 }]), [
      { start: 0, end: 100 },
      { start: 200, end: 400 },
    ]);
    const top = (r: RoomInstance3D) => buildWalls(r, 0).find((w) => w.key === "top")!.group;
    const openWalls = new Map([["top", [{ start: 10, end: 390 }]]]);
    const stubs = top(room("a", 0, { openWalls })).children.map((o) => {
      const { min, max } = new THREE.Box3().setFromObject(o);
      return Math.round(max.x - min.x);
    });
    assert.deepEqual(stubs, [13, 13], "only the ends, round their corners");
    const door = { id: "d", wall: "top", position: 100, width: 90, kind: "door" } as const;
    const withDoor = new THREE.Box3().setFromObject(top(room("a", 0, { openings: [door] })));
    assert.equal(withDoor.max.y, 240);
  });

  test("every wall's normal points out of the room, on an L too", () => {
    const corners = [
      [0, 0],
      [400, 0],
      [400, 100],
      [100, 100],
      [100, 300],
      [0, 300],
    ].map(([x, y]) => ({ x, y }));
    const walls = buildWalls(room("l", 0, { corners }), 0);
    assert.equal(walls.length, 6);
    assert.deepEqual([walls[0].normal.x, walls[0].normal.z].map(Math.round), [0, -1]);
    assert.deepEqual([walls[2].normal.x, walls[2].normal.z].map(Math.round), [0, 1]);
  });
});

describe("fading what's in the way", () => {
  const wall = () => ({
    ...startFading(new THREE.Group()),
    normal: { x: 0, z: 1 },
    mid: { x: 0, z: 100 },
    threshold: 40,
  });

  test("a wall is in the way from outside, not from inside", () => {
    assert.equal(wallInTheWay(wall(), new THREE.Vector3(0, 100, 500)), true);
    assert.equal(wallInTheWay(wall(), new THREE.Vector3(0, 100, -500)), false);
  });

  test("right on the limit it keeps the state it had", () => {
    assert.equal(isInTheWay(40, 40, 20, true), true);
    assert.equal(isInTheWay(40, 40, 20, false), false);
    const ceiling = { ...startFading(new THREE.Group()), height: 240 };
    assert.equal(ceilingInTheWay(ceiling, new THREE.Vector3(0, 250, 0)), false);
    assert.equal(ceilingInTheWay(ceiling, new THREE.Vector3(0, 300, 0)), true);
  });

  test("not from straight above, fully towards level", () => {
    const middle = new THREE.Vector3();
    assert.equal(pitchFade(new THREE.Vector3(0, 500, 1), middle), 0);
    assert.equal(pitchFade(new THREE.Vector3(500, 50, 0), middle), 1);
  });

  test("comes to rest: the steps end, and then nothing is written any more", () => {
    const material = new THREE.MeshStandardMaterial();
    const part = wall();
    part.group.add(new THREE.Mesh(new THREE.BoxGeometry(), material));
    let steps = 1;
    while (stepFade(part, true, 0.25)) {
      applyFade(part, "wall");
      if (++steps > 200) assert.fail("never rests");
    }
    applyFade(part, "wall");
    assert.equal(material.opacity, 0.25);
    assert.equal(material.transparent, true);
    material.opacity = 0.7;
    assert.equal(stepFade(part, true, 0.25), false);
    assert.equal(applyFade(part, "wall"), false);
    assert.equal(material.opacity, 0.7, "left alone");
  });

  test("a solid wall is opaque, so windows show it; faded out, its shadow goes", () => {
    const material = new THREE.MeshStandardMaterial({ transparent: true });
    const part = wall();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), material);
    part.group.add(mesh);
    assert.equal(applyFade(part, "wall"), true);
    assert.deepEqual([material.transparent, mesh.castShadow], [false, true]);
    part.opacity = 0.2;
    assert.equal(applyFade(part, "wall"), true);
    assert.deepEqual([material.transparent, mesh.castShadow], [true, false]);
  });
});

describe("the camera", () => {
  test("the scene is centred on all rooms together", () => {
    assert.deepEqual(sceneBounds([room("a", 0), room("b", 400)]), {
      centerX: 400,
      centerZ: 150,
      totalW: 800,
      totalL: 300,
    });
  });

  test("starts farther back on an upright phone", () => {
    assert.ok(startPosition(400, 300, 0.5).length() > startPosition(400, 300, 1.6).length());
  });

  test("the arrows walk across the floor, whatever the pitch", () => {
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 300, 300);
    camera.lookAt(0, 0, 0);
    const whole = (v: number) => Math.round(v) + 0;
    const up = arrowPan("ArrowUp", false, camera)!;
    assert.deepEqual(up.toArray().map(whole), [0, 0, -10]);
    assert.deepEqual(arrowPan("ArrowRight", true, camera)!.toArray().map(whole), [30, 0, 0]);
    assert.equal(arrowPan("a", false, camera), null);
  });
});

test("an object's own texture is freed with it, a cached one isn't", () => {
  const freed: string[] = [];
  const texture = (name: string) => {
    const t = new THREE.Texture();
    t.addEventListener("dispose", () => freed.push(name));
    return t;
  };
  const mesh = (map: THREE.Texture) =>
    new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ map }));
  disposeTree(new THREE.Group().add(mesh(own(texture("own"))), mesh(texture("cached"))));
  assert.deepEqual(freed, ["own"]);
});
