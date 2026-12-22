import React, { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RectAreaLightUniformsLib } from "three/examples/jsm/lights/RectAreaLightUniformsLib.js";
import type { Item, KitModel, Opening, Point, PresetMaterial, RoomFlooring } from "@/types/planner";
import type { TranslationStrings } from "@/lib/planner-translations";
import { getDefaultHeight, resolveEffectiveElevation, PRESET_BY_KEY } from "@/lib/planner-presets";
import { resolveRenderMode, computeModelScale, KIT_MODEL_UNIT_SCALE } from "@/lib/kit-models";
import { generateProceduralParts, type ProceduralPart } from "@/lib/procedural-models";
import { wallSegments } from "@/lib/hallway-shapes";
import { isTranslucent, setMaterialTransparency, settleOpacity } from "@/lib/three-materials";
import { OPENING_GEOMETRY, isGlazedOpening, isWallOpening, openingLeaves } from "@/lib/openings";
import {
  DEFAULT_CEILING_HEIGHT,
  buildCeilingSurface,
  ceilingProfileAlongWall,
  dormerFootprints,
  dormerShell,
  profileIsFlatAtCeiling,
  type WallSlopeMap,
} from "@/lib/wall-slopes";
import { roofWindowGeometry, roofWindowLength, type RoofWindowGeometry } from "@/lib/roof-windows";
import { getFloorTexture } from "@/lib/floor-textures";
import { mulberry32 } from "@/lib/floor-materials";
import { closedSubIntervals, type WallOpenInterval } from "@/lib/room-adjacency";
import { useMobileViewOnly } from "@/hooks/use-mobile-view-only";
import { SlidersHorizontal } from "lucide-react";
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import { HoverTooltip } from "@/components/ui/hover-tooltip";

/**
 * A roof window in the slanted ceiling: glass in a frame, lying in the
 * slope's own plane over the hole buildCeilingSurface cut for it (both come
 * from roofWindowGeometry, so they meet exactly). Built in room cm --
 * (x, height, y) -- and moved into place by the caller.
 */
function buildRoofWindow(
  o: Opening,
  geo: RoofWindowGeometry,
  glassMat: THREE.MeshPhysicalMaterial,
): THREE.Group {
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

  const frameMat = new THREE.MeshStandardMaterial({
    color: o.color || "#475569",
    roughness: 0.7,
    metalness: 0.15,
  });
  const border = 5;
  const depth = 8;
  const rails: [number, number, number, number][] = [
    // [width, height, x, y] in the window's own plane
    [width, border, 0, length / 2 - border / 2],
    [width, border, 0, -length / 2 + border / 2],
    [border, length - 2 * border, -width / 2 + border / 2, 0],
    [border, length - 2 * border, width / 2 - border / 2, 0],
  ];
  for (const [w, h, x, y] of rails) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(w, h, depth), frameMat);
    rail.position.set(x, y, 0);
    rail.castShadow = true;
    group.add(rail);
  }
  const glass = new THREE.Mesh(
    new THREE.BoxGeometry(Math.max(1, width - 2 * border), Math.max(1, length - 2 * border), 2),
    glassMat.clone(),
  );
  // Fades like glass in the ceiling loop, not like the ceiling around it.
  glass.userData.isGlassPane = true;
  group.add(glass);
  return group;
}

// Module-level (not per-component-instance) cache of parsed Kenney Furniture
// Kit models, keyed by filename -- shared across every ThreeDView mount and
// every rebuild of the big scene-building effect below, which tears down
// and rebuilds the whole scene from scratch on almost any state change
// (item add/move/select, ...). Without this cache, that rebuild cadence
// would mean re-fetching and re-parsing the same .glb over and over.
// Cloning a cached THREE.Group (see the render loop below) is cheap and
// synchronous; only the FIRST time a given file is needed does an actual
// async load happen. A cloned instance's meshes still share the cached
// template's geometry/material objects (THREE.Object3D.clone() is a
// shallow clone), so they're tagged via userData.sharedFromKitCache and
// deliberately never disposed in this component's per-rebuild cleanup --
// only the box/cylinder path's genuinely-per-rebuild resources are.
const kitModelCache = new Map<string, THREE.Group>();
const kitModelLoading = new Set<string>();
const kitGltfLoader = new GLTFLoader();

// Kenney kit materials are flat-shaded MeshStandardMaterials with no baked
// color texture (confirmed by inspecting the actual .glb files -- no
// material anywhere in this kit has a `.map`), so "tinting" a model to an
// item's chosen 2D color is just swapping each material's own `.color`,
// no texture math needed. Every placed instance of a given kit file shares
// the SAME material objects as the cached template above (Object3D.clone()
// deep-clones the node graph but not geometry/material), so a tinted
// material has to be its own clone -- cached here per (original material,
// target color) pair so re-tinting the same combination across multiple
// instances/rebuilds reuses one object instead of leaking a fresh
// MeshStandardMaterial every time. Lives for the app session, same as
// kitModelCache -- never explicitly disposed, which is safe for the same
// reason skipping disposal of the cached template's own materials is safe
// (see `sharedFromKitCache` below): a small, bounded, frequently-reused set
// of (file's material x recolor) combinations, not one-off garbage.
const tintedMaterialCache = new Map<string, THREE.Material>();

/** Deterministic 32-bit string hash (FNV-1a) -- turns a cache/seed key like
 * `"wood|#8b5e34"` into the numeric seed mulberry32 needs. Any stable
 * function would do; FNV-1a is simple, fast, and has good enough
 * distribution that two different (type, color) pairs essentially never
 * land on visibly-similar noise. */
