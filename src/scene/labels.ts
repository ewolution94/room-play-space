import * as THREE from "three";
import { own } from "@/scene/dispose";

const LABEL_HEIGHT_CM = 10;
/** Between an item's top and its label. */
export const LABEL_GAP_CM = 12;

/** An item's name on a small pill that always faces the camera and shows through walls. */
export function buildLabel(text: string, isDark: boolean): THREE.Sprite {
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
  const map = own(new THREE.CanvasTexture(canvas));
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false }));
  sprite.scale.set((LABEL_HEIGHT_CM * canvas.width) / canvas.height, LABEL_HEIGHT_CM, 1);
  sprite.renderOrder = 10;
  return sprite;
}
