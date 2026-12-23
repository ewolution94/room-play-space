import * as THREE from "three";
import { mulberry32 } from "@/lib/floor-materials";
import type { Item, PresetMaterial } from "@/types/planner";
import { darkenColor, lightenColor } from "@/scene/colors";
import { own } from "@/scene/dispose";

/**
 * Which drawn pattern a material gets on top of the item's own colour. Metal, ceramic, glass and
 * plastic have none: their look is all in the numbers of getMaterialParams.
 */
type TextureType = "wood" | "fabric" | "leather" | "plant" | "rug" | "stone";

export interface MaterialParams {
  textureType: TextureType | null;
  metalness: number;
  roughness: number;
  transparent?: boolean;
  opacity?: number;
}

/** A preset's material (Preset.material) as numbers; without one, a plain default. */
export function getMaterialParams(material?: PresetMaterial): MaterialParams {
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

/** FNV-1a: a stable number from a text, the seed for its noise. */
function hashSeed(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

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

/**
 * The pattern on an item's sides, drawn once per material and colour and kept for the session.
 * Seeded by those two and not by the item, so two equal desks share one grain and it never
 * reshuffles. Handed out as a clone, because `.repeat` depends on the item's size; clones share the
 * drawn picture.
 */
const patterns = new Map<string, THREE.Texture>();

export function sideTexture(type: TextureType, color: string): THREE.Texture {
  const key = `${type}|${color}`;
  let base = patterns.get(key);
  if (!base) {
    base = buildProceduralTexture(type, color, mulberry32(hashSeed(key)));
    patterns.set(key, base);
  }
  const texture = own(base.clone());
  texture.needsUpdate = true;
  return texture;
}

/** The top of an item drawn as a box: its colour and pattern, and a frame while it's selected. */
export function topTexture(
  it: Item,
  type: TextureType | null,
  outline: string | null,
): THREE.Texture {
  // In the item's proportions, or the pattern is squashed.
  const aspect = it.width / it.length;
  const canvasW = Math.max(128, aspect > 1 ? 512 : Math.round(512 * aspect));
  const canvasH = Math.max(128, aspect > 1 ? Math.round(512 / aspect) : 512);
  const canvas = document.createElement("canvas");
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    // Draw background color
    ctx.fillStyle = it.color;
    ctx.fillRect(0, 0, canvasW, canvasH);

    const rng = mulberry32(hashSeed(`${type}|${it.color}`));

    // Draw procedural details
    if (type === "wood") {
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
    } else if (type === "fabric") {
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
    } else if (type === "plant") {
      ctx.fillStyle = darkenColor(it.color, 0.15);
      for (let j = 0; j < 50; j++) {
        const rx = rng() * canvasW;
        const ry = rng() * canvasH;
        const rSize = 3 + rng() * 8;
        ctx.beginPath();
        ctx.ellipse(rx, ry, rSize, rSize / 2, rng() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (type === "rug") {
      for (let j = 0; j < 2000; j++) {
        const rx = rng() * canvasW;
        const ry = rng() * canvasH;
        ctx.fillStyle = rng() > 0.5 ? darkenColor(it.color, 0.07) : lightenColor(it.color, 0.07);
        ctx.fillRect(rx, ry, 2, 2);
      }
    } else if (type === "leather") {
      ctx.globalAlpha = 0.15;
      ctx.fillStyle = darkenColor(it.color, 0.1);
      for (let j = 0; j < 70; j++) {
        const rx = rng() * canvasW;
        const ry = rng() * canvasH;
        const rSize = (8 + rng() * 18) * (Math.min(canvasW, canvasH) / 256);
        ctx.beginPath();
        ctx.ellipse(rx, ry, rSize, rSize * 0.75, rng() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = darkenColor(it.color, 0.2);
      ctx.lineWidth = 0.6;
      for (let j = 0; j < 100; j++) {
        const rx = rng() * canvasW;
        const ry = rng() * canvasH;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx + (rng() - 0.5) * 6, ry + (rng() - 0.5) * 6);
        ctx.stroke();
      }
    } else if (type === "stone") {
      for (let j = 0; j < 5; j++) {
        let x = rng() * canvasW;
        let y = rng() * canvasH;
        ctx.strokeStyle = rng() > 0.5 ? lightenColor(it.color, 0.25) : darkenColor(it.color, 0.2);
        ctx.lineWidth = 0.5 + rng() * 1.5;
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (let seg = 0; seg < 6; seg++) {
          x += (rng() - 0.5) * (canvasW * 0.25);
          y += (rng() - 0.5) * (canvasH * 0.25);
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }

    if (outline) {
      ctx.strokeStyle = outline;
      ctx.lineWidth = Math.max(4, Math.min(canvasW, canvasH) * 0.04);
      ctx.strokeRect(0, 0, canvasW, canvasH);
    }
  }
  return own(new THREE.CanvasTexture(canvas));
}
