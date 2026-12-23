import * as THREE from "three";
import { RectAreaLightUniformsLib } from "three/examples/jsm/lights/RectAreaLightUniformsLib.js";
import { PRESET_BY_KEY } from "@/lib/planner-presets";
import type { Item } from "@/types/planner";
import { itemHeight } from "@/scene/items";

// Once, before the first RectAreaLight: its lookup tables.
RectAreaLightUniformsLib.init();

const LIGHT = "#ffe1b0";
/** Half the opening of a ceiling lamp's light, about 43 degrees. */
const SPOT_ANGLE = Math.PI / 4.2;
/** Where the pool of light on the floor lies: clear of rugs (at most 3 cm), or the two flicker. */
const POOL_Y = 3.5;

export const isLamp = (it: Item): boolean => !!it.icon && !!PRESET_BY_KEY[it.icon]?.isLightSource;

/** A lamp that's on, as numbers: where its bulb is, in the plan's space, and how it shines. */
export interface Lamp {
  x: number;
  y: number;
  z: number;
  /** Its longer and its shorter side. */
  size: number;
  narrow: number;
  /** Hangs from the ceiling or the wall, and shines down. */
  down: boolean;
}

export const lampOf = (it: Item, x: number, z: number, elevation: number): Lamp => ({
  x,
  // Near the shade, not at the foot.
  y: elevation + itemHeight(it) * 0.85,
  z,
  size: Math.max(it.width, it.length),
  narrow: Math.min(it.width, it.length),
  down: (it.layer ?? "main") === "wall",
});

/**
 * There's no bloom here, so a glow is layers of additive, unlit shapes, each larger and fainter:
 * they add up towards the middle, which reads as a soft glow rather than an edge.
 */
function glow(geometry: THREE.BufferGeometry, opacity: number): THREE.Mesh {
  const material = new THREE.MeshBasicMaterial({
    color: LIGHT,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  return new THREE.Mesh(geometry, material);
}

/** The light of one lamp. None casts shadows: many small ones flicker, and the sun owns them. */
export function buildLamp(lamp: Lamp): THREE.Group {
  const group = new THREE.Group();
  // A chandelier is brighter than a desk lamp, within limits.
  const strength = Math.min(2.4, Math.max(0.65, lamp.size / 38));

  if (lamp.down) {
    const spot = new THREE.SpotLight(LIGHT, 22 * strength, 500, SPOT_ANGLE, 0.95, 0.85);
    spot.position.set(lamp.x, lamp.y, lamp.z);
    spot.target.position.set(lamp.x, 0, lamp.z);
    group.add(spot, spot.target);

    // The soft wash of a lit panel, which has no beam at all.
    const side = Math.max(22, lamp.narrow * 0.9) * strength;
    const panel = new THREE.RectAreaLight(LIGHT, 18 * strength, side, side);
    panel.position.set(lamp.x, lamp.y, lamp.z);
    panel.rotation.x = -Math.PI / 2;
    group.add(panel);

    const radius = Math.tan(SPOT_ANGLE) * Math.max(lamp.y - POOL_Y, 1);
    const pool = glow(new THREE.CircleGeometry(radius, 32), Math.min(0.34, 0.26 * strength));
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(lamp.x, POOL_Y, lamp.z);
    group.add(pool);
  } else {
    const point = new THREE.PointLight(LIGHT, 7.5 * strength, Math.max(lamp.size, 60) * 18, 1.4);
    point.position.set(lamp.x, lamp.y, lamp.z);
    group.add(point);
  }

  const bulbRadius = Math.min(6, lamp.size * 0.1) * strength;
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(bulbRadius, 14, 14),
    new THREE.MeshBasicMaterial({ color: "#fffcf2" }),
  );
  const halos = [
    [2.2, 0.55],
    [3.8, 0.3],
    [6, 0.13],
  ].map(([times, opacity]) => glow(new THREE.SphereGeometry(bulbRadius * times, 14, 14), opacity));
  for (const mesh of [bulb, ...halos]) {
    mesh.position.set(lamp.x, lamp.y, lamp.z);
    group.add(mesh);
  }
  return group;
}
