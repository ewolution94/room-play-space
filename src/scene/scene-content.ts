import * as THREE from "three";
import { resolveEffectiveElevation } from "@/lib/planner-presets";
import { DEFAULT_CEILING_HEIGHT } from "@/lib/wall-slopes";
import type { Item } from "@/types/planner";
import { sceneBounds, type SceneBounds } from "@/scene/camera";
import { disposeTree } from "@/scene/dispose";
import {
  applyFade,
  ceilingInTheWay,
  pitchFade,
  startFading,
  stepFade,
  wallInTheWay,
  type FadingCeiling,
  type FadingWall,
} from "@/scene/fade";
import { buildCeiling, buildFloor } from "@/scene/floor-ceiling";
import { buildItem, itemHeight, itemLook } from "@/scene/items";
import { LABEL_GAP_CM, buildLabel } from "@/scene/labels";
import { buildLamp, isLamp, lampOf } from "@/scene/lamps";
import type { RoomInstance3D, SceneState } from "@/scene/types";
import { buildWalls, type WallPart } from "@/scene/walls";

/** Something in the scene, and what it was built from: built anew only when that changes. */
interface Built {
  look: string;
  object: THREE.Object3D;
}

/** The things of one kind in the scene, by id. Each is replaced on its own. */
class Shelf<T extends Built = Built> {
  readonly built = new Map<string, T>();
  private readonly kept = new Set<string>();
  private readonly parent: THREE.Object3D;

  constructor(parent: THREE.Object3D) {
    this.parent = parent;
  }

  /** The thing with this id, built if it's new or looks different now. */
  put(id: string, look: string, build: (before: T | undefined) => Omit<T, "look">): T {
    this.kept.add(id);
    const before = this.built.get(id);
    if (before?.look === look) return before;
    const made = { ...build(before), look } as T;
    if (before) this.discard(before);
    this.built.set(id, made);
    this.parent.add(made.object);
    return made;
  }

  /** Clears away what hasn't been put since the last sweep. */
  sweep(): void {
    for (const [id, thing] of this.built) {
      if (this.kept.has(id)) continue;
      this.discard(thing);
      this.built.delete(id);
    }
    this.kept.clear();
  }

  private discard(thing: T): void {
    this.parent.remove(thing.object);
    disposeTree(thing.object);
  }
}

interface Walls extends Built {
  walls: (FadingWall & { part: WallPart })[];
}
interface Ceiling extends Built {
  ceiling: FadingCeiling;
}

/**
 * Everything standing in the 3D view, without the camera, the sun or the renderer (plan-view.ts), so
 * it can be tested without a graphics card. `update` compares with what's there and replaces only
 * what looks different; a thing that merely moved is moved.
 */
export class SceneContent {
  /** In the plan's own cm; shifted so the middle of all rooms is at the scene's origin. */
  readonly root = new THREE.Group();
  bounds: SceneBounds = sceneBounds([]);

  private readonly floors = new Shelf(this.root);
  private readonly ceilings = new Shelf<Ceiling>(this.root);
  private readonly walls = new Shelf<Walls>(this.root);
  private readonly items = new Shelf(this.root);
  private readonly labels = new Shelf(this.root);
  private readonly lamps = new Shelf(this.root);

  update(state: SceneState): void {
    this.bounds = sceneBounds(state.rooms);
    this.root.position.set(-this.bounds.centerX, 0, -this.bounds.centerZ);
    state.rooms.forEach((room, index) => {
      this.updateShell(room, index, state);
      for (const it of room.items) this.updateItem(it, room, state);
    });
    for (const shelf of [
      this.floors,
      this.ceilings,
      this.walls,
      this.items,
      this.labels,
      this.lamps,
    ]) {
      shelf.sweep();
    }
  }

