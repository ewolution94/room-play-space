import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

/**
 * The furniture models (public/models/kenney), each fetched and parsed once per session. Copies share
 * the cached geometry and materials (Object3D.clone() is shallow there), so nothing here is disposed.
 */
const models = new Map<string, THREE.Group>();
const loading = new Set<string>();
const listeners = new Set<() => void>();
const loader = new GLTFLoader();

/** The model if it's here; otherwise asks for it, and onKitModel tells when it has come. */
export function kitModel(file: string): THREE.Group | null {
  const model = models.get(file);
  if (model) return model;
  if (!loading.has(file)) {
    loading.add(file);
    loader.load(
      `/models/kenney/${file}`,
      (gltf) => {
        loading.delete(file);
        addKitModel(file, gltf.scene);
      },
      undefined,
      (err) => {
        console.error(`Failed to load Kenney kit model "${file}"`, err);
        loading.delete(file);
      },
    );
  }
  return null;
}

export function addKitModel(file: string, model: THREE.Group): void {
  models.set(file, model);
  listeners.forEach((listener) => listener());
}

export function onKitModel(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/**
 * The kit's materials are flat colours without a picture, so tinting one is a copy with another
 * colour: metal stays metal, in a different hue. One copy per material and colour, for the session.
 */
const tinted = new Map<string, THREE.Material>();

function tint(material: THREE.Material, color: string): THREE.Material {
  const key = `${material.uuid}|${color}`;
  let copy = tinted.get(key);
  if (!copy) {
    copy = material.clone();
    if ("color" in copy && copy.color instanceof THREE.Color) copy.color.set(color);
    tinted.set(key, copy);
  }
  return copy;
}

export function tintKitMaterial(
  material: THREE.Material | THREE.Material[],
  color: string,
): THREE.Material | THREE.Material[] {
  return Array.isArray(material) ? material.map((m) => tint(m, color)) : tint(material, color);
}
