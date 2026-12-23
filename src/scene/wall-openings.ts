import * as THREE from "three";
import { OPENING_GEOMETRY, isGlazedOpening, openingLeaves } from "@/lib/openings";
import type { Opening } from "@/types/planner";
import { frameMaterial, glassMaterial, glassPane } from "@/scene/glass";

/** The wall an opening is built into, as walls.ts hands it over. */
export interface WallFace {
  group: THREE.Group;
  length: number;
  thickness: number;
  /** The wall is measured against its corners' order, so a door's hinge is on the other side. */
  reversed: boolean;
  /** Gives a material this room's depth offset. */
  settle: <T extends THREE.Material>(material: T) => T;
  heightOver: (start: number, end: number) => number;
  /** The wall under an opening, and over it. */
  below: (o: Opening, sill: number) => void;
  above: (o: Opening, top: number) => void;
}

/** `o.position` counts from the wall's start here (walls.ts turns the reversed ones round). */
export function buildOpening(wall: WallFace, o: Opening): void {
  if (isGlazedOpening(o.kind)) buildWindow(wall, o);
  else if (o.kind === "door") buildDoor(wall, o);
}

const middleOf = (wall: WallFace, o: Opening) => o.position + o.width / 2 - wall.length / 2;
// An imported file can hold an opening taller than its wall; the editor refuses them.
const wallHeightAt = (wall: WallFace, o: Opening) =>
  wall.heightOver(o.position, o.position + o.width);

/** A window, or a terrace door: glazed the same, down to the floor. */
function buildWindow(wall: WallFace, o: Opening): void {
  const { sill, height: nominal } = OPENING_GEOMETRY[o.kind];
  const height = Math.min(nominal, wallHeightAt(wall, o) - sill);
  const x = middleOf(wall, o);
  if (sill > 0) wall.below(o, sill);
  wall.above(o, sill + height);

  const pane = glassPane(
    new THREE.BoxGeometry(o.width - 8, height - 8, 4),
    wall.settle(glassMaterial()),
  );
  pane.position.set(x, sill + height / 2, 0);
  wall.group.add(pane);

  const material = frameMaterial(o.color);
  const border = 4;
  // Slightly thinner than the wall, or its faces flicker against it.
  const depth = wall.thickness - 1;
  const post = [border, height - border * 2, 0, sill + height / 2] as const;
  const rails: [w: number, h: number, x: number, y: number][] = [
    [o.width, border, 0, sill + height - border / 2],
    [o.width, border, 0, sill + border / 2],
    [post[0], post[1], -o.width / 2 + border / 2, post[3]],
    [post[0], post[1], o.width / 2 - border / 2, post[3]],
  ];
  // Where a terrace door's two leaves meet.
  if (openingLeaves(o) === 2) rails.push([...post]);
  for (const [w, h, dx, y] of rails) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(w, h, depth), material);
    rail.position.set(x + dx, y, 0);
    wall.group.add(rail);
  }
}

/** A door, standing open by 45 degrees so its swing is visible. */
function buildDoor(wall: WallFace, o: Opening): void {
  const height = Math.min(OPENING_GEOMETRY.door.height, wallHeightAt(wall, o));
  wall.above(o, height);

  const width = o.width - 4;
  const atStart = ((o.hinge || "start") === "start") !== wall.reversed;
  const towardsEnd = atStart ? 1 : -1;
  // The leaf turns around its hinge, so its geometry starts there.
  const leaf = new THREE.Mesh(
    new THREE.BoxGeometry(width, height - 2, 4).translate((towardsEnd * width) / 2, 0, 0),
    wall.settle(new THREE.MeshStandardMaterial({ color: o.color || "#a16207", roughness: 0.6 })),
  );
  const hinge = atStart ? o.position + 2 : o.position + o.width - 2;
  leaf.position.set(hinge - wall.length / 2, (height - 2) / 2, 0);
  leaf.rotation.y = ((o.swing === "out" ? 1 : -1) * towardsEnd * Math.PI) / 4;
  wall.group.add(leaf);

  const box = new THREE.BoxGeometry(o.width, height, wall.thickness - 2);
  const outline = new THREE.LineSegments(
    new THREE.EdgesGeometry(box),
    new THREE.LineBasicMaterial({ color: o.color || "#475569" }),
  );
  outline.position.set(middleOf(wall, o), height / 2, 0);
  wall.group.add(outline);
}
