import * as THREE from "three";
import { GLASS_OPACITY, GLASS_TRANSMISSION } from "@/scene/fade";

/** A pane. The flag tells the fade that this one is glass (fade.ts). */
export function glassPane(
  geometry: THREE.BufferGeometry,
  material: THREE.MeshPhysicalMaterial,
): THREE.Mesh {
  const pane = new THREE.Mesh(geometry, material);
  pane.userData.isGlassPane = true;
  return pane;
}

export const glassMaterial = () =>
  new THREE.MeshPhysicalMaterial({
    color: "#cfe6f0",
    transparent: true,
    opacity: GLASS_OPACITY,
    roughness: 0.1,
    transmission: GLASS_TRANSMISSION,
    thickness: 1.5,
  });

export const frameMaterial = (color: string | undefined) =>
  new THREE.MeshStandardMaterial({
    color: color || "#475569",
    roughness: 0.7,
    metalness: 0.15,
  });
