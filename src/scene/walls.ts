import * as THREE from "three";
import { wallSegments } from "@/lib/hallway-shapes";
import { isWallOpening } from "@/lib/openings";
import {
  DEFAULT_CEILING_HEIGHT,
  ceilingProfileAlongWall,
  dormerFootprints,
  dormerShell,
  profileIsFlatAtCeiling,
} from "@/lib/wall-slopes";
import type { Opening, Point } from "@/types/planner";
import { wallColor3d } from "@/scene/colors";
import { surface } from "@/scene/floor-ceiling";
import { buildOpening, type WallFace } from "@/scene/wall-openings";
import type { RoomInstance3D } from "@/scene/types";

/**
 * A room's walls, in the room's own space. Each wall is a group of its own, because each fades on its
 * own (fade.ts); inside it, x runs along the wall from its middle and y is the height.
 */

export const WALL_THICKNESS = 6; // cm
const HALF = WALL_THICKNESS / 2;

export interface WallPart {
  /** Which wall, and whether it's the wall itself or its dormers' sides. */
  key: string;
  group: THREE.Group;
  normal: { x: number; z: number };
  /** The wall's middle, in the room's space. */
  mid: { x: number; z: number };
}

type Span = { start: number; end: number };

/** The parts of `segments` outside every open span. */
export function subtractOpenSpans(segments: Span[], open: Span[]): Span[] {
  return segments.flatMap((seg) => {
    const left: Span[] = [];
    let cursor = seg.start;
    const across = open
      .filter((o) => o.end > seg.start && o.start < seg.end)
      .sort((a, b) => a.start - b.start);
    for (const o of across) {
      if (o.start > cursor) left.push({ start: cursor, end: o.start });
      cursor = Math.max(cursor, Math.min(seg.end, o.end));
    }
    if (cursor < seg.end) left.push({ start: cursor, end: seg.end });
    return left;
  });
}