function hashSeed(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function hasColorProp(m: THREE.Material): m is THREE.Material & { color: THREE.Color } {
  return "color" in m;
}

/** Returns a version of `material` (or, for a multi-material mesh, each
 * entry in the array) with its `.color` set to `colorHex` -- everything
 * else (metalness, roughness, and so on) is left exactly as Kenney
 * authored it, so a tinted metal part still reads as metal, just a
 * different hue, rather than being flattened to a flat matte color. */
function tintKitMaterial(
  material: THREE.Material | THREE.Material[],
  colorHex: string,
): THREE.Material | THREE.Material[] {
  if (Array.isArray(material))
    return material.map((m) => tintKitMaterial(m, colorHex) as THREE.Material);
  const key = `${material.uuid}|${colorHex}`;
  const cached = tintedMaterialCache.get(key);
  if (cached) return cached;
  const tinted = material.clone();
  if (hasColorProp(tinted)) tinted.color.set(colorHex);
  tintedMaterialCache.set(key, tinted);
  return tinted;
}

// RectAreaLight needs its LTC (linearly transformed cosine) lookup tables
// registered once before any RectAreaLight is used, per the three.js manual
// (https://threejs.org/manual/#en/lights) -- done once at module load
// rather than inside the per-mount scene effect below, since it's global,
// idempotent shader setup rather than per-scene state.
RectAreaLightUniformsLib.init();

function loadKitModelIntoCache(file: string, onLoaded: () => void) {
  if (kitModelCache.has(file) || kitModelLoading.has(file)) return;
  kitModelLoading.add(file);
  kitGltfLoader.load(
    `/models/kenney/${file}`,
    (gltf) => {
      kitModelCache.set(file, gltf.scene);
      kitModelLoading.delete(file);
      onLoaded();
    },
    undefined,
    (err) => {
      console.error(`Failed to load Kenney kit model "${file}"`, err);
      kitModelLoading.delete(file);
    },
  );
}

// Re-exported for existing consumers (e.g. InspectorSection.tsx imports
// this from "../ThreeDView") -- the implementation now lives in
// planner-presets.ts, next to the catalog data it reads from, so it can be
// unit-tested without needing to load this file's Three.js/JSX code.
export { getDefaultHeight, resolveEffectiveElevation };

/**
 * One room/hallway's worth of geometry to render, in the SAME shared
 * floor-plan coordinate space room-adjacency.ts's globalCorners() and the
 * multi-room overview already use: `corners` are LOCAL (0..width x
 * 0..length, rotation already baked in -- see rotateRoomLayout), and `x`/`y`
 * is that room's own offset into the shared space. A lone single-room view
 * (CanvasArea.tsx) just passes one instance with x=0, y=0, which makes every
 * position/offset calculation below collapse back to exactly the original
 * single-room math -- this is what lets one code path serve both the
 * single-room 3D view and the whole-apartment 3D view (see
 * MultiRoomCanvas.tsx) without duplicating any Three.js scene-building
 * logic.
 */
export interface RoomInstance3D {
  id: string;
  x: number; // cm, offset into the shared floor-plan space (0 for a standalone single room)
  y: number;
  width: number; // cm -- this instance's own local bounding-box width
  length: number; // cm -- this instance's own local bounding-box length
  corners: Point[]; // LOCAL corners (0..width, 0..length frame)
  items: Item[];
  openings: Opening[];
  wallColors: Record<string, string>;
  // Open interval(s) per wall (wallColorKey() format) -- see
  // room-adjacency.ts. The span(s) covered get no geometry at all (not
  // even a wide doorway), a true archway through to whatever is on the
  // other side; the rest of that same wall still extrudes normally.
  openWalls: Map<string, WallOpenInterval[]>;
  // Floor surface material + tint -- see RoomFlooring in types/planner.ts.
  // Missing/undefined (rooms saved before this feature existed) falls back
  // to DEFAULT_FLOORING wherever this is read (see getFloorTexture below).
  flooring?: RoomFlooring;
  // Floor-to-ceiling height in cm. Absent falls back to
  // DEFAULT_CEILING_HEIGHT, which is the value this file used to hardcode.
  ceilingHeight?: number;
  // Sloped ceilings, keyed like wallColors -- see lib/wall-slopes.ts.
  // Absent/empty means a flat ceiling.
  wallSlopes?: WallSlopeMap;
}

interface ThreeDViewProps {
  t: TranslationStrings;
  lang: string;
  rooms: RoomInstance3D[];
  selectedIds: Set<string>;
  isDark?: boolean;
}

function parseColor(hex: string): { r: number; g: number; b: number } {
  let cleanHex = hex.replace("#", "");
  if (cleanHex.length === 3) {
    cleanHex = cleanHex[0] + cleanHex[0] + cleanHex[1] + cleanHex[1] + cleanHex[2] + cleanHex[2];
  }
  const num = parseInt(cleanHex, 16) || 0;
  return {
    r: num >> 16,
    g: (num >> 8) & 0x00ff,
    b: num & 0x0000ff,
  };
}

function darkenColor(hex: string, percent: number): string {
  const { r, g, b } = parseColor(hex);
  const factor = 1 - percent;
  const R = Math.round(r * factor);
  const G = Math.round(g * factor);
  const B = Math.round(b * factor);
  return `#${((1 << 24) + (R << 16) + (G << 8) + B).toString(16).slice(1)}`;
}

function lightenColor(hex: string, percent: number): string {
  const { r, g, b } = parseColor(hex);
  const R = Math.round(r + (255 - r) * percent);
  const G = Math.round(g + (255 - g) * percent);
  const B = Math.round(b + (255 - b) * percent);
  return `#${((1 << 24) + (R << 16) + (G << 8) + B).toString(16).slice(1)}`;
}

/**
 * Subtracts a list of "open" spans (auto-detected touching-neighbor
 * archways -- see room-adjacency.ts) from a list of wall-chunk segments,
 * splitting any segment an open span crosses into the parts that survive.
 * Deliberately separate from closedSubIntervals (hallway-shapes.ts's
 * counterpart, which starts from a single 0..length span): here the input
 * segments are already whatever's left after door/window carving, each
 * with its own start/end, not necessarily contiguous or zero-based.
 */
function subtractOpenSpans(
  segments: { start: number; end: number }[],
  openSpans: { start: number; end: number }[],
): { start: number; end: number }[] {
  if (openSpans.length === 0) return segments;
  const result: { start: number; end: number }[] = [];
  for (const seg of segments) {
    let cursor = seg.start;
    const relevant = openSpans
      .filter((o) => o.end > seg.start && o.start < seg.end)
      .sort((a, b) => a.start - b.start);
    for (const o of relevant) {
      const s = Math.max(seg.start, o.start);
      const e = Math.min(seg.end, o.end);
      if (s > cursor) result.push({ start: cursor, end: s });
      cursor = Math.max(cursor, e);
    }
    if (cursor < seg.end) result.push({ start: cursor, end: seg.end });
  }
  return result;
}

// Which procedural canvas pattern (if any) a material gets, applied on top
// of the item's own base color. Plain PBR-only materials (metal, ceramic,
// glass, plastic) intentionally have no entry here -- their premium look
// comes entirely from the metalness/roughness/transparency tuning in
// getMaterialParams below, not a drawn texture.
type TextureType = "wood" | "fabric" | "leather" | "plant" | "rug" | "stone";

function buildProceduralTexture(
  type: TextureType,
  baseColor: string,
  rng: () => number,
): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return new THREE.Texture();

  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, 256, 256);

  if (type === "wood") {
    // Warm, organic wood grain lines
    ctx.strokeStyle = darkenColor(baseColor, 0.12);
    ctx.lineWidth = 2.5;
    for (let i = -20; i < 276; i += 12) {
      ctx.beginPath();
      for (let y = 0; y <= 256; y += 8) {
        const wave = Math.sin(y * 0.03 + i * 0.05) * 5 + Math.cos(y * 0.01) * 2;
        const x = i + wave + (rng() - 0.5) * 0.5;
        if (y === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  } else if (type === "fabric") {
    // Cross-weave textile texture
    ctx.strokeStyle = darkenColor(baseColor, 0.08);
    ctx.lineWidth = 0.8;
    for (let i = 0; i < 256; i += 6) {
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(256, i);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 256);
      ctx.stroke();
    }
  } else if (type === "plant") {
    // Speckled leafy structure
    ctx.fillStyle = darkenColor(baseColor, 0.15);
    for (let i = 0; i < 400; i++) {
      const rx = rng() * 256;
      const ry = rng() * 256;
      const rSize = 3 + rng() * 8;
      ctx.beginPath();
      ctx.ellipse(rx, ry, rSize, rSize / 2, rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (type === "rug") {
    // Dotted rug fibers
    for (let i = 0; i < 4000; i++) {
      const rx = rng() * 256;
      const ry = rng() * 256;
      ctx.fillStyle = rng() > 0.5 ? darkenColor(baseColor, 0.07) : lightenColor(baseColor, 0.07);
      ctx.fillRect(rx, ry, 2, 2);
    }
  } else if (type === "leather") {
    // Soft mottled hide grain -- low-contrast blotches plus a fine scatter
    // of tiny creases, unlike fabric's uniform crosshatch weave.
    ctx.globalAlpha = 0.15;
    ctx.fillStyle = darkenColor(baseColor, 0.1);
    for (let i = 0; i < 90; i++) {
      const rx = rng() * 256;
      const ry = rng() * 256;
      const rSize = 10 + rng() * 22;
      ctx.beginPath();
      ctx.ellipse(rx, ry, rSize, rSize * (0.6 + rng() * 0.4), rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = darkenColor(baseColor, 0.2);
    ctx.lineWidth = 0.6;
    for (let i = 0; i < 140; i++) {
      const rx = rng() * 256;
      const ry = rng() * 256;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx + (rng() - 0.5) * 6, ry + (rng() - 0.5) * 6);
      ctx.stroke();
    }
  } else if (type === "stone") {
    // Marble-style veining -- a handful of long, thin, softly wandering
    // light/dark streaks over the base color.
    for (let i = 0; i < 6; i++) {
      let x = rng() * 256;
      let y = rng() * 256;
      ctx.strokeStyle = rng() > 0.5 ? lightenColor(baseColor, 0.25) : darkenColor(baseColor, 0.2);
      ctx.lineWidth = 0.5 + rng() * 1.5;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let seg = 0; seg < 8; seg++) {
        x += (rng() - 0.5) * 60;
        y += (rng() - 0.5) * 60;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

// Keyed by `${type}|${baseColor}`, mirroring floor-textures.ts's
// textureCache convention -- every item using the same (material type,
// color) pair is visually identical anyway, so sharing one texture avoids
// rebuilding (and re-randomizing) it per item, per rebuild. Never disposed,
// same reasoning as tintedMaterialCache above: a small, bounded, session-
// lifetime set, not one-off garbage -- and nothing in this component's
// cleanup ever calls `.map.dispose()` on a material's texture (only
// `material.dispose()`, which doesn't cascade to it), so caching introduces
// no new disposal hazard.
const proceduralTextureCache = new Map<string, THREE.Texture>();

/**
 * The item's SIDE material's texture (see the call site below) -- the
 * (expensive, previously non-deterministic) canvas drawing is cached and
 * seeded by `type`+`baseColor` alone, so it neither reshuffles on every 3D
 * scene rebuild nor differs between two items of the same material and
 * color. Deliberately not seeded by the item's id: two identical oak desks
 * should share one grain pattern, not get two different ones (see
 * mulberry32's doc comment in floor-materials.ts for why stable noise
 * matters here at all).
 *
 * Returns a `.clone()` of the cached texture, NOT the cached instance
 * itself -- the call site sets `.repeat` from the item's own width/length,
 * which varies between items that otherwise share a cache key (a 160cm oak
 * desk and a 40cm oak side table), so mutating the shared instance directly
 * would make whichever item rendered last win for every other item on
 * screen. `Texture.clone()` is cheap: the clone shares the same
 * already-drawn canvas `.image` (no redraw), it just gets its own
 * `.repeat`/`.offset`/GPU upload -- the same per-item Texture-object
 * lifecycle this code always had, so the existing (never-explicit-dispose)
 * handling of item textures is unchanged.
 */
function getProceduralTexture(type: TextureType, baseColor: string): THREE.Texture {
  const key = `${type}|${baseColor}`;
  let base = proceduralTextureCache.get(key);
  if (!base) {
    const rng = mulberry32(hashSeed(key));
    base = buildProceduralTexture(type, baseColor, rng);
    proceduralTextureCache.set(key, base);
  }
  const instance = base.clone();
  instance.needsUpdate = true;
  return instance;
}

/**
 * Maps a preset's explicit `material` hint (see Preset.material in
 * types/planner.ts) to concrete PBR parameters for the item's 3D mesh --
 * this replaces an earlier version that *guessed* a material from keywords
 * in the item's icon key/name (which had real gaps: several wood/fabric/
 * metal pieces fell through to a flat generic material, and a "bed"
 * keyword match on "bunk-bed" wrongly applied an upholstery fabric
 * texture). `undefined` (legacy custom boxes with no catalog key at all)
 * falls back to the same plain default the old heuristic used when nothing
 * matched.
 */
function getMaterialParams(material?: PresetMaterial): {
  textureType: TextureType | null;
  metalness: number;
  roughness: number;
  transparent?: boolean;
  opacity?: number;
} {
  switch (material) {
    case "wood":
      return { textureType: "wood", metalness: 0, roughness: 0.7 };
    case "fabric":
      return { textureType: "fabric", metalness: 0.05, roughness: 0.95 };
    case "leather":
      return { textureType: "leather", metalness: 0.08, roughness: 0.55 };
    case "metal":
      // Physically-accurate metal (metalness ~0.9) relies almost entirely on
      // reflected environment light for its visible color -- this scene has
      // no environment/reflection map, only ambient+directional+hemisphere
      // lights, so at that metalness ANY base color (including a custom
      // tint) rendered as near-black regardless of what it actually was.
      // Dialed back to a "brushed metal" compromise that still reads as
      // metal (shinier/harder than plastic) while keeping the item's actual
      // color visible under this renderer's lighting.
      return { textureType: null, metalness: 0.4, roughness: 0.35 };
    case "ceramic":
      // Glossy porcelain -- very low roughness for a wet-look sheen
      // instead of the flat matte white boxes toilets/tubs/vases used to
      // render as.
      return { textureType: null, metalness: 0.05, roughness: 0.12 };
    case "stone":
      return { textureType: "stone", metalness: 0.05, roughness: 0.3 };
    case "glass":
      return {
        textureType: null,
        metalness: 0.1,
        roughness: 0.05,
        transparent: true,
        opacity: 0.55,
      };
    case "plant":
      return { textureType: "plant", metalness: 0, roughness: 0.6 };
    case "rug":
      return { textureType: "rug", metalness: 0, roughness: 0.95 };
    case "plastic":
      return { textureType: null, metalness: 0.05, roughness: 0.5 };
    default:
      return { textureType: null, metalness: 0.1, roughness: 0.5 };
  }
}

/** Shifts `hex` toward black (negative) or white (positive) by |offset| (0..1). 0 returns hex unchanged. */
function shadeColor(hex: string, offset: number): string {
  if (offset === 0) return hex;
  return offset < 0 ? darkenColor(hex, -offset) : lightenColor(hex, offset);
}

const UNIT_CYLINDER_GEO = new THREE.CylinderGeometry(0.5, 0.5, 1, 16);
const UNIT_CONE_GEO = new THREE.ConeGeometry(0.5, 1, 16);
const UNIT_SPHERE_GEO = new THREE.SphereGeometry(0.5, 12, 10);

/**
 * Builds a THREE.Group from a preset's procedural part list (see
 * src/lib/procedural-models.ts) -- one Mesh per part, each with its own
 * (never shared/cached) geometry and material so the existing per-rebuild
 * scene.traverse() disposal in this component's cleanup handles them
 * exactly like the plain box path already does, with no special-casing
 * needed (unlike the Kenney kit-model path, which shares cached geometry
 * across instances and must opt out of that same disposal via
 * userData.sharedFromKitCache).
 */
function buildProceduralGroup(
  parts: ProceduralPart[],
  baseColor: string,
  materialParams: ReturnType<typeof getMaterialParams>,
): THREE.Group {
  const group = new THREE.Group();
  for (const part of parts) {
    const geometry =
      part.shape === "box"
        ? new THREE.BoxGeometry(part.sx, part.sy, part.sz)
        : part.shape === "cylinder"
          ? UNIT_CYLINDER_GEO.clone()
          : part.shape === "cone"
            ? UNIT_CONE_GEO.clone()
            : UNIT_SPHERE_GEO.clone();
    if (part.shape !== "box") {
      geometry.scale(part.sx, part.sy, part.sz);
    }
    const color = shadeColor(baseColor, part.colorOffset ?? 0);
    const material = new THREE.MeshStandardMaterial({
      color,
      roughness: materialParams.roughness,
      metalness: materialParams.metalness,
      transparent: materialParams.transparent ?? false,
      opacity: materialParams.opacity ?? 1,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(part.x, part.y, part.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

const LABEL_HEIGHT_CM = 10;
const LABEL_GAP_CM = 12;

/** An item's name on a small pill that always faces the camera and shows through walls. */
function buildLabelSprite(text: string, isDark: boolean): THREE.Sprite {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  const font = "600 40px ui-sans-serif, system-ui, sans-serif";
  ctx.font = font;
  canvas.width = Math.ceil(ctx.measureText(text).width) + 48;
  canvas.height = 68;
  // Setting the size resets the context.
  ctx.font = font;
  ctx.fillStyle = isDark ? "rgba(15, 23, 42, 0.85)" : "rgba(255, 255, 255, 0.9)";
  ctx.beginPath();
  ctx.roundRect(0, 0, canvas.width, canvas.height, 34);
  ctx.fill();
  ctx.fillStyle = isDark ? "#f8fafc" : "#0f172a";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 2);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false }));
  sprite.scale.set((LABEL_HEIGHT_CM * canvas.width) / canvas.height, LABEL_HEIGHT_CM, 1);
  sprite.renderOrder = 10;
  return sprite;
}

export function ThreeDView({ t, lang, rooms, selectedIds, isDark = false }: ThreeDViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // View settings state
  // Off to begin with: names over every item crowd the view it opens on.
  const [showNames, setShowNames] = useState(false);
  const [wallFadeOpacity, setWallFadeOpacity] = useState(0.25);
  const [sunlightEnabled, setSunlightEnabled] = useState(true);
  const [sunlightAngle, setSunlightAngle] = useState(45);
  // Whether each room's floor mesh (see the flooring feature) renders at
  // all -- on by default, an escape hatch for anyone who prefers the bare
  // grid. Session-only view setting, like every other toggle in this
  // panel, and shared by both the single-room and whole-apartment 3D
  // views since they're both this same component (see RoomInstance3D).
  const [showFlooring, setShowFlooring] = useState(true);
  // Ceilings default OFF: today's open-topped look is what every existing
  // room was authored against, and closing one darkens the interior. As a
  // deliberate toggle it only has to look good when someone asks for it --
  // which is what keeps a full lighting overhaul off the critical path.
  const [showCeiling, setShowCeiling] = useState(false);

  // Toggleable "mood lighting" for lamp/ceiling-light/sconce-style items
  // (see Preset.isLightSource) -- an opt-in accent on top of the ambient/
  // sun/hemisphere fill lighting above, off by default like the other
  // additive view toggles in this panel. Deliberately session-only state
  // (not persisted onto Item/localStorage): which lamps are lit is a mood
  // you set while looking at the 3D view, not room layout data. `lightsOff`
  // tracks exceptions to "every light source is on" -- an item id in the
  // set means that one specific fixture has been switched off.
  const [lightingEnabled, setLightingEnabled] = useState(false);
  const [lightsOff, setLightsOff] = useState<Set<string>>(new Set());
  const toggleItemLight = (id: string) => {
    setLightsOff((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Every currently-placed light-fixture item, across every room instance
  // (a lone single-room view's `rooms` is just a one-element list -- see
  // RoomInstance3D's doc comment) -- drives the per-item toggle list below.
  const lightSourceItems = useMemo(
    () =>
      rooms.flatMap((room) =>
        room.items
          .filter((it) => it.icon && PRESET_BY_KEY[it.icon]?.isLightSource)
          .map((it) => ({ id: it.id, name: it.name })),
      ),
    [rooms],
  );

  // Mobile "view only" mode (see useMobileViewOnly): the always-visible "3D
  // View Controls" panel becomes a togglable bottom sheet. Every toggle in
  // it is a genuine view option (labels, sunlight, wall opacity), not an
  // editing tool, so unlike CanvasArea's 2D panel nothing needs to be
  // dropped for mobile -- just the presentation changes.
  const { isMobileViewOnly } = useMobileViewOnly();
  const [mobileControlsOpen, setMobileControlsOpen] = useState(false);

  // Bumped whenever a Kenney kit model this render needed wasn't cached yet
  // finishes loading, so the main scene-building effect below reruns and
  // picks it up from kitModelCache -- see loadKitModelIntoCache above.
  const [kitModelVersion, setKitModelVersion] = useState(0);

  // References for live updates without scene rebuilds
  const dirLightRef = useRef<THREE.DirectionalLight | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const wallFadeOpacityRef = useRef<number>(0.25);
  // Lets the separate "Toggleable Light Sources" effect below reuse the
  // exact same THREE.Scene the main effect built, instead of needing its
  // own -- see that effect's doc comment for why this exists.
  const sceneRef = useRef<THREE.Scene | null>(null);
  // Camera position + orbit target from the run of the main effect that's
  // about to be torn down, captured in that effect's own cleanup (see
  // below) and reapplied the next time it sets up a camera -- so a scene
  // rebuild (triggered by e.g. isDark, selectedIds, or anything else in
  // that effect's dependency list) restores the exact framing the user
  // had instead of snapping back to the computed default view every time.
  // Left null only before the very first mount, when there's nothing to
  // restore yet.
  const savedCameraStateRef = useRef<{
    position: THREE.Vector3;
    target: THREE.Vector3;
  } | null>(null);

  // The overall bounding box of every room instance's real placed shape
  // (each instance's LOCAL corners translated by its own x/y, exactly like
  // globalCorners() in room-adjacency.ts), which the whole scene is
  // centered and sized against instead of a single room's own width/length.
  // For the single-room call site (one instance at x=0,y=0) this reduces
  // to exactly [0,width] x [0,length] -- i.e. centerX/centerZ come out to
  // roomW/2 and roomL/2 and totalW/totalL come out to roomW/roomL, so every
  // camera/light/fade calculation below behaves identically to before.
  const sceneBounds = useMemo(() => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const room of rooms) {
      if (!room.corners || room.corners.length < 3) continue;
      for (const c of room.corners) {
        const gx = room.x + c.x;
        const gz = room.y + c.y;
        if (gx < minX) minX = gx;
        if (gx > maxX) maxX = gx;
        if (gz < minZ) minZ = gz;
        if (gz > maxZ) maxZ = gz;
      }
    }
    if (!isFinite(minX)) {
      return { centerX: 0, centerZ: 0, totalW: 100, totalL: 100 };
    }
    return {
      centerX: (minX + maxX) / 2,
      centerZ: (minZ + maxZ) / 2,
      totalW: Math.max(1, maxX - minX),
      totalL: Math.max(1, maxZ - minZ),
    };
  }, [rooms]);

  // Sync state values with refs for animation loop / effects
  useEffect(() => {
    wallFadeOpacityRef.current = wallFadeOpacity;
  }, [wallFadeOpacity]);

  useEffect(() => {
    if (dirLightRef.current) {
      dirLightRef.current.visible = sunlightEnabled;
      const rad = (sunlightAngle * Math.PI) / 180;
      dirLightRef.current.position.set(
        Math.cos(rad) * sceneBounds.totalW,
        350,
        Math.sin(rad) * sceneBounds.totalL,
      );
    }
  }, [sunlightEnabled, sunlightAngle, sceneBounds]);

  // Reset Camera View Helper
  const resetCamera = () => {
    if (cameraRef.current && controlsRef.current) {
      cameraRef.current.position.set(
        sceneBounds.totalW * 0.8,
        Math.max(sceneBounds.totalW, sceneBounds.totalL) * 1.2,
        sceneBounds.totalL * 1.2,
      );
      controlsRef.current.target.set(0, 0, 0);
      controlsRef.current.update();
    }
  };

  // Keyboard controls listener (Arrow panning & Esc/0 reset)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!cameraRef.current || !controlsRef.current) return;

      // Don't hijack arrow keys away from a focused form control -- the
      // "3D View Controls" panel has real <input type="range"> sliders
      // (sunlight angle, wall fade opacity) that natively respond to
      // arrow keys themselves. Without this check, focusing one of those
      // and pressing an arrow key panned the camera AND (since the key is
      // always preventDefault()'d below) silently ate the slider's own
      // native arrow-key nudge -- mirrors the same focused-input guard
      // use-room-planner.ts's 2D keyboard handler already has.
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      const camera = cameraRef.current;
      const controls = controlsRef.current;

      // Check for arrow keys (panning camera target in X-Z space)
      const speed = e.shiftKey ? 30 : 10; // Pan faster with shift key

      const forward = new THREE.Vector3();
      camera.getWorldDirection(forward);
      forward.y = 0; // lock to horizontal plane
      forward.normalize();

      const right = new THREE.Vector3();
      right.crossVectors(forward, camera.up);
      right.y = 0;
      right.normalize();

      const moveDir = new THREE.Vector3();

      if (e.key === "ArrowUp") {
        moveDir.addScaledVector(forward, speed);
      } else if (e.key === "ArrowDown") {
        moveDir.addScaledVector(forward, -speed);
      } else if (e.key === "ArrowLeft") {
        moveDir.addScaledVector(right, -speed);
      } else if (e.key === "ArrowRight") {
        moveDir.addScaledVector(right, speed);
      } else if (e.key === "Escape" || e.key === "0") {
        resetCamera();
        e.preventDefault();
        return;
      } else {
        return; // ignore other keys
      }

      e.preventDefault();

      // Translate camera position and controls target coordinates together
      camera.position.add(moveDir);
      controls.target.add(moveDir);
      controls.update();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sceneBounds]);

  // Main Three.js Scene Setup Effect
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas || rooms.length === 0) return;

    const { centerX, centerZ, totalW, totalL } = sceneBounds;

    // --- Scene Setup ---
    const scene = new THREE.Scene();
    sceneRef.current = scene;
    scene.background = new THREE.Color(isDark ? "#0f172a" : "#f8fafc"); // slate-900 vs slate-50

    // --- Camera Setup ---
    const width = container.clientWidth;
    const height = container.clientHeight;
    const camera = new THREE.PerspectiveCamera(45, width / height, 10, 5000);
    // Restore the view the user had before this rebuild if we have one
    // saved (see savedCameraStateRef's doc comment); only fall back to the
    // computed default framing on the very first mount.
    if (savedCameraStateRef.current) {
      camera.position.copy(savedCameraStateRef.current.position);
    } else {
      camera.position.set(totalW * 0.8, Math.max(totalW, totalL) * 1.2, totalL * 1.2);
    }
    cameraRef.current = camera;

    // --- Renderer Setup ---
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // --- Controls Setup ---
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.maxPolarAngle = Math.PI / 2 - 0.05; // Don't go below floor level
    controls.minDistance = 50;
    controls.maxDistance = 1500;
    if (savedCameraStateRef.current) {
      controls.target.copy(savedCameraStateRef.current.target);
    } else {
      controls.target.set(0, 0, 0);
    }
    controls.update();
    controlsRef.current = controls;

    // --- Lighting ---
    // A closed ceiling blocks the sky/sun contribution that lights an
    // open-topped room, so lift the ambient floor when one is shown.
    // Cheap compensation, deliberately not a full relight -- see the
    // proposal's phase 4b.
    const ceilingAmbientBoost = showCeiling ? 1.45 : 1;
    const ambientLight = new THREE.AmbientLight(
      "#ffffff",
      (isDark ? 0.45 : 0.65) * ceilingAmbientBoost,
    );
    scene.add(ambientLight);

    const dirLight = new THREE.DirectionalLight("#ffffff", 0.85);
    const rad = (sunlightAngle * Math.PI) / 180;
    dirLight.position.set(Math.cos(rad) * totalW, 350, Math.sin(rad) * totalL);
    dirLight.visible = sunlightEnabled;
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 2048;
    dirLight.shadow.mapSize.height = 2048;
    dirLight.shadow.camera.near = 10;
    dirLight.shadow.camera.far = 1000;

    // Dynamic shadow camera boundaries based on overall scene size
    const d = Math.max(totalW, totalL) * 0.8;
    dirLight.shadow.camera.left = -d;
    dirLight.shadow.camera.right = d;
    dirLight.shadow.camera.top = d;
    dirLight.shadow.camera.bottom = -d;
    dirLight.shadow.bias = -0.0005;
    scene.add(dirLight);
    dirLightRef.current = dirLight;

    // Soft sky light to simulate indirect daylight
    const hemiLight = new THREE.HemisphereLight(
      isDark ? "#1e1b4b" : "#bae6fd", // indigo-950 vs sky-200
      isDark ? "#0f172a" : "#fed7aa", // slate-900 vs orange-200
      isDark ? 0.15 : 0.25,
    );
    scene.add(hemiLight);

    // Floor plane geometry removed as requested to leave only the grid helper
    // Grid helper (extended to cover a massive 80x80m layout space)
    const maxDim = 8000;
    const gridColor1 = isDark ? "#475569" : "#94a3b8"; // slate-600 vs slate-400
    const gridColor2 = isDark ? "#1e293b" : "#cbd5e1"; // slate-800 vs slate-200
    const gridHelper = new THREE.GridHelper(
      maxDim,
      Math.round(maxDim / 50),
      gridColor1,
      gridColor2,
    );
    // Pushed well below true floor level (0) rather than just barely below
    // it -- "under" layer items (rugs/mats, see Preset.h in
    // planner-presets.ts) sit as low as 0.5cm tall starting right at y=0,
    // so the floor mesh below needs to stay just barely above 0 to clear
    // them, which only leaves room for the grid if the grid moves further
    // down instead of the floor moving further up.
    gridHelper.position.y = -2;
    scene.add(gridHelper);

    // --- Draw segmented walls with door/window openings ---
    // NOTE: wall HEIGHT is per-room (see `wallHeight` inside the room loop
    // below) -- rooms carry their own ceilingHeight now. Thickness stays
    // global; nothing has ever varied it per room.
    const wallThickness = 6; // cm
    const wallMat = new THREE.MeshStandardMaterial({
      color: "#f1f5f9", // slate-100
      roughness: 0.9,
      metalness: 0.05,
    });

    const glassMat = new THREE.MeshPhysicalMaterial({
      color: "#0ea5e9", // sky-500 tint
      transparent: true,
      opacity: 0.45,
      roughness: 0.1,
      transmission: 0.6,
      thickness: 1.5,
    });

    const woodMat = new THREE.MeshStandardMaterial({
      color: "#a16207", // yellow-700
      roughness: 0.6,
    });

    // Calculate wall directions and intersection angles to get clean joint offsets
    const getUnitVector = (p1: Point, p2: Point) => {
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const len = Math.sqrt(dx * dx + dy * dy);
      if (len <= 0.1) return { x: 1, y: 0 };
      return { x: dx / len, y: dy / len };
    };

    const halfThick = wallThickness / 2;

    const walls: {
      group: THREE.Group;
      currentOpacity: number;
      normal: { x: number; z: number };
      mid: { x: number; z: number };
      // Camera-fade blocking threshold, scaled to THIS instance's own size
      // (not the whole scene) -- see the generic fade test in the
      // animation loop below.
      fadeThreshold: number;
      // Sticky "is this wall currently faded" state, used to add
      // hysteresis around fadeThreshold in the animation loop below --
      // without it, a camera sitting almost exactly on the threshold
      // (e.g. orbiting near a wall, or two coincident walls whose
      // thresholds differ by a hair) flips this every frame, and the
      // opacity lerp below just chases a target that's itself flickering.
      isBlockingState: boolean;
    }[] = [];

    // Ceilings fade on a much simpler rule than walls (see the animation
    // loop): a wall asks "is the camera outside my plane", a ceiling only
    // asks "is the camera above me" -- which is exactly the difference
    // between looking at a floor plan from outside and standing in the room.
    const ceilings: {
      group: THREE.Group;
      currentOpacity: number;
      height: number;
      isBlockingState: boolean;
    }[] = [];

    // Every room/hallway instance builds its own walls independently, each
    // offset by its own x/y into the shared scene (0 for a standalone
    // single-room view) and centered against the OVERALL scene bounds
    // rather than its own half-width/half-length -- this is the only real
    // change from the single-room version of this function: every other
    // wall-building/opening-carving/mitre-joint calculation below is
    // untouched.
    for (const [roomIndex, room] of rooms.entries()) {
      const isPolygonRoom = room.corners.length !== 4;
      // This room's own floor-to-ceiling height. Everything below that used
      // to read a single module-level 240 -- wall segments, and the lintel
      // maths above doors and windows -- now scales with it automatically,
      // since buildWallSegments is defined inside this loop and closes over
      // it.
      const wallHeight = room.ceilingHeight ?? DEFAULT_CEILING_HEIGHT;

      // --- Floor mesh (wood/tile/concrete/carpet/etc, see floor-textures.ts) ---
      // Built directly from this room's own corners (works for both plain
      // rectangles and polygon hallways alike), positioned flush with the
      // wall footprint the same way every wall segment below is: offset by
      // this instance's own room.x/y, then re-centered against the OVERALL
      // scene bounds (centerX/centerZ), never its own half-width/length.
      if (showFlooring) {
        const shape = new THREE.Shape(room.corners.map((c) => new THREE.Vector2(c.x, c.y)));
        const floorGeo = new THREE.ShapeGeometry(shape);
        // ShapeGeometry's default UVs are the shape's own (x,y) in its local
        // units (cm here) -- NOT normalized to 0..1 -- so repeat must divide
        // by the texture's tile size in cm to land one tile per tileW/tileH
        // block, matching the 2D SVG view's own tiling.
        const { texture, tileW, tileH } = getFloorTexture(room.flooring);
        const floorMat = new THREE.MeshStandardMaterial({
          map: texture,
          roughness: 0.85,
          metalness: 0.02,
          side: THREE.DoubleSide,
          // NOTE: deliberately no polygonOffset here. It was added earlier
          // to fight z-fighting against the grid helper, but polygonOffset
          // scales with each polygon's own screen-space depth slope --
          // for a large floor plane viewed at an oblique/grazing angle
          // that slope is much bigger than a small rug's, so it pulled
          // the floor's effective depth in front of the (geometrically
          // higher) rug and hid it, except when looking straight down
          // (slope ~0). The grid helper now sits 2 full units below the
          // floor (gridHelper.position.y, set earlier in this effect),
          // which is plenty of real separation on its own -- no
          // artificial offset needed.
        });
        const floorTex = floorMat.map!;
        floorTex.repeat.set(1 / tileW, 1 / tileH);
        floorTex.needsUpdate = true;
        const floorMesh = new THREE.Mesh(floorGeo, floorMat);
        // Shape lives in the XY plane by default; rotate +90 about X so it
        // lies flat with shape-Y mapping to world +Z -- matching every
        // other room-local-y -> world-Z conversion in this file (e.g.
        // buildWallSegments below uses `room.y + pt.y - centerZ` with no
        // sign flip).
        floorMesh.rotation.x = Math.PI / 2;
        // Just barely above true floor level (0), NOT pulled up toward the
        // grid -- the thinnest "under" layer items (rugs/mats) are only
        // 0.5cm tall and sit right at y=0, so anything much higher than
        // this would sit level with or above their top surface and hide
        // them under the opaque floor plane (the actual bug report this
        // fixes). The grid helper moved down to y=-2 instead (see above)
        // to keep a large, z-fighting-safe gap on the other side.
        floorMesh.position.set(room.x - centerX, 0.05, room.y - centerZ);
        floorMesh.receiveShadow = true;
        scene.add(floorMesh);
      }

      // --- Ceiling (flat, or following this room's Dachschrägen) ---
      // Built from the same polygon as the floor, so polygon/hallway rooms
      // work for free. Unlike the floor it is NOT a rotated flat plane:
      // vertex heights vary across a sloped room, so the surface is built
      // directly in (x, height, z) and needs no rotation at all.
      //
      // This is the piece that makes a slope legible in 3D. Without it a
      // Dachschräge reads as "one wall is oddly short" rather than a roof.
      if (showCeiling) {
        // Roof windows are holes in the roof plane (cut exactly, like the
        // dormers buildCeilingSurface cuts itself), glazed below.
        const roofWindows = room.openings.flatMap((o) => {
          if (isWallOpening(o.kind)) return [];
          const geo = roofWindowGeometry(o, room.corners, room.wallSlopes, wallHeight);
          return geo ? [{ o, geo }] : [];
        });
        const ceilingVerts = buildCeilingSurface(
          room.corners,
          room.wallSlopes,
          wallHeight,
          // THREE owns the polygon triangulation; wall-slopes.ts stays free
          // of any three.js import by taking it as a callback.
          (poly) => {
            const shape = new THREE.Shape(poly.map((c) => new THREE.Vector2(c.x, c.y)));
            const geo = new THREE.ShapeGeometry(shape);
            const pos = geo.getAttribute("position");
            // ShapeGeometry is INDEXED -- `position` holds each unique
            // corner once, and `index` is what groups them into triangles.
            // Walking `position` in threes instead reads past the end of a
            // 4-corner rectangle and yields NaN vertices, which three.js
            // only surfaces later as "Computed radius is NaN".
            const index = geo.getIndex();
            const at = (i: number): Point => ({ x: pos.getX(i), y: pos.getY(i) });
            const tris: [Point, Point, Point][] = [];
            if (index) {
              for (let i = 0; i < index.count; i += 3) {
                tris.push([at(index.getX(i)), at(index.getX(i + 1)), at(index.getX(i + 2))]);
              }
            } else {
              for (let i = 0; i < pos.count; i += 3) {
                tris.push([at(i), at(i + 1), at(i + 2)]);
              }
            }
            geo.dispose();
            return tris;
          },
          { cutouts: roofWindows.map((r) => r.geo.footprint) },
        );

        const ceilGeo = new THREE.BufferGeometry();
        ceilGeo.setAttribute("position", new THREE.Float32BufferAttribute(ceilingVerts, 3));
        ceilGeo.computeVertexNormals();
        const ceilMat = new THREE.MeshStandardMaterial({
          // Same base colour as the walls, so a ceiling reads as part of
          // the same shell rather than a separate darker slab.
          color: "#f1f5f9",
          roughness: 0.95,
          metalness: 0.02,
          // DoubleSide so it reads as a surface from inside the room as
          // well as from above while it's fading out.
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 1,
        });
        const ceilMesh = new THREE.Mesh(ceilGeo, ceilMat);
        ceilMesh.position.set(room.x - centerX, 0, room.y - centerZ);
        const ceilGroup = new THREE.Group();
        ceilGroup.add(ceilMesh);

        // Each dormer's own flat ceiling, over the stretch the roof plane
        // was cut away for. Same material, so it fades with the rest.
        for (const fp of dormerFootprints(room.corners, room.wallSlopes, wallHeight)) {
          const { ceiling } = dormerShell(fp);
          if (ceiling.length === 0) continue;
          const dormerGeo = new THREE.BufferGeometry();
          dormerGeo.setAttribute("position", new THREE.Float32BufferAttribute(ceiling, 3));
          dormerGeo.computeVertexNormals();
          const dormerMesh = new THREE.Mesh(dormerGeo, ceilMat);
          dormerMesh.position.set(room.x - centerX, 0, room.y - centerZ);
          ceilGroup.add(dormerMesh);
        }

        for (const { o, geo } of roofWindows) {
          const win = buildRoofWindow(o, geo, glassMat);
          win.position.add(new THREE.Vector3(room.x - centerX, 0, room.y - centerZ));
          ceilGroup.add(win);
        }
        scene.add(ceilGroup);
        // Registered for the camera fade below on its own list: a wall
        // fades on a horizontal dot-product test, whereas a ceiling's only
        // meaningful question is "is the camera above it?".
        ceilings.push({
          group: ceilGroup,
          currentOpacity: 1,
          height: wallHeight,
          isBlockingState: false,
        });
      }

      // Rectangular rooms (the overwhelming common case) keep the exact
      // original precise-miter math: each corner's offset is
      // halfThick/sin(interior angle), which produces a clean mitered joint
      // at any angle. Polygon rooms (L/T-shaped hallways) are, by
      // construction (see hallway-shapes.ts), built entirely from 90/270
      // degree corners -- sin(90)=1 and |sin(270)|=1, so the precise formula
      // reduces to exactly halfThick at every corner regardless of convex vs.
      // concave. That means a flat "extend every wall by halfThick at both
      // ends" is not an approximation here, it's the same math simplified for
      // the one corner-angle family these shapes ever use, and it sidesteps
      // needing a general convex/concave sign convention for an N-gon.
      let wallOffsets: Record<string, { start: number; end: number }> = {};
      if (!isPolygonRoom) {
        const w0 = getUnitVector(room.corners[0], room.corners[1]); // top
        const w1 = getUnitVector(room.corners[1], room.corners[2]); // right
        const w2 = getUnitVector(room.corners[2], room.corners[3]); // bottom
        const w3 = getUnitVector(room.corners[3], room.corners[0]); // left

        const getSinTheta = (v1: { x: number; y: number }, v2: { x: number; y: number }) => {
          return Math.max(0.1, Math.abs(v1.x * v2.y - v1.y * v2.x));
        };

        const sin0 = getSinTheta(w3, w0); // corner 0 (left-top)
        const sin1 = getSinTheta(w0, w1); // corner 1 (top-right)
        const sin2 = getSinTheta(w1, w2); // corner 2 (right-bottom)
        const sin3 = getSinTheta(w2, w3); // corner 3 (bottom-left)

        wallOffsets = {
          top: { start: -halfThick / sin0, end: halfThick / sin1 },
          right: { start: halfThick / sin1, end: -halfThick / sin2 },
          bottom: { start: -halfThick / sin2, end: halfThick / sin3 },
          left: { start: halfThick / sin3, end: -halfThick / sin0 },
        };
      }

      // Helper function to build segments for a single wall of THIS instance
      const buildWallSegments = (wallSide: string | number, ptA: Point, ptB: Point) => {
        const ax = room.x + ptA.x - centerX;
        const az = room.y + ptA.y - centerZ;
        const bx = room.x + ptB.x - centerX;
        const bz = room.y + ptB.y - centerZ;

        const dx = bx - ax;
        const dz = bz - az;
        const length = Math.sqrt(dx * dx + dz * dz);
        if (length <= 0.1) return;

        const wallCenterX = (ax + bx) / 2;
        const wallCenterZ = (az + bz) / 2;
        const rotationY = -Math.atan2(dz, dx);

        const wallGroup = new THREE.Group();
        wallGroup.position.set(wallCenterX, 0, wallCenterZ);
        wallGroup.rotation.y = rotationY;

        // Clone base materials to fade each wall group independently
        const colorKey = typeof wallSide === "string" ? wallSide : String(wallSide);

        // A wall carrying a Dachschräge is a knee wall: it stops at
        // kneeHeight instead of running to the ceiling. Without this the
        // wall shoots straight past the sloped ceiling surface built above,
        // which reads as clipping rather than as a roof. Every other wall
        // keeps the room's full height, so an unsloped room is unchanged.
        //
        // Openings inherit this height too (the lintel maths below all
        // reads segmentHeight), which is the right default -- though a
        // window taller than its knee wall still isn't validated anywhere.
        const wallSlope = room.wallSlopes?.[colorKey];
        const segmentHeight =
          wallSlope && wallSlope.run > 0 && wallSlope.kneeHeight < wallHeight
            ? wallSlope.kneeHeight
            : wallHeight;

        /**
         * A wall that runs INTO a slope has to be cut off along it.
         *
         * The sloped wall itself is already right -- it's a knee wall and
         * stops at `kneeHeight` above. Its perpendicular neighbours were
         * still full-height rectangles, so their top corners poked straight
         * up through the slanted ceiling. Each such wall becomes a profile
         * (a trapezoid, or a gable pentagon when two opposite slopes meet)
         * whose top edge follows the ceiling.
         *
         * Only for walls that DON'T carry a slope of their own: a knee wall
         * is deliberately flat at kneeHeight, and profiling it would fight
         * that. And only when the profile actually dips -- every wall clear
         * of every run keeps the plain BoxGeometry path untouched, so an
         * unsloped room produces byte-identical geometry to before.
         */
        const carriesSlope = segmentHeight !== wallHeight;
        const wallNeedsProfile =
          !carriesSlope &&
          !!room.wallSlopes &&
          !profileIsFlatAtCeiling(
            ceilingProfileAlongWall(ptA, ptB, 0, length, room.corners, room.wallSlopes, wallHeight),
            wallHeight,
          );

        /**
         * A vertical slab of wall between `startAlong`/`endAlong` (cm from
         * ptA) rising from `bottomY` to the ceiling above it. Used for the
         * plain wall chunks (bottomY 0) and for the strip above a door or
         * window, which needs cutting for exactly the same reason.
         *
         * Returns null when the ceiling is already at or below the slab's
         * floor across the whole span -- e.g. the lintel over a door that
         * reaches the slope -- so the caller simply omits the mesh rather
         * than adding a degenerate one.
         */
        const buildProfiledSlab = (startAlong: number, endAlong: number, bottomY: number) => {
          const profile = ceilingProfileAlongWall(
            ptA,
            ptB,
            startAlong,
            endAlong,
            room.corners,
            room.wallSlopes,
            wallHeight,
          );
          if (profile.length < 2) return null;
          const tops = profile.map((p) => Math.max(bottomY, p.height));
          if (tops.every((h) => h - bottomY <= 0.1)) return null;

          const shape = new THREE.Shape();
          const localX = (along: number) => along - length / 2;
          shape.moveTo(localX(profile[0].along), bottomY);
          shape.lineTo(localX(profile[profile.length - 1].along), bottomY);
          // Back along the top edge, so the outline stays a simple polygon.
          for (let i = profile.length - 1; i >= 0; i--) {
            shape.lineTo(localX(profile[i].along), tops[i]);
          }
          shape.closePath();

          const geo = new THREE.ExtrudeGeometry(shape, {
            depth: wallThickness,
            bevelEnabled: false,
          });
          // ExtrudeGeometry runs z from 0 to depth; every box on this wall is
          // centred on z, so match it.
          geo.translate(0, 0, -wallThickness / 2);
          return geo;
        };

        const localWallMat = wallMat.clone();
        localWallMat.color.set(room.wallColors[colorKey] || "#f1f5f9");

        const localGlassMat = glassMat.clone();
        const localWoodMat = woodMat.clone();

        // Adjacent rooms are placed exactly flush against each other (0cm
        // gap -- required for the door/connectivity detection in
        // room-adjacency.ts to work), so every shared boundary between two
        // room instances has each side independently drawing its own solid
        // wall geometry sitting in the literal same 3D location outside a
        // door's own carved span. Two coincident semi-transparent surfaces
        // in the same spot is a textbook z-fighting setup: the GPU's depth
        // test has no reliable winner, so it flips per pixel/per frame as
        // the camera moves -- exactly the flicker reported around inner
        // walls near hallway junctions. `polygonOffset` gives each ROOM
        // INSTANCE (not each wall) a small, consistent depth bias so any
        // two coincident walls from different instances always resolve to
        // the same winner instead of fighting; it doesn't measurably shift
        // where anything visually appears.
        for (const mat of [localWallMat, localGlassMat, localWoodMat]) {
          mat.polygonOffset = true;
          mat.polygonOffsetFactor = roomIndex * 0.5;
          mat.polygonOffsetUnits = roomIndex * 0.5;
        }

        // "bottom"/"left" are walked in reverse of forward-winding order in
        // the legacy named convention (see hallway-shapes.ts), so their
        // opening positions need flipping to a start-from-ptA measurement.
        // Numeric (polygon-room) walls are always forward-winding already.
        const isReversedNamedWall =
          typeof wallSide === "string" && (wallSide === "bottom" || wallSide === "left");

        // This wall's auto/manually open span(s) -- see room-adjacency.ts.
        // Computed in the exact same forward-winding (ptA-relative)
        // coordinate frame buildWallSegments itself uses for every named
        // wall (verified against every one of the 4 named-wall call sites
        // below: each passes ptA/ptB in the same order wallSegments(corners)
        // would for that wall's index), so it can be used directly here with
        // no isReversedNamedWall-style flip.
        const wallOpenSpans = room.openWalls.get(colorKey) ?? [];

        // A dormer raises this knee wall to its own height across its
        // stretch (in this builder's ptA-relative frame, flipped like the
        // openings below), and that's where its doors and windows go.
        const wallDormers = carriesSlope
          ? dormerFootprints(room.corners, room.wallSlopes, wallHeight).filter(
              (fp) => fp.wallKey === colorKey,
            )
          : [];
        const dormerSpans = wallDormers.map((fp) => {
          const start = isReversedNamedWall
            ? length - fp.dormer.position - fp.dormer.width
            : fp.dormer.position;
          return { start, end: start + fp.dormer.width, height: fp.height };
        });
        const heightOver = (start: number, end: number) =>
          dormerSpans.find((d) => start >= d.start - 0.01 && end <= d.end + 0.01)?.height ??
          segmentHeight;

        const wallOpenings = room.openings
          // A roof window sits in the ceiling, not in this wall.
          .filter((o) => o.wall === wallSide && isWallOpening(o.kind))
          .map((o) => {
            if (isReversedNamedWall) {
              return {
                ...o,
                position: length - o.position - o.width,
              };
            }
            return o;
          })
          // An opening that now falls inside an open span has no wall left
          // to sit in -- skip it (not delete it; see MultiRoomInspector.tsx
          // for why auto-detected opens deliberately never touch saved
          // opening data).
          .filter(
            (o) => !wallOpenSpans.some((s) => o.position < s.end && o.position + o.width > s.start),
          )
          .sort((a, b) => a.position - b.position);

        const offsets =
          typeof wallSide === "string"
            ? wallOffsets[wallSide]
            : { start: -halfThick, end: halfThick };
        const startOffset = offsets.start;
        const endOffset = offsets.end;

        const segments: { start: number; end: number }[] = [];
        let lastPos = startOffset;

        for (const o of wallOpenings) {
          if (o.position > lastPos) {
            segments.push({ start: lastPos, end: o.position });
          }

          const opStart = o.position;
          const opEnd = o.position + o.width;
          const opCenterLocal = (opStart + opEnd) / 2 - length / 2;
          // Per-kind geometry (lib/openings.ts). A terrace door is glazed
          // like a window but *bodentief* -- sill 0 -- which is exactly what
          // the two numbers below express, so the whole glazed branch is
          // shared rather than copied.
          const { sill: sillHeight, height: nominalPaneHeight } = OPENING_GEOMETRY[o.kind];
          // In a dormer's front, the dormer's height is this opening's wall.
          const openingWallHeight = heightOver(opStart, opEnd);
          // Clamped to what the wall can actually contain. The editor
          // refuses to create or keep an opening taller than its wall (see
          // openingFitsWall in lib/openings.ts), but an imported file has
          // no such guarantee -- and an unclamped pane renders as glazing
          // floating above the wall with no lintel over it, which reads as
          // a rendering bug rather than as bad data.
          const paneHeight = Math.min(nominalPaneHeight, openingWallHeight - sillHeight);
          const doorHeight = Math.min(OPENING_GEOMETRY.door.height, openingWallHeight);

          if (isGlazedOpening(o.kind)) {
            // Only a window has wall under it. A terrace door's sill is 0,
            // so there's nothing to build and this is skipped.
            if (sillHeight > 0) {
              const sillGeo = new THREE.BoxGeometry(o.width, sillHeight, wallThickness);
              const sillMesh = new THREE.Mesh(sillGeo, localWallMat);
              sillMesh.position.set(opCenterLocal, sillHeight / 2, 0);
              sillMesh.castShadow = true;
              sillMesh.receiveShadow = true;
              wallGroup.add(sillMesh);
            }

            // The strip above the window needs the same cut as the wall
            // chunks either side of it -- otherwise the slope is honoured
            // across the wall but a square block survives over each opening.
            const windowLintelGeo = wallNeedsProfile
              ? buildProfiledSlab(opStart, opEnd, sillHeight + paneHeight)
              : null;
            if (windowLintelGeo) {
              const lintelMesh = new THREE.Mesh(windowLintelGeo, localWallMat);
              lintelMesh.castShadow = true;
              lintelMesh.receiveShadow = true;
              wallGroup.add(lintelMesh);
            } else if (!wallNeedsProfile) {
              const lintelH = openingWallHeight - (sillHeight + paneHeight);
              if (lintelH > 0) {
                const lintelGeo = new THREE.BoxGeometry(o.width, lintelH, wallThickness);
                const lintelMesh = new THREE.Mesh(lintelGeo, localWallMat);
                lintelMesh.position.set(opCenterLocal, openingWallHeight - lintelH / 2, 0);
                lintelMesh.castShadow = true;
                lintelMesh.receiveShadow = true;
                wallGroup.add(lintelMesh);
              }
            }

            // Glass pane (rendered in the middle, slightly smaller to fit inside frame border)
            const glassGeo = new THREE.BoxGeometry(o.width - 8, paneHeight - 8, 4);
            const glassMesh = new THREE.Mesh(glassGeo, localGlassMat);
            glassMesh.position.set(opCenterLocal, sillHeight + paneHeight / 2, 0);
            // Flagged so the wall-fade animation loop below can also fade
            // this mesh's `transmission`, not just its `opacity` -- see that
            // loop for why `opacity` alone doesn't visibly fade glass.
            glassMesh.userData.isGlassPane = true;
            wallGroup.add(glassMesh);

            // Solid Frame for high visibility and color reflection
            const frameMat = new THREE.MeshStandardMaterial({
              color: o.color || "#475569",
              roughness: 0.7,
              metalness: 0.15,
            });
            const frameThickness = wallThickness - 1; // Slightly inset to prevent z-fighting
            const frameBorder = 4; // 4cm border width

            // Top frame rail
            const topRailGeo = new THREE.BoxGeometry(o.width, frameBorder, frameThickness);
            const topRail = new THREE.Mesh(topRailGeo, frameMat);
            topRail.position.set(opCenterLocal, sillHeight + paneHeight - frameBorder / 2, 0);
            topRail.castShadow = true;
            topRail.receiveShadow = true;
            wallGroup.add(topRail);

            // Bottom frame rail
            const botRailGeo = new THREE.BoxGeometry(o.width, frameBorder, frameThickness);
            const botRail = new THREE.Mesh(botRailGeo, frameMat);
            botRail.position.set(opCenterLocal, sillHeight + frameBorder / 2, 0);
            botRail.castShadow = true;
            botRail.receiveShadow = true;
            wallGroup.add(botRail);

            // Left frame post
            const leftPostGeo = new THREE.BoxGeometry(
              frameBorder,
              paneHeight - frameBorder * 2,
              frameThickness,
            );
            const leftPost = new THREE.Mesh(leftPostGeo, frameMat);
            leftPost.position.set(
              opCenterLocal - o.width / 2 + frameBorder / 2,
              sillHeight + paneHeight / 2,
              0,
            );
            leftPost.castShadow = true;
            leftPost.receiveShadow = true;
            wallGroup.add(leftPost);

            // Right frame post
            const rightPostGeo = new THREE.BoxGeometry(
              frameBorder,
              paneHeight - frameBorder * 2,
              frameThickness,
            );
            const rightPost = new THREE.Mesh(rightPostGeo, frameMat);
            rightPost.position.set(
              opCenterLocal + o.width / 2 - frameBorder / 2,
              sillHeight + paneHeight / 2,
              0,
            );
            rightPost.castShadow = true;
            rightPost.receiveShadow = true;
            wallGroup.add(rightPost);

            // Centre mullion where a two-leaf terrace door's leaves meet --
            // the one thing that distinguishes it from a single wide pane,
            // and the same detail the 2D plan draws.
            if (openingLeaves(o) === 2) {
              const mullionGeo = new THREE.BoxGeometry(
                frameBorder,
                paneHeight - frameBorder * 2,
                frameThickness,
              );
              const mullion = new THREE.Mesh(mullionGeo, frameMat);
              mullion.position.set(opCenterLocal, sillHeight + paneHeight / 2, 0);
              mullion.castShadow = true;
              mullion.receiveShadow = true;
              wallGroup.add(mullion);
            }
          } else if (o.kind === "door") {
            const doorLintelGeo = wallNeedsProfile
              ? buildProfiledSlab(opStart, opEnd, doorHeight)
              : null;
            if (doorLintelGeo) {
              const lintelMesh = new THREE.Mesh(doorLintelGeo, localWallMat);
              lintelMesh.castShadow = true;
              lintelMesh.receiveShadow = true;
              wallGroup.add(lintelMesh);
            } else if (!wallNeedsProfile) {
              const lintelH = openingWallHeight - doorHeight;
              if (lintelH > 0) {
                const lintelGeo = new THREE.BoxGeometry(o.width, lintelH, wallThickness);
                const lintelMesh = new THREE.Mesh(lintelGeo, localWallMat);
                lintelMesh.position.set(opCenterLocal, openingWallHeight - lintelH / 2, 0);
                lintelMesh.castShadow = true;
                lintelMesh.receiveShadow = true;
                wallGroup.add(lintelMesh);
              }
            }

            const doorThick = 4;
            const doorWidth = o.width - 4;
            const leafGeo = new THREE.BoxGeometry(doorWidth, doorHeight - 2, doorThick);
            const localDoorLeafMat = localWoodMat.clone();
            if (o.color) {
              localDoorLeafMat.color.set(o.color);
            }
            const leafMesh = new THREE.Mesh(leafGeo, localDoorLeafMat);

            const isStart = (o.hinge || "start") === "start";
            const isStart3D = isReversedNamedWall ? !isStart : isStart;

            if (isStart3D) {
              leafMesh.geometry.translate(doorWidth / 2, 0, 0);
              leafMesh.position.set(opStart - length / 2 + 2, (doorHeight - 2) / 2, 0);
              const angle = o.swing === "out" ? Math.PI / 4 : -Math.PI / 4;
              leafMesh.rotation.y = angle;
            } else {
              leafMesh.geometry.translate(-doorWidth / 2, 0, 0);
              leafMesh.position.set(opStart + o.width - length / 2 - 2, (doorHeight - 2) / 2, 0);
              const angle = o.swing === "out" ? -Math.PI / 4 : Math.PI / 4;
              leafMesh.rotation.y = angle;
            }
            leafMesh.castShadow = true;
            wallGroup.add(leafMesh);

            const frameGeo = new THREE.BoxGeometry(o.width, doorHeight, wallThickness - 2);
            const edges = new THREE.EdgesGeometry(frameGeo);
            const frameEdge = new THREE.LineSegments(
              edges,
              new THREE.LineBasicMaterial({ color: o.color || "#475569" }),
            );
            frameEdge.position.set(opCenterLocal, doorHeight / 2, 0);
            wallGroup.add(frameEdge);
          }

          lastPos = Math.min(length + endOffset, o.position + o.width);
        }

        if (length + endOffset > lastPos) {
          segments.push({ start: lastPos, end: length + endOffset });
        }

        // Carve out the auto/manually open span(s) -- a true archway (no
        // geometry at all), unlike a door/window's carve above which still
        // leaves a lintel/sill/frame. Applied after door/window carving
        // since a real opening should never legitimately land inside an
        // open span (filtered out above), so this only ever further splits
        // the plain wall-chunk segments.
        const finalSegments = subtractOpenSpans(segments, wallOpenSpans);

        for (const seg of finalSegments) {
          const segLen = seg.end - seg.start;
          if (segLen <= 0.1) continue;
          if (wallNeedsProfile) {
            const profGeo = buildProfiledSlab(seg.start, seg.end, 0);
            if (!profGeo) continue;
            const segMesh = new THREE.Mesh(profGeo, localWallMat);
            // The profile carries its own local x/y, so unlike the box below
            // it is not repositioned.
            segMesh.castShadow = true;
            segMesh.receiveShadow = true;
            wallGroup.add(segMesh);
            continue;
          }
          // Split where a dormer starts or ends: knee height outside it,
          // the dormer's height inside.
          const cuts = [
            seg.start,
            ...dormerSpans
              .flatMap((d) => [d.start, d.end])
              .filter((x) => x > seg.start && x < seg.end),
            seg.end,
          ].sort((a, b) => a - b);
          for (let ci = 0; ci + 1 < cuts.length; ci++) {
            const pieceLen = cuts[ci + 1] - cuts[ci];
            if (pieceLen <= 0.1) continue;
            const pieceHeight = heightOver(cuts[ci], cuts[ci + 1]);
            const segGeo = new THREE.BoxGeometry(pieceLen, pieceHeight, wallThickness);
            const segMesh = new THREE.Mesh(segGeo, localWallMat);
            const localCenter = (cuts[ci] + cuts[ci + 1]) / 2 - length / 2;
            segMesh.position.set(localCenter, pieceHeight / 2, 0);
            segMesh.castShadow = true;
            segMesh.receiveShadow = true;
            wallGroup.add(segMesh);
          }
        }

        scene.add(wallGroup);
        // Outward-facing normal of this wall segment, used by the generic
        // camera-fade test in the animation loop below (every wall, of
        // every instance, uses this same normal+midpoint test -- see that
        // loop for why this generalizes correctly to a rectangular room's
        // axis-aligned walls too). corners are wound clockwise on screen --
        // (dz,-dx) is that winding's outward normal in the room's centered
        // (x,z) plane, verified against known wall directions in
        // hallway-shapes.ts.
        const normal = { x: dz / length, z: -dx / length };
        walls.push({
          group: wallGroup,
          currentOpacity: 1.0,
          normal,
          mid: { x: wallCenterX, z: wallCenterZ },
          fadeThreshold: Math.max(room.width, room.length) * 0.1,
          isBlockingState: false,
        });

        // A dormer's side walls: a triangle each, from the knee wall up to
        // the dormer ceiling and back down the slope. They belong to this
        // wall, so they fade with it.
        if (wallDormers.length > 0) {
          const cheekGroup = new THREE.Group();
          const cheekMat = localWallMat.clone();
          cheekMat.side = THREE.DoubleSide;
          for (const fp of wallDormers) {
            const { cheeks } = dormerShell(fp);
            if (cheeks.length === 0) continue;
            const cheekGeo = new THREE.BufferGeometry();
            cheekGeo.setAttribute("position", new THREE.Float32BufferAttribute(cheeks, 3));
            cheekGeo.computeVertexNormals();
            const cheekMesh = new THREE.Mesh(cheekGeo, cheekMat);
            cheekMesh.position.set(room.x - centerX, 0, room.y - centerZ);
            cheekMesh.receiveShadow = true;
            cheekGroup.add(cheekMesh);
          }
          scene.add(cheekGroup);
          walls.push({
            group: cheekGroup,
            currentOpacity: 1.0,
            normal,
            mid: { x: wallCenterX, z: wallCenterZ },
            fadeThreshold: Math.max(room.width, room.length) * 0.1,
            isBlockingState: false,
          });
        }
      };

      // Every wall is always built now -- buildWallSegments itself carves out
      // whichever span(s) of it are open (the "0-4 walls" feature -- see
      // room-adjacency.ts and subtractOpenSpans above) as a true archway
      // through to whatever's on the other side, leaving the rest of that
      // same wall standing. A wall that's 100% open just ends up with zero
      // wall-chunk segments, equivalent to skipping it entirely.
      if (!isPolygonRoom) {
        buildWallSegments("top", room.corners[0], room.corners[1]);
        buildWallSegments("right", room.corners[1], room.corners[2]);
        buildWallSegments("bottom", room.corners[2], room.corners[3]);
        buildWallSegments("left", room.corners[3], room.corners[0]);
      } else {
        for (const seg of wallSegments(room.corners)) {
          buildWallSegments(seg.index, seg.a, seg.b);
        }
      }
    }

    // --- Render Placed Items (every instance's furniture, offset the same
    // way its walls were above) ---
    const activeItemMeshes = new Map<string, THREE.Object3D>();

    for (const room of rooms) {
      for (const it of room.items) {
        const itHeight = it.height ?? getDefaultHeight(it.icon, it.kind);
        const itElev = resolveEffectiveElevation(it, room.items);
        const isCircle = (it.shape ?? "rect") === "circle";
        const preset = it.icon ? PRESET_BY_KEY[it.icon] : undefined;

        // --- Kenney kit model path -------------------------------------
        // If this preset has a mapped kit model AND it's already loaded AND
        // the item's current size hasn't drifted too far from the preset's
        // own default (see resolveRenderMode/kit-models.ts), render the
        // real model instead of a box. Otherwise fall through to the
        // existing box/cylinder path below exactly as before -- including
        // the very first frame a not-yet-cached model is needed, while its
        // async load (kicked off here) is in flight.
        const kitModel: KitModel | undefined = preset?.kitModel;
        let renderedWithKitModel = false;

        if (kitModel) {
          const cachedTemplate = kitModelCache.get(kitModel.file);
          if (cachedTemplate) {
            const currentDims = { w: it.width, h: itHeight, l: it.length };
            // The size this item was added at. An IKEA entry and the
            // generic preset it borrows its mesh from share an `icon`, so
            // the preset alone is the wrong yardstick for how far the user
            // has actually resized it -- judged that way a HEMNES bed sat
            // at 1.47x on height the moment it was placed.
            //
            // An item placed before catalogDims existed carries no record
            // of its natural size, and it can't be recovered (the icon is
            // shared). Rather than measure it against a yardstick known to
            // be wrong for exactly the items this hurts, it gets the
            // benefit of the doubt and renders its model: a stretched model
            // still shows what the thing is, a box shows nothing. Anything
            // placed since carries its size and gets the real check.
            const defaultDims = it.catalogDims ?? currentDims;
            const mode = resolveRenderMode(currentDims, defaultDims);
            if (mode === "model") {
              const scaleVec = computeModelScale(currentDims, kitModel);

              const outerGroup = new THREE.Group();
              outerGroup.position.set(
                room.x + it.x + it.width / 2 - centerX,
                itElev,
                room.y + it.y + it.length / 2 - centerZ,
              );
              outerGroup.rotation.y = -(it.rotation * Math.PI) / 180;

              const instance = cachedTemplate.clone(true);
              // The kit model's own local origin sits at (or near) its
              // floor-contact corner, NOT centered (see KitModel's doc
              // comment in types/planner.ts) -- offsetting by its own
              // min*scale alongside the item's own half-width/half-length
              // is what lines its actual geometry up with the same
              // footprint rectangle and floor elevation the box path uses,
              // regardless of which corner any individual kit file happens
              // to be authored around.
              instance.position.set(
                -it.width / 2 - kitModel.minX * scaleVec.x,
                -kitModel.minY * scaleVec.y,
                -it.length / 2 - kitModel.minZ * scaleVec.z,
              );
              // scaleVec is a cm/cm ratio (correct for the position offset
              // above, since kitModel.minX/etc. are already stored in cm).
              // But the mesh's raw local vertex data, as left by GLTFLoader,
              // is in meters (glTF's authoring unit) -- Three.js's
              // instance.scale is applied directly to that raw data, so it
              // needs the additional meters->cm conversion factor here, or
              // the model renders roughly 100x too small (in practice,
              // collapses to a few cm and is invisible). See kit-models.ts's
              // KIT_MODEL_UNIT_SCALE doc comment for the full derivation.
              instance.scale.set(
                scaleVec.x * KIT_MODEL_UNIT_SCALE,
                scaleVec.y * KIT_MODEL_UNIT_SCALE,
                scaleVec.z * KIT_MODEL_UNIT_SCALE,
              );
              // Only tint when the item's color has actually been changed
              // away from the preset's own default -- an untouched item
              // should keep looking exactly like the kit model's real
              // authored materials, not get a same-color "tint" that's a
              // slightly-off match to begin with.
              const tintColor =
                it.color.toLowerCase() !== preset!.color.toLowerCase() ? it.color : null;
              instance.traverse((node) => {
                if ((node as THREE.Mesh).isMesh) {
                  const mesh = node as THREE.Mesh;
                  mesh.castShadow = true;
                  mesh.receiveShadow = true;
                  if (tintColor) {
                    mesh.material = tintKitMaterial(mesh.material, tintColor);
                  }
                  // Never disposed by this component's cleanup below --
                  // geometry/material are owned by kitModelCache (or, for a
                  // tinted mesh, by tintedMaterialCache -- see its own doc
                  // comment), shared with every other instance and every
                  // future rebuild.
                  mesh.userData.sharedFromKitCache = true;
                }
              });
              outerGroup.add(instance);
              scene.add(outerGroup);
              activeItemMeshes.set(it.id, outerGroup);

              if (selectedIds.has(it.id)) {
                const highlightGeo = new THREE.BoxGeometry(
                  it.width + 1.5,
                  itHeight + 1.5,
                  it.length + 1.5,
                );
                const highlightMat = new THREE.MeshBasicMaterial({
                  color: "#a855f7",
                  wireframe: true,
                  transparent: true,
                  opacity: 0.6,
                });
                const highlightMesh = new THREE.Mesh(highlightGeo, highlightMat);
                highlightMesh.position.set(0, itHeight / 2, 0);
                outerGroup.add(highlightMesh);
              }

              renderedWithKitModel = true;
            }
          } else {
            loadKitModelIntoCache(kitModel.file, () => setKitModelVersion((v) => v + 1));
          }
        }

        if (renderedWithKitModel) continue;

        // --- Procedural low-poly model path ------------------------------
        // One step below the Kenney kit model: for presets with no matching
        // .glb (see Preset.proceduralModel in types/planner.ts), build a
        // small group of primitive shapes (box/cylinder/cone/sphere) that
        // at least suggests the real silhouette -- legs on a table, a
        // pedestal+bowl for a toilet, a base+pole+shade for a lamp -- rather
        // than falling all the way back to a single flat box. Always
        // available synchronously (no async load, unlike kit models), and
        // reshapes live with the item's current width/height/length exactly
        // like the box path below.
        if (preset?.proceduralModel) {
          const dims = { w: it.width, h: itHeight, l: it.length };
          const parts = generateProceduralParts(preset.proceduralModel, dims);
          if (parts.length > 0) {
            const presetMaterial = preset.material;
            const materialParams = getMaterialParams(presetMaterial);

            const outerGroup = new THREE.Group();
            outerGroup.position.set(
              room.x + it.x + it.width / 2 - centerX,
              itElev,
              room.y + it.y + it.length / 2 - centerZ,
            );
            outerGroup.rotation.y = -(it.rotation * Math.PI) / 180;

            const partsGroup = buildProceduralGroup(parts, it.color, materialParams);
            outerGroup.add(partsGroup);
            scene.add(outerGroup);
            activeItemMeshes.set(it.id, outerGroup);

            if (selectedIds.has(it.id)) {
              const highlightGeo = new THREE.BoxGeometry(
                it.width + 1.5,
                itHeight + 1.5,
                it.length + 1.5,
              );
              const highlightMat = new THREE.MeshBasicMaterial({
                color: "#a855f7",
                wireframe: true,
                transparent: true,
                opacity: 0.6,
              });
              const highlightMesh = new THREE.Mesh(highlightGeo, highlightMat);
              highlightMesh.position.set(0, itHeight / 2, 0);
              outerGroup.add(highlightMesh);
            }

            continue;
          }
        }

        // A circular preset (round table, round rug, vase, ...) gets a unit
        // cylinder scaled to its width/length/height footprint instead of a
        // box -- purely visual, matching the 2D canvas's inscribed-ellipse
        // treatment. Collision never considers shape (see planner-math.ts),
        // so this has no effect beyond how the item looks in 3D.
        const itemGeo: THREE.BufferGeometry = isCircle
          ? new THREE.CylinderGeometry(0.5, 0.5, 1, 32)
          : new THREE.BoxGeometry(it.width, itHeight, it.length);
        if (isCircle) {
          (itemGeo as THREE.CylinderGeometry).scale(it.width, itHeight, it.length);
        }

        // Explicit material hint from the catalog (see Preset.material in
        // types/planner.ts) -- undefined for a legacy custom box with no
        // catalog key, which falls back to a plain generic material via
        // getMaterialParams's default case.
        const presetMaterial = preset?.material;
        const { textureType, metalness, roughness, transparent, opacity } =
          getMaterialParams(presetMaterial);

        // Base side material
        const sideMat = new THREE.MeshStandardMaterial({
          color: it.color,
          roughness,
          metalness,
          transparent: transparent ?? false,
          opacity: opacity ?? 1,
        });

        if (textureType) {
          const tex = getProceduralTexture(textureType, it.color);
          sideMat.map = tex;
          tex.repeat.set(it.width / 40, it.length / 40);
        }

        // Top face material -- a canvas-textured material carrying the
        // item's color, procedural detail and selection border.
        // Built once and then dropped into the right material slot
        // for whichever geometry this item uses: index 2 of 6 for a box
        // (+x,-x,+y,-y,+z,-z groups), or index 1 of 3 for a cylinder
        // (side, top, bottom groups) -- see THREE.CylinderGeometry's default
        // material grouping.
        const topMat = new THREE.MeshStandardMaterial({
          roughness,
          metalness,
          transparent: transparent ?? false,
          opacity: opacity ?? 1,
        });

        // Calculate ideal aspect-ratio canvas dimensions to prevent texture squishing/stretching
        const aspect = it.width / it.length;
        let canvasW = 512;
        let canvasH = 512;
        if (aspect > 1) {
          canvasH = Math.round(512 / aspect);
        } else {
          canvasW = Math.round(512 * aspect);
        }

        // Ensure a minimum canvas size for sharp rendering
        canvasW = Math.max(128, canvasW);
        canvasH = Math.max(128, canvasH);

        const canvas = document.createElement("canvas");
        canvas.width = canvasW;
        canvas.height = canvasH;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          // Draw background color
          ctx.fillStyle = it.color;
          ctx.fillRect(0, 0, canvasW, canvasH);

          // Seeded the same way as the side texture's cache key above
          // (type + color, not the item's id) so an unselected item's top
          // face doesn't reshuffle its grain on every 3D rebuild, and two
          // identical items show identical grain. Unlike the side texture,
          // this canvas can't be cached/shared: it also bakes in the
          // selection border and name/dims label below, which change per
          // item and per selection.
          const topRng = mulberry32(hashSeed(`${textureType}|${it.color}`));

          // Draw procedural details
          if (textureType === "wood") {
            ctx.strokeStyle = darkenColor(it.color, 0.12);
            ctx.lineWidth = Math.max(1, canvasW * 0.008);
            for (let j = -20; j < canvasW + 20; j += 16) {
              ctx.beginPath();
              for (let y = 0; y <= canvasH; y += 8) {
                const wave = Math.sin(y * 0.04 + j * 0.05) * 4 + Math.cos(y * 0.01) * 2;
                const x = j + wave;
                if (y === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
              }
              ctx.stroke();
            }
          } else if (textureType === "fabric") {
            ctx.strokeStyle = darkenColor(it.color, 0.08);
            ctx.lineWidth = 0.8;
            for (let j = 0; j < Math.max(canvasW, canvasH); j += 8) {
              if (j < canvasH) {
                ctx.beginPath();
                ctx.moveTo(0, j);
                ctx.lineTo(canvasW, j);
                ctx.stroke();
              }
              if (j < canvasW) {
                ctx.beginPath();
                ctx.moveTo(j, 0);
                ctx.lineTo(j, canvasH);
                ctx.stroke();
              }
            }
          } else if (textureType === "plant") {
            ctx.fillStyle = darkenColor(it.color, 0.15);
            for (let j = 0; j < 50; j++) {
              const rx = topRng() * canvasW;
              const ry = topRng() * canvasH;
              const rSize = 3 + topRng() * 8;
              ctx.beginPath();
              ctx.ellipse(rx, ry, rSize, rSize / 2, topRng() * Math.PI, 0, Math.PI * 2);
              ctx.fill();
            }
          } else if (textureType === "rug") {
            for (let j = 0; j < 2000; j++) {
              const rx = topRng() * canvasW;
              const ry = topRng() * canvasH;
              ctx.fillStyle =
                topRng() > 0.5 ? darkenColor(it.color, 0.07) : lightenColor(it.color, 0.07);
              ctx.fillRect(rx, ry, 2, 2);
            }
          } else if (textureType === "leather") {
            ctx.globalAlpha = 0.15;
            ctx.fillStyle = darkenColor(it.color, 0.1);
            for (let j = 0; j < 70; j++) {
              const rx = topRng() * canvasW;
              const ry = topRng() * canvasH;
              const rSize = (8 + topRng() * 18) * (Math.min(canvasW, canvasH) / 256);
              ctx.beginPath();
              ctx.ellipse(rx, ry, rSize, rSize * 0.75, topRng() * Math.PI, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.globalAlpha = 1;
            ctx.strokeStyle = darkenColor(it.color, 0.2);
            ctx.lineWidth = 0.6;
            for (let j = 0; j < 100; j++) {
              const rx = topRng() * canvasW;
              const ry = topRng() * canvasH;
              ctx.beginPath();
              ctx.moveTo(rx, ry);
              ctx.lineTo(rx + (topRng() - 0.5) * 6, ry + (topRng() - 0.5) * 6);
              ctx.stroke();
            }
          } else if (textureType === "stone") {
            for (let j = 0; j < 5; j++) {
              let x = topRng() * canvasW;
              let y = topRng() * canvasH;
              ctx.strokeStyle =
                topRng() > 0.5 ? lightenColor(it.color, 0.25) : darkenColor(it.color, 0.2);
              ctx.lineWidth = 0.5 + topRng() * 1.5;
              ctx.beginPath();
              ctx.moveTo(x, y);
              for (let seg = 0; seg < 6; seg++) {
                x += (topRng() - 0.5) * (canvasW * 0.25);
                y += (topRng() - 0.5) * (canvasH * 0.25);
                ctx.lineTo(x, y);
              }
              ctx.stroke();
            }
          }

          // Draw selection border if selected
          if (selectedIds.has(it.id)) {
            ctx.strokeStyle = "#a855f7";
            ctx.lineWidth = Math.max(4, Math.min(canvasW, canvasH) * 0.04);
            ctx.strokeRect(0, 0, canvasW, canvasH);
          }
        }

        const tex = new THREE.CanvasTexture(canvas);
        topMat.map = tex;

        // Box groups: [+x, -x, +y(top), -y(bottom), +z, -z].
        // Cylinder groups: [side, top, bottom].
        const faceMats: THREE.Material[] = isCircle
          ? [sideMat, topMat, sideMat]
          : [sideMat, sideMat, topMat, sideMat, sideMat, sideMat];

        const itemMesh = new THREE.Mesh(itemGeo, faceMats);
        itemMesh.position.x = room.x + it.x + it.width / 2 - centerX;
        itemMesh.position.z = room.y + it.y + it.length / 2 - centerZ;
        itemMesh.position.y = itElev + itHeight / 2;

        itemMesh.rotation.y = -(it.rotation * Math.PI) / 180;
        itemMesh.castShadow = true;
        itemMesh.receiveShadow = true;
        scene.add(itemMesh);
        activeItemMeshes.set(it.id, itemMesh);

        if (selectedIds.has(it.id)) {
          const highlightGeo: THREE.BufferGeometry = isCircle
            ? new THREE.CylinderGeometry(0.5, 0.5, 1, 32)
            : new THREE.BoxGeometry(it.width + 1.5, itHeight + 1.5, it.length + 1.5);
          if (isCircle) {
            (highlightGeo as THREE.CylinderGeometry).scale(
              it.width + 1.5,
              itHeight + 1.5,
              it.length + 1.5,
            );
          }
          const highlightMat = new THREE.MeshBasicMaterial({
            color: "#a855f7",
            wireframe: true,
            transparent: true,
            opacity: 0.6,
          });
          const highlightMesh = new THREE.Mesh(highlightGeo, highlightMat);
          itemMesh.add(highlightMesh);
        }
      }
    }

    // --- Toggleable Light Sources ---
    // Moved out to its own effect below (right after this one) so that
    // flipping "Enable Lighting" or an individual fixture's toggle doesn't
    // tear down and rebuild this entire scene -- see that effect's doc
    // comment for the full reasoning.

    // --- Animation Loop ---
    // Captured once, before anything can mutate it, so the fade loop below
    // has the glass's original "not faded" transmission to scale down from.
    const baseGlassTransmission = glassMat.transmission;
    const glassOpacity = glassMat.opacity;
    let animationFrameId: number;
    const animate = () => {
      animationFrameId = requestAnimationFrame(animate);
      controls.update();

      // Dynamically fade walls blocking the camera view
      const camX = camera.position.x;
      const camZ = camera.position.z;

      // Calculate camera polar angle (phi) relative to controls.target to check pitch angle
      const dir = new THREE.Vector3().copy(camera.position).sub(controls.target);
      const phi = Math.acos(THREE.MathUtils.clamp(dir.y / dir.length(), -1, 1));

      // Fade factor scales from 0 (at phi <= 0.8 rad, viewed from above) to 1 (at phi >= 1.1 rad, horizontal view)
      let fadeFactor = 0;
      if (phi > 0.8) {
        fadeFactor = Math.min(1, (phi - 0.8) / 0.3);
      }

      for (const c of ceilings) {
        // Deliberately the SAME rule the walls use below, not a bespoke one.
        // A ceiling is just a horizontal wall: it blocks the view when the
        // camera is on its outward (upper) side, and how much it fades is
        // the same fadeFactor -- solid when you look straight down at the
        // building, dissolved to wallFadeOpacity as the view swings toward
        // horizontal and it starts hiding the room.
        //
        // An earlier version faded it to wallFadeOpacity * 0.4 whenever the
        // camera was above it at all, which pinned it at ~10% opacity from
        // essentially every angle -- so a ceiling read as "not there",
        // whether the room was sloped or not.
        let targetOpacity = 1;
        const hysteresisCm = 20;
        const isBlocking = c.isBlockingState
          ? camera.position.y > c.height - hysteresisCm
          : camera.position.y > c.height + hysteresisCm;
        c.isBlockingState = isBlocking;

        if (isBlocking) {
          targetOpacity = THREE.MathUtils.lerp(1.0, wallFadeOpacityRef.current, fadeFactor);
        }

        c.currentOpacity = settleOpacity(
          THREE.MathUtils.lerp(c.currentOpacity, targetOpacity, 0.12),
          targetOpacity,
        );
        c.group.traverse((child) => {
          if (child instanceof THREE.Mesh && child.material) {
            // A roof window's glass is glass whatever the ceiling's doing,
            // exactly as in the wall loop below.
            const isGlass = child.userData.isGlassPane === true;
            const mats = Array.isArray(child.material) ? child.material : [child.material];
            mats.forEach((m) => {
              // Only transparent while actually translucent -- see the wall
              // loop below for why a permanently-transparent surface is
              // invisible through any glass in the scene.
              setMaterialTransparency(m, isGlass || isTranslucent(c.currentOpacity));
              m.opacity = isGlass ? glassOpacity * c.currentOpacity : c.currentOpacity;
              // Writing depth while translucent makes the furniture behind
              // it vanish rather than show through.
              if (!isGlass) m.depthWrite = c.currentOpacity > 0.95;
              if (isGlass && m instanceof THREE.MeshPhysicalMaterial) {
                m.transmission = baseGlassTransmission * c.currentOpacity;
              }
            });
          }
        });
      }

      for (const w of walls) {
        let targetOpacity = 1.0;

        // Blocking if the camera sits on the outward side of this wall's
        // own plane, past a margin scaled to that wall's own room instance
        // -- a single generic test that works for an axis-aligned
        // rectangular room's walls exactly as well as an L/T polygon
        // hallway's, and (unlike the old top/bottom/left/right string
        // heuristic this replaces) also generalizes correctly to any
        // number of rooms placed anywhere in the shared scene.
        //
        // Hysteresis band around fadeThreshold (rather than a single hard
        // cutoff): which side of the threshold flips the boolean depends
        // on the wall's CURRENT state, so a camera sitting almost exactly
        // on the threshold -- which happens constantly while orbiting near
        // a wall, or at any of the many wall-to-wall junctions in a
        // multi-room apartment -- can't flip it back and forth every
        // single frame. Without this, isBlocking (and therefore
        // targetOpacity) itself flickers, and the opacity lerp below is
        // just smoothly chasing an unstable target, which still reads as
        // visible flicker despite the smoothing.
        const dot = (camX - w.mid.x) * w.normal.x + (camZ - w.mid.z) * w.normal.z;
        const hysteresis = w.fadeThreshold * 0.5;
        const isBlocking = w.isBlockingState
          ? dot > w.fadeThreshold - hysteresis
          : dot > w.fadeThreshold + hysteresis;
        w.isBlockingState = isBlocking;

        if (isBlocking) {
          targetOpacity = THREE.MathUtils.lerp(1.0, wallFadeOpacityRef.current, fadeFactor);
        }

        // Snapped once it's close enough: the lerp only ever *approaches*
        // its target, so a wall coming back to solid would otherwise sit at
        // 0.997 for the best part of a second -- still counted translucent,
        // and so still missing from every window's glass -- long after it
        // looks solid.
        w.currentOpacity = settleOpacity(
          THREE.MathUtils.lerp(w.currentOpacity, targetOpacity, 0.12),
          targetOpacity,
        );

        w.group.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            if (child.material) {
              const isGlass = child.userData.isGlassPane === true;
              const translucent = isTranslucent(w.currentOpacity);
              const mats = Array.isArray(child.material) ? child.material : [child.material];
              mats.forEach((mat) => {
                // A wall is flagged `transparent` only while it is actually
                // translucent, and never merely because it *might* fade.
                //
                // This is not a micro-optimisation. three.js renders the
                // refraction seen through a `transmission` material from a
                // dedicated pass containing ONLY opaque objects -- every
                // transparent one is excluded by construction. Walls used
                // to be marked transparent unconditionally, every frame,
                // so no wall existed as far as any glass was concerned:
                // looking in through a window from outside showed the
                // ground grid where the room's far walls should have been.
                // Big terrace-door glazing made it impossible to miss.
                //
                // The glass pane itself is genuinely transparent and stays
                // that way -- flipping it opaque would make windows solid.
                setMaterialTransparency(mat, isGlass || translucent);
                mat.opacity = w.currentOpacity;
                // Writing depth while translucent hides whatever is behind
                // the wall instead of letting it show through -- the same
                // rule the ceiling loop above already uses. The glass keeps
                // its own setting, which the window build chose.
                if (!isGlass) mat.depthWrite = !translucent;
                // A window's glass pane is a MeshPhysicalMaterial with
                // `transmission` > 0 (see localGlassMat above) -- that
                // property renders real refraction through a dedicated pass
                // and stays visually solid almost regardless of `opacity`,
                // so without this the glass looked untouched by the fade
                // while the wall around it vanished. Scaling transmission
                // down in step with currentOpacity makes it behave like a
                // plain alpha-blended surface once it's faded, so it
                // recedes along with its wall instead of standing out.
                if (child.userData.isGlassPane && mat instanceof THREE.MeshPhysicalMaterial) {
                  mat.transmission = baseGlassTransmission * w.currentOpacity;
                }
                child.castShadow = w.currentOpacity > 0.45;
                child.receiveShadow = w.currentOpacity > 0.45;
              });
            }
          } else if (child instanceof THREE.LineSegments) {
            if (child.material) {
              const mats = Array.isArray(child.material) ? child.material : [child.material];
              mats.forEach((mat) => {
                setMaterialTransparency(mat, isTranslucent(w.currentOpacity));
                mat.opacity = w.currentOpacity;
              });
            }
          }
        });
      }

      renderer.render(scene, camera);
    };
    animate();

    // --- Resize Handler ---
    const handleResize = () => {
      if (!containerRef.current) return;
      const w = containerRef.current.clientWidth;
      const h = containerRef.current.clientHeight;
      if (w === 0 || h === 0) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      // Resizing clears the canvas; drawn again before this frame is shown.
      renderer.render(scene, camera);
    };
    // The container, not the window: turning a phone resizes the window first and lays the page
    // out afterwards, so a window listener measures the old size.
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    // --- Cleanup ---
    return () => {
      resizeObserver.disconnect();
      cancelAnimationFrame(animationFrameId);

      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          // Geometry/material of a cloned Kenney kit model instance are
          // shared with kitModelCache's template (THREE.Object3D.clone()
          // is shallow) and every other instance of the same file -- never
          // dispose those here, only the genuinely-per-rebuild box/cylinder
          // geometry and materials created above.
          if (obj.userData.sharedFromKitCache) return;
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((mat) => mat.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });

      // Stash the view the user left this scene in so the next setup
      // (whatever triggers it) can restore it instead of recomputing the
      // default framing -- see savedCameraStateRef's doc comment.
      savedCameraStateRef.current = {
        position: camera.position.clone(),
        target: controls.target.clone(),
      };

      controls.dispose();
      renderer.dispose();

      dirLightRef.current = null;
      controlsRef.current = null;
      cameraRef.current = null;
      sceneRef.current = null;
    };
  }, [
    rooms,
    selectedIds,
    isDark,
    sceneBounds,
    sunlightAngle,
    sunlightEnabled,
    kitModelVersion,
    showFlooring,
    showCeiling,
    // showNames deliberately NOT here: labels are their own effect (below), like the lights.
    // lightingEnabled/lightsOff deliberately NOT here -- see the separate
    // "Toggleable Light Sources" effect right below, which handles those
    // without rebuilding this entire (expensive) scene.
  ]);

  // --- Item labels ---
  // Names floating over the items, whatever they're drawn as. They used to be painted on the top
  // of the plain boxes only, so for everything with a model the checkbox did nothing. Attached to
  // the scene the main effect built (sceneRef) and rebuilt with it, without rebuilding it.
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !showNames) return;
    const { centerX, centerZ } = sceneBounds;
    const group = new THREE.Group();
    for (const room of rooms) {
      for (const it of room.items) {
        const top =
          resolveEffectiveElevation(it, room.items) +
          (it.height ?? getDefaultHeight(it.icon, it.kind));
        const label = buildLabelSprite(it.name, isDark);
        label.position.set(
          room.x + it.x + it.width / 2 - centerX,
          top + LABEL_GAP_CM,
          room.y + it.y + it.length / 2 - centerZ,
        );
        group.add(label);
      }
    }
    scene.add(group);
    return () => {
      scene.remove(group);
      for (const label of group.children as THREE.Sprite[]) {
        label.material.map?.dispose();
        label.material.dispose();
      }
    };
  }, [
    rooms,
    showNames,
    isDark,
    sceneBounds,
    // Not used here, but each of these makes the main effect build a new scene to attach to.
    selectedIds,
    sunlightAngle,
    sunlightEnabled,
    kitModelVersion,
    showFlooring,
    showCeiling,
  ]);

  // --- Toggleable Light Sources ---
  // A separate, lightweight effect rather than folding this into the main
  // scene-building effect above: that effect tears down and rebuilds
  // EVERYTHING (walls, furniture, kit models, camera, controls, the whole
  // renderer) on every dependency change, which means simply flipping
  // "Enable Lighting" or one fixture's on/off toggle used to reset the
  // camera back to its default framing too -- jarring, and not what
  // toggling a light should do. This effect instead reuses the exact same
  // THREE.Scene the main effect built (via sceneRef) and only adds/removes
  // its own dedicated THREE.Group of light-only objects, leaving the
  // camera, controls, and everything else the user is looking at alone.
  //
  // It still depends on every input that makes the main effect above build
  // a brand new Scene object (rooms, selectedIds, showNames, isDark,
  // sceneBounds, sunlightAngle, sunlightEnabled, kitModelVersion) so that
  // when one of THOSE changes and a fresh scene is created, this effect
  // re-attaches its light group to it too -- otherwise a rebuild triggered
  // by something unrelated to lighting (e.g. toggling dark mode) would
  // leave the new scene with no lights until the next lighting-specific
  // change.
  //
  // This renderer has no real bloom/volumetric pipeline, so "glow" is
  // faked with layered, additive-blended, unlit (MeshBasicMaterial)
  // shapes -- several nested, increasingly large + increasingly
  // transparent copies of the same shape, rather than one hard-edged
  // shape at a single opacity. Additive blending means overlapping layers
  // naturally brighten toward the center, which is what actually reads as
  // "soft diffuse glow" instead of a flat, uniformly-colored silhouette
  // with a visible edge.
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    const lightGroup = new THREE.Group();
    scene.add(lightGroup);

    if (lightingEnabled) {
      const { centerX, centerZ } = sceneBounds;
      const lightColor = "#ffe1b0";
      const addGlowLayer = (
        geometry: THREE.BufferGeometry,
        opacity: number,
        extra?: Partial<THREE.MeshBasicMaterialParameters>,
      ) => {
        const mesh = new THREE.Mesh(
          geometry,
          new THREE.MeshBasicMaterial({
            color: lightColor,
            transparent: true,
            opacity,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            ...extra,
          }),
        );
        lightGroup.add(mesh);
        return mesh;
      };

      for (const room of rooms) {
        for (const it of room.items) {
          const preset = it.icon ? PRESET_BY_KEY[it.icon] : undefined;
          if (!preset?.isLightSource || lightsOff.has(it.id)) continue;

          const itHeight = it.height ?? getDefaultHeight(it.icon, it.kind);
          const itElev = resolveEffectiveElevation(it, room.items);
          const worldX = room.x + it.x + it.width / 2 - centerX;
          const worldZ = room.y + it.y + it.length / 2 - centerZ;
          // Near the shade/bulb of the fixture, not its floor-contact
          // point -- a floor lamp's light should come from up near its
          // shade, not from the floor beneath its base.
          const worldY = itElev + itHeight * 0.85;

          // Bigger fixtures read as brighter/more prominent than small
          // ones (a dining chandelier vs. a desk lamp), scaled off the
          // item's own footprint against a "typical lamp" baseline and
          // clamped so nothing vanishes or blows out the whole room.
          const sizeFactor = Math.min(2.4, Math.max(0.65, Math.max(it.width, it.length) / 38));

          // Ceiling/pendant/sconce/chandelier fixtures (see the "wall"
          // layer's doc comment in types/planner.ts) get a real downward
          // SpotLight plus a soft diffuse wash -- a lamp sitting on the
          // floor or a desk doesn't have a comparable single "beam," so it
          // just gets a stronger omnidirectional PointLight instead.
          const isDownlight = (it.layer ?? "main") === "wall";

          if (isDownlight) {
            // Wide angle + heavy penumbra: a real pendant/ceiling light
            // washes a broad area softly, it doesn't project a crisp
            // theatrical spotlight beam. This SpotLight still does the
            // actual falloff work (it's what makes nearby surfaces read
            // brighter than far ones), it just no longer gets a fake
            // beam-shaped mesh drawn along its cone -- see the
            // RectAreaLight below for that.
            const spotAngle = Math.PI / 4.2; // ~43 degrees
            const spotLight = new THREE.SpotLight(
              lightColor,
              22 * sizeFactor,
              500,
              spotAngle,
              0.95,
              0.85,
            );
            spotLight.position.set(worldX, worldY, worldZ);
            const spotTarget = new THREE.Object3D();
            spotTarget.position.set(worldX, 0, worldZ);
            lightGroup.add(spotTarget);
            spotLight.target = spotTarget;
            spotLight.castShadow = false;
            lightGroup.add(spotLight);

            // RectAreaLight: per the three.js manual's lights article
            // (https://threejs.org/manual/#en/lights), this is the light
            // type built for "a rectangular area of light like ... a
            // frosted sky light in a ceiling" -- exactly the fixture
            // we're modeling, and a real light rather than a translucent
            // mesh standing in for one. It has no cone/beam shape at all;
            // it just radiates softly from its rectangle, facing the
            // direction it's rotated toward (down, here), which is what
            // reads as a natural, diffuse ceiling wash instead of a hard
            // "flashlight" cone. Requires MeshStandardMaterial/
            // MeshPhysicalMaterial surfaces to receive it, which the
            // room's walls/floor/furniture already use.
            const panelSize = Math.max(22, Math.min(it.width, it.length) * 0.9) * sizeFactor;
            const rectLight = new THREE.RectAreaLight(
              lightColor,
              18 * sizeFactor,
              panelSize,
              panelSize,
            );
            rectLight.position.set(worldX, worldY, worldZ);
            rectLight.rotation.x = -Math.PI / 2; // face straight down
            lightGroup.add(rectLight);

            // Stop the floor pool a bit above true floor level (0), clear
            // of any "under" layer item (rugs, mats -- always <= 3cm tall,
            // see the catalog integrity test for that constraint) sitting
            // underneath. These are unlit, depthWrite:false planes/shells,
            // so anything else occupying the exact same y coordinate as
            // one of them is a textbook z-fighting setup -- the rug's
            // opaque top face and a coplanar glow disc at the same height
            // flicker as the depth test's result flips between them frame
            // to frame. This clearance was the actual cause of a reported
            // flickering rug once lighting was enabled.
            const floorClearance = 3.5;
            const dropHeight = Math.max(worldY - floorClearance, 1);

            // Pool of light roughly where the fixture's downward light
            // actually lands -- previously the base of a fake beam cone;
            // now just a standalone soft disc sized off the same spot
            // angle, since there's no cone mesh to inherit its radius
            // from anymore. Single disc (three stacked rings previously
            // read as visible concentric bands rather than one clean
            // spot).
            const beamRadius = Math.tan(spotAngle) * dropHeight;
            const poolDisc = addGlowLayer(
              new THREE.CircleGeometry(beamRadius, 32),
              Math.min(0.34, 0.26 * sizeFactor),
            );
            poolDisc.rotation.x = -Math.PI / 2;
            poolDisc.position.set(worldX, floorClearance, worldZ);
          } else {
            const pointLight = new THREE.PointLight(
              lightColor,
              7.5 * sizeFactor,
              Math.max(it.width, it.length, 60) * 18,
              1.4,
            );
            pointLight.position.set(worldX, worldY, worldZ);
            // Many small lamps casting shadows gets expensive fast and
            // reads as noisy flicker more than realism at this scale --
            // the directional sun light above already owns shadows.
            pointLight.castShadow = false;
            lightGroup.add(pointLight);
          }

          // Glowing bulb: a bright unlit core plus three soft additive
          // halos (each bigger and fainter than the last), scaled by the
          // same sizeFactor, so the fixture visibly reads as "on" up close
          // no matter how the real light above falls off across the room.
          const bulbRadius = Math.min(6, Math.max(it.width, it.length) * 0.1) * sizeFactor;
          const bulbMesh = new THREE.Mesh(
            new THREE.SphereGeometry(bulbRadius, 14, 14),
            new THREE.MeshBasicMaterial({ color: "#fffcf2" }),
          );
          bulbMesh.position.set(worldX, worldY, worldZ);
          lightGroup.add(bulbMesh);

          const haloLayers = [
            { radiusMult: 2.2, opacity: 0.55 },
            { radiusMult: 3.8, opacity: 0.3 },
            { radiusMult: 6, opacity: 0.13 },
          ];
          for (const layer of haloLayers) {
            const halo = addGlowLayer(
              new THREE.SphereGeometry(bulbRadius * layer.radiusMult, 14, 14),
              layer.opacity,
            );
            halo.position.set(worldX, worldY, worldZ);
          }
        }
      }
    }

    return () => {
      lightGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((mat) => mat.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
      scene.remove(lightGroup);
    };
  }, [
    rooms,
    selectedIds,
    isDark,
    sceneBounds,
    sunlightAngle,
    sunlightEnabled,
    kitModelVersion,
    lightingEnabled,
    lightsOff,
  ]);

  // Is German language active?
  const isDe = lang === "de";

  // Shared body for both the desktop always-visible panel and the mobile
  // bottom sheet (see useMobileViewOnly) -- every one of these is a genuine
  // view option (labels/sunlight/wall opacity/camera reset), not an editing
  // tool, so nothing needs to be dropped for mobile, just re-presented.
  const controlsBody = (
    <>
      {/* Toggle displays */}
      <div className="flex flex-col gap-2">
        <label className="flex items-center gap-2 cursor-pointer font-medium">
          <input
            type="checkbox"
            checked={showNames}
            onChange={(e) => setShowNames(e.target.checked)}
            className="h-3.5 w-3.5 cursor-pointer rounded border-gray-300 accent-primary text-primary focus:ring-primary"
          />
          <span>{isDe ? "Beschriftungen anzeigen" : "Show Item Labels"}</span>
        </label>

        <label className="flex items-center gap-2 cursor-pointer font-medium">
          <input
            type="checkbox"
            checked={showFlooring}
            onChange={(e) => setShowFlooring(e.target.checked)}
            className="h-3.5 w-3.5 cursor-pointer rounded border-gray-300 accent-primary text-primary focus:ring-primary"
          />
          <span>{isDe ? "Bodenbelag anzeigen" : "Show Flooring"}</span>
        </label>

        <label className="flex items-center gap-2 cursor-pointer font-medium">
          <input
            type="checkbox"
            checked={showCeiling}
            onChange={(e) => setShowCeiling(e.target.checked)}
            className="h-3.5 w-3.5 cursor-pointer rounded border-gray-300 accent-primary text-primary focus:ring-primary"
          />
          <span>{isDe ? "Decke anzeigen" : "Show Ceiling"}</span>
        </label>

        <label className="flex items-center gap-2 cursor-pointer font-medium">
          <input
            type="checkbox"
            checked={sunlightEnabled}
            onChange={(e) => setSunlightEnabled(e.target.checked)}
            className="h-3.5 w-3.5 cursor-pointer rounded border-gray-300 accent-primary text-primary focus:ring-primary"
          />
          <span>{isDe ? "Sonnenlicht aktivieren" : "Enable Sunlight"}</span>
        </label>

        <label className="flex items-center gap-2 cursor-pointer font-medium">
          <input
            type="checkbox"
            checked={lightingEnabled}
            onChange={(e) => setLightingEnabled(e.target.checked)}
            className="h-3.5 w-3.5 cursor-pointer rounded border-gray-300 accent-primary text-primary focus:ring-primary"
          />
          <span>{isDe ? "Beleuchtung aktivieren" : "Enable Lighting"}</span>
        </label>
      </div>

      {/* Per-fixture light toggles -- every lamp/ceiling-light/sconce
          currently placed anywhere in view (see Preset.isLightSource),
          individually switchable once the master toggle above is on. */}
      {lightingEnabled && lightSourceItems.length > 0 && (
        <div className="flex flex-col gap-1 border-t border-border/20 pt-2">
          <span className="text-[10px] font-semibold text-muted-foreground">
            {isDe ? "Einzelne Lichtquellen" : "Individual Lights"}
          </span>
          <div className="flex flex-col gap-1 max-h-28 overflow-y-auto pr-1">
            {lightSourceItems.map((li) => (
              <label
                key={li.id}
                className="flex items-center gap-2 cursor-pointer text-[11px] font-medium"
              >
                <input
                  type="checkbox"
                  checked={!lightsOff.has(li.id)}
                  onChange={() => toggleItemLight(li.id)}
                  className="h-3 w-3 cursor-pointer rounded border-gray-300 accent-primary text-primary focus:ring-primary"
                />
                <span className="truncate">{li.name}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Sunlight Angle Slider */}
      {sunlightEnabled && (
        <div className="flex flex-col gap-1">
          <div className="flex justify-between text-[10px] text-muted-foreground font-semibold">
            <span>{isDe ? "Sonnenlicht-Winkel" : "Sunlight Angle"}</span>
            <span>{sunlightAngle}°</span>
          </div>
          <input
            type="range"
            min="0"
            max="360"
            step="5"
            value={sunlightAngle}
            onChange={(e) => setSunlightAngle(Number(e.target.value))}
            className="h-1 w-full cursor-pointer bg-slate-200 accent-primary rounded-lg appearance-none dark:bg-slate-700"
          />
        </div>
      )}

      {/* Wall Opacity Slider */}
      <div className="flex flex-col gap-1">
        <div className="flex justify-between text-[10px] text-muted-foreground font-semibold">
          <span>{isDe ? "Wand-Transparenz" : "Faded Wall Opacity"}</span>
          <span>{Math.round(wallFadeOpacity * 100)}%</span>
        </div>
        <input
          type="range"
          min="0"
          max="1"
          step="0.05"
          value={wallFadeOpacity}
          onChange={(e) => setWallFadeOpacity(Number(e.target.value))}
          className="h-1 w-full cursor-pointer bg-slate-200 accent-primary rounded-lg appearance-none dark:bg-slate-700"
        />
      </div>

      {/* Reset Camera Button */}
      <HoverTooltip
        content={isDe ? "Kamera zurücksetzen (Taste 0 / Esc)" : "Reset camera target (Key 0 / Esc)"}
      >
        <button
          onClick={resetCamera}
          className="mt-1.5 w-full h-8 text-[11px] bg-primary text-primary-foreground font-semibold rounded-lg shadow hover:bg-primary/95 flex items-center justify-center gap-1.5 transition-all active:scale-[0.97]"
        >
          {isDe ? "Ansicht zurücksetzen" : "Reset Camera View"}
          <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[9px] bg-primary-foreground/20 text-primary-foreground rounded border border-primary-foreground/10">
            Esc / 0
          </kbd>
        </button>
      </HoverTooltip>

      {/* Keyboard instructions -- not applicable on mobile (no keyboard/
          right-click), so this block is skipped there entirely. */}
      {!isMobileViewOnly && (
        <div className="border-t border-border/20 pt-2 text-[9px] text-muted-foreground/80 leading-relaxed flex flex-col gap-1">
          <div>
            •{" "}
            {isDe
              ? "Ziehen: Drehen • Rechtsklick: Verschieben"
              : "Drag: Rotate • Right-click: Pan camera"}
          </div>
          <div>
            •{" "}
            {isDe
              ? "Pfeiltasten: Kamera im Raum bewegen"
              : "Arrow Keys: Move camera in horizontal plane"}
          </div>
          <div>
            •{" "}
            {isDe
              ? "Shift + Pfeiltasten: Schnellere Bewegung"
              : "Shift + Arrow Keys: Fast camera movement"}
          </div>
        </div>
      )}
    </>
  );

  return (
    <div
      ref={containerRef}
      // Pinned to the stage rather than h-full: upright on a phone the stage's height comes from
      // flex, which a percentage can't be measured against.
      className="absolute inset-0 overflow-hidden bg-slate-50/50 rounded-lg"
    >
      {/* Out of the flow, so its fixed pixel size never holds the container open. */}
      <canvas ref={canvasRef} className="absolute inset-0 block" />

      {isMobileViewOnly ? (
        <Drawer open={mobileControlsOpen} onOpenChange={setMobileControlsOpen}>
          <HoverTooltip content={isDe ? "3D-Steuerung" : "3D View Controls"}>
            <DrawerTrigger asChild>
              <button
                aria-label={isDe ? "3D-Steuerung" : "3D View Controls"}
                className="absolute top-3 right-3 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-border/40 bg-background/85 backdrop-blur-md shadow-md text-foreground hover:bg-accent transition-colors"
              >
                <SlidersHorizontal className="h-4 w-4" />
              </button>
            </DrawerTrigger>
          </HoverTooltip>
          <DrawerContent>
            <DrawerHeader>
              <DrawerTitle>{isDe ? "3D-Steuerung" : "3D View Controls"}</DrawerTitle>
            </DrawerHeader>
            <div className="flex flex-col gap-3 px-4 pb-6 text-sm">{controlsBody}</div>
          </DrawerContent>
        </Drawer>
      ) : (
        /* 3D Control Panel Overlay */
        <div className="absolute top-3 right-3 z-10 w-64 max-h-[85vh] overflow-y-auto flex flex-col gap-3 rounded-xl border border-border/40 bg-background/85 backdrop-blur-md p-3.5 shadow-lg select-none text-[11px] text-foreground">
          <div className="flex items-center justify-between font-semibold border-b border-border/20 pb-2 text-xs text-primary">
            <span>{isDe ? "3D-Steuerung" : "3D View Controls"}</span>
          </div>
          {controlsBody}
        </div>
      )}
    </div>
  );
}
