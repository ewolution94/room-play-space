import * as THREE from "three";
import { isTranslucent, setMaterialTransparency, settleOpacity } from "@/lib/three-materials";

/** Walls and ceilings between the camera and the room fade, so the room stays in view. */

export const GLASS_OPACITY = 0.4;
export const GLASS_TRANSMISSION = 0.6;

/** One wall or ceiling, and how far its fading has got. */
export interface Fading {
  group: THREE.Group;
  opacity: number;
  /** The opacity its materials have now; NaN before the first time. */
  applied: number;
  /** Whether it's in the way. Sticky, see isInTheWay. */
  blocking: boolean;
}

export interface FadingWall extends Fading {
  /** Outward, in plan space. */
  normal: { x: number; z: number };
  mid: { x: number; z: number };
  /** How far outside the wall's plane the camera has to be, scaled to its room. */
  threshold: number;
}

export interface FadingCeiling extends Fading {
  height: number;
}

export const startFading = (group: THREE.Group, from?: Fading): Fading => ({
  group,
  opacity: from?.opacity ?? 1,
  applied: NaN,
  blocking: from?.blocking ?? false,
});

/** How strongly to fade for the camera's pitch: not at all from above, fully towards level. */
export function pitchFade(camera: THREE.Vector3, target: THREE.Vector3): number {
  const dir = camera.clone().sub(target);
  const phi = Math.acos(THREE.MathUtils.clamp(dir.y / dir.length(), -1, 1));
  return phi > 0.8 ? Math.min(1, (phi - 0.8) / 0.3) : 0;
}

/**
 * Whether the camera is past `limit`, with a band around it: which side counts depends on the state
 * before, so a camera sitting right on the limit doesn't flicker.
 */
export const isInTheWay = (past: number, limit: number, band: number, before: boolean): boolean =>
  before ? past > limit - band : past > limit + band;

/** `camera` in the plan's space, like the walls' middles. */
export function wallInTheWay(wall: FadingWall, camera: THREE.Vector3): boolean {
  const outside = (camera.x - wall.mid.x) * wall.normal.x + (camera.z - wall.mid.z) * wall.normal.z;
  return isInTheWay(outside, wall.threshold, wall.threshold * 0.5, wall.blocking);
}

/** A ceiling is a wall lying down: in the way when the camera is above it. */
export const ceilingInTheWay = (ceiling: FadingCeiling, camera: THREE.Vector3): boolean =>
  isInTheWay(camera.y, ceiling.height, 20, ceiling.blocking);

/** One frame's step. Returns whether there's more to come. */
export function stepFade(part: Fading, blocking: boolean, faded: number): boolean {
  part.blocking = blocking;
  const target = blocking ? faded : 1;
  part.opacity = settleOpacity(THREE.MathUtils.lerp(part.opacity, target, 0.12), target);
  return part.opacity !== target;
}

const materialsOf = (node: THREE.Mesh | THREE.LineSegments) =>
  Array.isArray(node.material) ? node.material : [node.material];

/**
 * Puts the opacity on the group's materials; nothing to do when it hasn't changed. Returns whether
 * the shadows changed with it.
 *
 * A material counts as `transparent` only while it really is: three.js leaves transparent surfaces out
 * of what glass refracts, so a wall that merely *could* fade would be missing from every window. While
 * translucent it doesn't write depth either, or the furniture behind it would vanish. Glass stays
 * transparent, and its `transmission` fades too: opacity alone barely shows on it.
 */
export function applyFade(part: Fading, kind: "wall" | "ceiling"): boolean {
  const { opacity } = part;
  if (opacity === part.applied) return false;
  const castsShadow = opacity > 0.45;
  const shadowsChanged = kind === "wall" && castsShadow !== part.applied > 0.45;
  part.applied = opacity;
  const translucent = isTranslucent(opacity);
  part.group.traverse((node) => {
    if (node instanceof THREE.LineSegments) {
      for (const material of materialsOf(node)) {
        setMaterialTransparency(material, translucent);
        material.opacity = opacity;
      }
    }
    if (!(node instanceof THREE.Mesh)) return;
    const isGlass = node.userData.isGlassPane === true;
    for (const material of materialsOf(node)) {
      setMaterialTransparency(material, isGlass || translucent);
      material.opacity = isGlass && kind === "ceiling" ? GLASS_OPACITY * opacity : opacity;
      if (!isGlass) material.depthWrite = kind === "ceiling" ? opacity > 0.95 : !translucent;
      if (isGlass && material instanceof THREE.MeshPhysicalMaterial) {
        material.transmission = GLASS_TRANSMISSION * opacity;
      }
    }
    if (kind === "wall") {
      node.castShadow = castsShadow;
      node.receiveShadow = castsShadow;
    }
  });
  return shadowsChanged;
}