const direction = (a: Point, b: Point): Point => {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  return length <= 0.1 ? { x: 1, y: 0 } : { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
};

/**
 * How far each of a four-cornered room's walls runs past its corners for a clean joint: half the
 * thickness over the sine of the angle. L and T rooms only have right angles, where that's simply
 * half the thickness.
 */
function mitres(corners: Point[]): Record<string, Span> {
  const walls = corners.map((c, i) => direction(c, corners[(i + 1) % 4]));
  // Of the corner a wall starts at.
  const reach = walls.map((w, i) => {
    const before = walls[(i + 3) % 4];
    return HALF / Math.max(0.1, Math.abs(before.x * w.y - before.y * w.x));
  });
  return {
    top: { start: -reach[0], end: reach[1] },
    right: { start: reach[1], end: -reach[2] },
    bottom: { start: -reach[2], end: reach[3] },
    left: { start: reach[3], end: -reach[0] },
  };
}

function buildWall(
  room: RoomInstance3D,
  roomIndex: number,
  side: string | number,
  a: Point,
  b: Point,
  reach: Span,
): WallPart[] {
  const dx = b.x - a.x;
  const dz = b.y - a.y;
  const length = Math.hypot(dx, dz);
  if (length <= 0.1) return [];
  const key = String(side);
  const ceiling = room.ceilingHeight ?? DEFAULT_CEILING_HEIGHT;

  const group = new THREE.Group();
  const mid = { x: (a.x + b.x) / 2, z: (a.y + b.y) / 2 };
  group.position.set(mid.x, 0, mid.z);
  group.rotation.y = -Math.atan2(dz, dx);

  // A wall with a slope is a knee wall and stops where the slope begins.
  const slope = room.wallSlopes?.[key];
  const isKneeWall = !!slope && slope.run > 0 && slope.kneeHeight < ceiling;
  const height = isKneeWall ? slope.kneeHeight : ceiling;

  // A wall that runs into a slope is cut off along it; every other keeps its plain boxes.
  const profile = (start: number, end: number) =>
    ceilingProfileAlongWall(a, b, start, end, room.corners, room.wallSlopes, ceiling);
  const followsSlope =
    !isKneeWall && !!room.wallSlopes && !profileIsFlatAtCeiling(profile(0, length), ceiling);

  const material = new THREE.MeshStandardMaterial({
    color: wallColor3d(room.wallColors[key]),
    roughness: 0.9,
    metalness: 0.05,
  });
  // Rooms lie flush against each other, so a shared wall is drawn twice in the same place, and the
  // two would flicker. A small offset per room gives every such pair a fixed winner.
  const settle = <T extends THREE.Material>(m: T): T => {
    m.polygonOffset = true;
    m.polygonOffsetFactor = roomIndex * 0.5;
    m.polygonOffsetUnits = roomIndex * 0.5;
    return m;
  };
  settle(material);

  const add = (geometry: THREE.BufferGeometry, x = 0, y = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, 0);
    group.add(mesh);
  };

  /** Wall from `bottom` up to the slope above it; nothing where the slope is already lower. */
  const slab = (start: number, end: number, bottom: number) => {
    const line = profile(start, end);
    if (line.length < 2) return;
    const tops = line.map((p) => Math.max(bottom, p.height));
    if (tops.every((h) => h - bottom <= 0.1)) return;
    const shape = new THREE.Shape();
    shape.moveTo(line[0].along - length / 2, bottom);
    shape.lineTo(line[line.length - 1].along - length / 2, bottom);
    for (let i = line.length - 1; i >= 0; i--) shape.lineTo(line[i].along - length / 2, tops[i]);
    shape.closePath();
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: WALL_THICKNESS,
      bevelEnabled: false,
    });
    add(geometry.translate(0, 0, -HALF));
  };

  // "bottom" and "left" run against the corners' order (hallway-shapes.ts), so what's measured along
  // them is turned round. The open spans already follow the corners.
  const reversed = side === "bottom" || side === "left";
  const from = (position: number, width: number) =>
    reversed ? length - position - width : position;

  // A dormer raises the knee wall to its own height, and that's where its windows go.
  const dormers = isKneeWall
    ? dormerFootprints(room.corners, room.wallSlopes, ceiling).filter((d) => d.wallKey === key)
    : [];
  const raised = dormers.map((d) => {
    const start = from(d.dormer.position, d.dormer.width);
    return { start, end: start + d.dormer.width, height: d.height };
  });
  const heightOver = (start: number, end: number) =>
    raised.find((d) => start >= d.start - 0.01 && end <= d.end + 0.01)?.height ?? height;

  const face: WallFace = {
    group,
    length,
    thickness: WALL_THICKNESS,
    reversed,
    settle,
    heightOver,
    below: (o, sill) => {
      add(
        new THREE.BoxGeometry(o.width, sill, WALL_THICKNESS),
        o.position + o.width / 2 - length / 2,
        sill / 2,
      );
    },
    above: (o, top) => {
      const [start, end] = [o.position, o.position + o.width];
      if (followsSlope) return slab(start, end, top);
      const wallTop = heightOver(start, end);
      const h = wallTop - top;
      if (h <= 0) return;
      const box = new THREE.BoxGeometry(o.width, h, WALL_THICKNESS);
      add(box, (start + end) / 2 - length / 2, wallTop - h / 2);
    },
  };

  const open = room.openWalls.get(key) ?? [];
  const openings: Opening[] = room.openings
    .filter((o) => o.wall === side && isWallOpening(o.kind))
    .map((o) => ({ ...o, position: from(o.position, o.width) }))
    // There's no wall left for one in an open span; it stays in the room's data.
    .filter((o) => !open.some((s) => o.position < s.end && o.position + o.width > s.start))
    .sort((p, q) => p.position - q.position);

  const solid: Span[] = [];
  let at = reach.start;
  for (const o of openings) {
    if (o.position > at) solid.push({ start: at, end: o.position });
    buildOpening(face, o);
    at = Math.min(length + reach.end, o.position + o.width);
  }
  if (length + reach.end > at) solid.push({ start: at, end: length + reach.end });

  for (const { start, end } of subtractOpenSpans(solid, open)) {
    if (end - start <= 0.1) continue;
    if (followsSlope) {
      slab(start, end, 0);
      continue;
    }
    const edges = raised.flatMap((d) => [d.start, d.end]).filter((x) => x > start && x < end);
    const cuts = [start, ...edges, end].sort((p, q) => p - q);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const piece = cuts[i + 1] - cuts[i];
      if (piece <= 0.1) continue;
      const h = heightOver(cuts[i], cuts[i + 1]);
      const middle = (cuts[i] + cuts[i + 1]) / 2 - length / 2;
      add(new THREE.BoxGeometry(piece, h, WALL_THICKNESS), middle, h / 2);
    }
  }

  // Outward: the corners run clockwise on screen.
  const normal = { x: dz / length, z: -dx / length };
  const parts: WallPart[] = [{ key, group, normal, mid }];

  // The dormers' side walls: triangles from the knee wall up to the dormer's ceiling and back down
  // the slope. They fade with this wall.
  if (dormers.length > 0) {
    const sides = new THREE.Group();
    const cheek = material.clone();
    cheek.side = THREE.DoubleSide;
    for (const dormer of dormers) {
      const { cheeks } = dormerShell(dormer);
      if (cheeks.length > 0) sides.add(surface(cheeks, cheek));
    }
    parts.push({ key: `${key} dormers`, group: sides, normal, mid });
  }
  return parts;
}

export function buildWalls(room: RoomInstance3D, roomIndex: number): WallPart[] {
  const c = room.corners;
  if (c.length === 4) {
    const reach = mitres(c);
    return (["top", "right", "bottom", "left"] as const).flatMap((side, i) =>
      buildWall(room, roomIndex, side, c[i], c[(i + 1) % 4], reach[side]),
    );
  }
  return wallSegments(c).flatMap((seg) =>
    buildWall(room, roomIndex, seg.index, seg.a, seg.b, { start: -HALF, end: HALF }),
  );
}
