import * as THREE from "three";
import { getFloorTexture } from "@/lib/floor-textures";
import { isWallOpening } from "@/lib/openings";
import { roofWindowGeometry, roofWindowLength, type RoofWindowGeometry } from "@/lib/roof-windows";
import {
  DEFAULT_CEILING_HEIGHT,
  buildCeilingSurface,
  dormerFootprints,
  dormerShell,
} from "@/lib/wall-slopes";
import type { Opening, Point } from "@/types/planner";
import { UNPAINTED_WALL } from "@/scene/colors";
import { frameMaterial, glassMaterial, glassPane } from "@/scene/glass";
import type { RoomInstance3D } from "@/scene/types";

/** A room's floor and ceiling, in the room's own space (x, height, y in cm). */

const flat = (corners: Point[]) =>
  new THREE.ShapeGeometry(new THREE.Shape(corners.map((c) => new THREE.Vector2(c.x, c.y))));

export function buildFloor(room: RoomInstance3D): THREE.Mesh {
  const { texture, tileW, tileH } = getFloorTexture(room.flooring);
  // The shape's texture coordinates are its own cm, so one tile is 1/size.
  texture.repeat.set(1 / tileW, 1 / tileH);
  texture.needsUpdate = true;
  // No polygonOffset: at a flat angle it pulls the whole floor in front of thin rugs.
  const material = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.85,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const floor = new THREE.Mesh(flat(room.corners), material);
  floor.rotation.x = Math.PI / 2;
  // Just above 0: the thinnest rug is 0.5 cm and starts at 0. The grid lies 2 cm below.
  floor.position.y = 0.05;
  floor.receiveShadow = true;
  return floor;
}

/** A flat polygon as triangles. ShapeGeometry is indexed: its positions alone aren't triangles. */
function triangulate(corners: Point[]): [Point, Point, Point][] {
  const geometry = flat(corners).toNonIndexed();
  const at = geometry.getAttribute("position");
  const point = (i: number): Point => ({ x: at.getX(i), y: at.getY(i) });
  const triangles: [Point, Point, Point][] = [];
  for (let i = 0; i < at.count; i += 3) triangles.push([point(i), point(i + 1), point(i + 2)]);
  return triangles;
}

export function surface(positions: number[], material: THREE.Material): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, material);
}

/** The ceiling, flat or following the slopes, with the dormers' own and the roof windows in it. */
export function buildCeiling(room: RoomInstance3D): THREE.Group {
  const height = room.ceilingHeight ?? DEFAULT_CEILING_HEIGHT;
  const windows = room.openings.flatMap((o) => {
    if (isWallOpening(o.kind)) return [];
    const geo = roofWindowGeometry(o, room.corners, room.wallSlopes, height);
    return geo ? [{ o, geo }] : [];
  });
  const material = new THREE.MeshStandardMaterial({
    color: UNPAINTED_WALL,
    roughness: 0.95,
    metalness: 0.02,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 1,
  });
  const group = new THREE.Group();
  const cutouts = windows.map((w) => w.geo.footprint);
  group.add(
    surface(
      buildCeilingSurface(room.corners, room.wallSlopes, height, triangulate, { cutouts }),
      material,
    ),
  );
  for (const footprint of dormerFootprints(room.corners, room.wallSlopes, height)) {
    const { ceiling } = dormerShell(footprint);
    if (ceiling.length > 0) group.add(surface(ceiling, material));
  }
  for (const { o, geo } of windows) group.add(buildRoofWindow(o, geo));
  return group;
}

/** Glass in a frame, lying in the slope's plane over the hole buildCeilingSurface cut for it. */
function buildRoofWindow(o: Opening, geo: RoofWindowGeometry): THREE.Group {
  const [lowStart, lowEnd, highEnd, highStart] = geo.footprint;
  const at = (pt: Point, h: number) => new THREE.Vector3(pt.x, h, pt.y);
  const a = at(lowStart, geo.low);
  const b = at(lowEnd, geo.low);
  const c = at(highEnd, geo.high);
  const d = at(highStart, geo.high);
  const along = new THREE.Vector3().subVectors(b, a).normalize();
  const up = new THREE.Vector3().subVectors(d, a).normalize();
  const normal = new THREE.Vector3().crossVectors(along, up).normalize();
  const width = a.distanceTo(b);
  const length = roofWindowLength(o);

  const group = new THREE.Group();
  group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(along, up, normal));
  group.position.copy(a).add(b).add(c).add(d).multiplyScalar(0.25);

  const frame = frameMaterial(o.color);
  const border = 5;
  const rails: [w: number, h: number, x: number, y: number][] = [
    [width, border, 0, length / 2 - border / 2],
    [width, border, 0, -length / 2 + border / 2],
    [border, length - 2 * border, -width / 2 + border / 2, 0],
    [border, length - 2 * border, width / 2 - border / 2, 0],
  ];
  for (const [w, h, x, y] of rails) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(w, h, 8), frame);
    rail.position.set(x, y, 0);
    rail.castShadow = true;
    group.add(rail);
  }
  const pane = [Math.max(1, width - 2 * border), Math.max(1, length - 2 * border)] as const;
  group.add(glassPane(new THREE.BoxGeometry(...pane, 2), glassMaterial()));
  return group;
}
