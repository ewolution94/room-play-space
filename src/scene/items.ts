import * as THREE from "three";
import { computeModelScale, KIT_MODEL_UNIT_SCALE, resolveRenderMode } from "@/lib/kit-models";
import { getDefaultHeight, PRESET_BY_KEY } from "@/lib/planner-presets";
import { generateProceduralParts, type ProceduralPart } from "@/lib/procedural-models";
import type { Item, KitModel } from "@/types/planner";
import { shadeColor } from "@/scene/colors";
import {
  getMaterialParams,
  sideTexture,
  topTexture,
  type MaterialParams,
} from "@/scene/item-textures";
import { kitModel, tintKitMaterial } from "@/scene/kit-cache";

/**
 * A piece of furniture, standing on the origin in the middle of its footprint: the kit's model if it
 * has one that's loaded and fits its proportions, else simple shapes that suggest it, else a box.
 * The scene moves, lifts and turns it (scene-content.ts).
 */

const presetOf = (it: Item) => (it.icon ? PRESET_BY_KEY[it.icon] : undefined);
export const itemHeight = (it: Item) => it.height ?? getDefaultHeight(it.icon, it.kind);

/** What an item looks like, as one text: the same text, the same object. Its place isn't in it. */
export function itemLook(it: Item, outline: string | null): string {
  const kit = presetOf(it)?.kitModel;
  return JSON.stringify([
    it.icon,
    it.width,
    it.length,
    itemHeight(it),
    it.color,
    it.shape,
    it.catalogDims,
    outline,
    // Asking also starts loading it.
    !!kit && !!kitModel(kit.file),
  ]);
}

const UNIT_CYLINDER = new THREE.CylinderGeometry(0.5, 0.5, 1, 16);
const UNIT_CONE = new THREE.ConeGeometry(0.5, 1, 16);
const UNIT_SPHERE = new THREE.SphereGeometry(0.5, 12, 10);

const withShadows = <T extends THREE.Mesh>(mesh: T): T => {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
};

function partGeometry({ shape, sx, sy, sz }: ProceduralPart): THREE.BufferGeometry {
  if (shape === "box") return new THREE.BoxGeometry(sx, sy, sz);
  const unit = { cylinder: UNIT_CYLINDER, cone: UNIT_CONE, sphere: UNIT_SPHERE }[shape];
  return unit.clone().scale(sx, sy, sz);
}

function buildParts(parts: ProceduralPart[], color: string, look: MaterialParams): THREE.Group {
  const group = new THREE.Group();
  for (const part of parts) {
    const material = new THREE.MeshStandardMaterial({
      color: shadeColor(color, part.colorOffset ?? 0),
      roughness: look.roughness,
      metalness: look.metalness,
      transparent: look.transparent ?? false,
      opacity: look.opacity ?? 1,
    });
    const mesh = withShadows(new THREE.Mesh(partGeometry(part), material));
    mesh.position.set(part.x, part.y, part.z);
    group.add(mesh);
  }
  return group;
}

/** The kit's model at this item's size, or null while it's loading or stretched out of shape. */
function buildKitModel(it: Item, kit: KitModel, presetColor: string): THREE.Object3D | null {
  const template = kitModel(kit.file);
  if (!template) return null;
  const size = { w: it.width, h: itemHeight(it), l: it.length };
  // Judged against the size it was added at; items older than catalogDims get their model.
  if (resolveRenderMode(size, it.catalogDims ?? size) !== "model") return null;
  const scale = computeModelScale(size, kit);
  const model = template.clone(true);
  // The model's origin is near a corner of it, not in its middle.
  model.position.set(
    -it.width / 2 - kit.minX * scale.x,
    -kit.minY * scale.y,
    -it.length / 2 - kit.minZ * scale.z,
  );
  // The offset above is in cm; the mesh itself is in metres.
  model.scale.set(scale.x, scale.y, scale.z).multiplyScalar(KIT_MODEL_UNIT_SCALE);
  const tinted = it.color.toLowerCase() !== presetColor.toLowerCase();
  model.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    withShadows(node);
    if (tinted) node.material = tintKitMaterial(node.material, it.color);
    node.userData.sharedFromKitCache = true;
  });
  return model;
}

const boxOrDisc = (it: Item, grow = 0): THREE.BufferGeometry => {
  const [w, h, l] = [it.width + grow, itemHeight(it) + grow, it.length + grow];
  return it.shape === "circle"
    ? new THREE.CylinderGeometry(0.5, 0.5, 1, 32).scale(w, h, l)
    : new THREE.BoxGeometry(w, h, l);
};

function buildBox(it: Item, look: MaterialParams, outline: string | null): THREE.Mesh {
  const params = {
    roughness: look.roughness,
    metalness: look.metalness,
    transparent: look.transparent ?? false,
    opacity: look.opacity ?? 1,
  };
  const side = new THREE.MeshStandardMaterial({ ...params, color: it.color });
  if (look.textureType) {
    side.map = sideTexture(look.textureType, it.color);
    side.map.repeat.set(it.width / 40, it.length / 40);
  }
  const top = new THREE.MeshStandardMaterial({
    ...params,
    map: topTexture(it, look.textureType, outline),
  });
  // A disc's faces are side, top, bottom; a box's +x, -x, top, bottom, +z, -z.
  const faces = it.shape === "circle" ? [side, top, side] : [side, side, top, side, side, side];
  const mesh = withShadows(new THREE.Mesh(boxOrDisc(it), faces));
  mesh.position.y = itemHeight(it) / 2;
  return mesh;
}

export function buildItem(it: Item, outline: string | null): THREE.Group {
  const preset = presetOf(it);
  const look = getMaterialParams(preset?.material);
  const size = { w: it.width, h: itemHeight(it), l: it.length };
  const group = new THREE.Group();

  let body: THREE.Object3D | null = null;
  if (preset?.kitModel) body = buildKitModel(it, preset.kitModel, preset.color);
  if (!body && preset?.proceduralModel) {
    const parts = generateProceduralParts(preset.proceduralModel, size);
    if (parts.length > 0) body = buildParts(parts, it.color, look);
  }
  const isBox = !body;
  group.add(body ?? buildBox(it, look, outline));

  if (outline) {
    const frame = new THREE.Mesh(
      isBox ? boxOrDisc(it, 1.5) : new THREE.BoxGeometry(size.w + 1.5, size.h + 1.5, size.l + 1.5),
      new THREE.MeshBasicMaterial({
        color: outline,
        wireframe: true,
        transparent: true,
        opacity: 0.6,
      }),
    );
    frame.position.y = size.h / 2;
    group.add(frame);
  }
  return group;
}
