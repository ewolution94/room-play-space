import * as THREE from "three";

/** Marks a texture as this one object's, freed with it; the others are cached and shared. */
export function own<T extends THREE.Texture>(texture: T): T {
  texture.userData.owned = true;
  return texture;
}

function disposeMaterial(material: THREE.Material): void {
  const map = "map" in material ? material.map : null;
  if (map instanceof THREE.Texture && map.userData.owned) map.dispose();
  material.dispose();
}

/**
 * Frees what an object put on the graphics card. A furniture model's meshes share their geometry and
 * materials with every other copy (kit-cache.ts), so those stay.
 */
export function disposeTree(root: THREE.Object3D): void {
  root.traverse((node) => {
    if (node.userData.sharedFromKitCache) return;
    if (node instanceof THREE.Sprite) {
      // Every sprite shares one geometry.
      disposeMaterial(node.material);
    } else if (node instanceof THREE.Mesh || node instanceof THREE.LineSegments) {
      node.geometry.dispose();
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      materials.forEach(disposeMaterial);
    }
  });
}