  private updateShell(room: RoomInstance3D, index: number, state: SceneState): void {
    const { id, corners, openings, wallSlopes } = room;
    const height = room.ceilingHeight ?? DEFAULT_CEILING_HEIGHT;

    if (state.flooring) {
      const look = JSON.stringify([corners, room.flooring]);
      const { object } = this.floors.put(id, look, () => ({ object: buildFloor(room) }));
      object.position.x = room.x;
      object.position.z = room.y;
    }

    if (state.ceiling) {
      const roofWindows = openings.filter((o) => o.kind === "roof-window");
      const look = JSON.stringify([corners, wallSlopes, height, roofWindows]);
      const { object } = this.ceilings.put(id, look, (before) => {
        const group = buildCeiling(room);
        return {
          object: group,
          ceiling: { ...startFading(group, before?.ceiling), height },
        };
      });
      object.position.set(room.x, 0, room.y);
    }

    const open = [...room.openWalls];
    const look = JSON.stringify([
      corners,
      room.wallColors,
      openings,
      open,
      wallSlopes,
      height,
      index,
    ]);
    const { object, walls } = this.walls.put(id, look, (before) => {
      const group = new THREE.Group();
      const fading = buildWalls(room, index).map((part) => {
        group.add(part.group);
        const from = before?.walls.find((w) => w.part.key === part.key);
        const { normal, mid } = part;
        return { ...startFading(part.group, from), part, normal, mid, threshold: 0 };
      });
      return { object: group, walls: fading };
    });
    object.position.set(room.x, 0, room.y);
    for (const wall of walls) {
      wall.mid = { x: room.x + wall.part.mid.x, z: room.y + wall.part.mid.z };
      wall.threshold = Math.max(room.width, room.length) * 0.1;
    }
  }

  private updateItem(it: Item, room: RoomInstance3D, state: SceneState): void {
    const id = `${room.id}/${it.id}`;
    const x = room.x + it.x + it.width / 2;
    const z = room.y + it.y + it.length / 2;
    const elevation = resolveEffectiveElevation(it, room.items);

    const outline = state.selectedIds.has(it.id) ? state.colors.accent : null;
    const { object } = this.items.put(id, itemLook(it, outline), () => ({
      object: buildItem(it, outline),
    }));
    object.position.set(x, elevation, z);
    object.rotation.y = -(it.rotation * Math.PI) / 180;

    if (state.labels) {
      const look = `${state.isDark} ${it.name}`;
      const label = this.labels.put(id, look, () => ({
        object: buildLabel(it.name, state.isDark),
      }));
      label.object.position.set(x, elevation + itemHeight(it) + LABEL_GAP_CM, z);
    }

    if (state.lighting && isLamp(it) && !state.lightsOff.has(it.id)) {
      const lamp = lampOf(it, x, z, elevation);
      this.lamps.put(id, JSON.stringify(lamp), () => ({ object: buildLamp(lamp) }));
    }
  }

  /**
   * Fades what's between the camera and the rooms, by one frame. Says whether it's still going and
   * whether the shadows changed.
   */
  fade(
    camera: THREE.Vector3,
    target: THREE.Vector3,
    wallFade: number,
  ): { moving: boolean; shadows: boolean } {
    const eye = camera.clone().sub(this.root.position);
    const faded = THREE.MathUtils.lerp(1, wallFade, pitchFade(camera, target));
    let moving = false;
    let shadows = false;
    for (const { ceiling } of this.ceilings.built.values()) {
      if (stepFade(ceiling, ceilingInTheWay(ceiling, eye), faded)) moving = true;
      applyFade(ceiling, "ceiling");
    }
    for (const { walls } of this.walls.built.values()) {
      for (const wall of walls) {
        if (stepFade(wall, wallInTheWay(wall, eye), faded)) moving = true;
        if (applyFade(wall, "wall")) shadows = true;
      }
    }
    return { moving, shadows };
  }

  dispose(): void {
    disposeTree(this.root);
    this.root.clear();
  }
}
