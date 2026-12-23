import * as THREE from "three";
import { DEFAULT_CEILING_HEIGHT } from "@/lib/wall-slopes";
import type { RoomInstance3D } from "@/scene/types";

export const CAMERA_FOV = 45;
/** What it looks at first: the middle of the room, not of its floor. */
export const START_TARGET = new THREE.Vector3(0, DEFAULT_CEILING_HEIGHT / 2, 0);

export interface SceneBounds {
  centerX: number;
  centerZ: number;
  totalW: number;
  totalL: number;
}

/** The box around every room as it's placed: the scene is centred on it, so the camera orbits it. */
export function sceneBounds(rooms: RoomInstance3D[]): SceneBounds {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const room of rooms) {
    if (!room.corners || room.corners.length < 3) continue;
    for (const c of room.corners) {
      minX = Math.min(minX, room.x + c.x);
      maxX = Math.max(maxX, room.x + c.x);
      minZ = Math.min(minZ, room.y + c.y);
      maxZ = Math.max(maxZ, room.y + c.y);
    }
  }
  if (!isFinite(minX)) return { centerX: 0, centerZ: 0, totalW: 100, totalL: 100 };
  return {
    centerX: (minX + maxX) / 2,
    centerZ: (minZ + maxZ) / 2,
    totalW: Math.max(1, maxX - minX),
    totalL: Math.max(1, maxZ - minZ),
  };
}

/**
 * Where the camera starts: above one corner, far enough back that the whole room is in the picture,
 * upright phones included.
 */
export function startPosition(totalW: number, totalL: number, aspect: number): THREE.Vector3 {
  const from = new THREE.Vector3(totalW * 0.8, Math.max(totalW, totalL) * 1.2, totalL * 1.2);
  const half = THREE.MathUtils.degToRad(CAMERA_FOV / 2);
  const narrowest = Math.min(half, Math.atan(Math.tan(half) * aspect));
  const radius = Math.hypot(totalW, totalL, DEFAULT_CEILING_HEIGHT) / 2;
  return from.setLength(Math.max(from.length(), radius / Math.sin(narrowest))).add(START_TARGET);
}

const ARROWS: Record<string, [forward: number, right: number]> = {
  ArrowUp: [1, 0],
  ArrowDown: [-1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
};

/** How far an arrow key moves the camera across the floor, or null for any other key. */
export function arrowPan(key: string, fast: boolean, camera: THREE.Camera): THREE.Vector3 | null {
  const arrow = ARROWS[key];
  if (!arrow) return null;
  const speed = fast ? 30 : 10;
  const forward = camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
  const right = new THREE.Vector3().crossVectors(forward, camera.up).setY(0).normalize();
  return forward.multiplyScalar(arrow[0] * speed).addScaledVector(right, arrow[1] * speed);
}
