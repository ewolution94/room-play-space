import { WALL_MOUNT_ELEVATION } from "@/lib/new-item";
import { PRESET_BY_KEY } from "@/lib/planner-presets";
import type { Item, Opening } from "@/types/planner";

// Default room size + furniture for the standalone single-room planner (no
// roomId, i.e. not a room inside the /rooms apartment) -- a fully-furnished
// home office showcasing the real Kenney kit models and procedural
// fallback shapes (see kit-models.ts / procedural-models.ts) rather than a
// handful of flat boxes. Every item's width/length/color is pulled straight
// from its preset's own default (see defaultOfficeItem below) so it exactly
// matches the size resolveRenderMode (kit-models.ts) expects, guaranteeing
// every kitModel-mapped piece here renders as the real 3D model.
export const DEFAULT_ROOM_W = 500;
export const DEFAULT_ROOM_L = 400;

let defaultItemIdCounter = 0;
function defaultOfficeItem(
  key: string,
  x: number,
  y: number,
  opts: { rotation?: number; elevation?: number; swapDims?: boolean } = {},
): Item {
  const preset = PRESET_BY_KEY[key];
  if (!preset) throw new Error(`default office: unknown preset key "${key}"`);
  defaultItemIdCounter += 1;
  // swapDims: this item has no kitModel/proceduralModel (a plain flat box,
  // e.g. the cork board), so there's no 3D mesh to distort -- swapping
  // which of the preset's own w/l becomes width/length is a safe, cheap way
  // to lay it out rotated 90 degrees (hugging a side wall instead of the
  // back wall) without needing an actual THREE.js rotation.
  const width = opts.swapDims ? preset.l : preset.w;
  const length = opts.swapDims ? preset.w : preset.l;
  const item: Item = {
    id: `default-${key}-${defaultItemIdCounter}`,
    name: preset.nameEn,
    width,
    length,
    color: preset.color,
    x,
    y,
    rotation: opts.rotation ?? 0,
    kind: "furniture",
    icon: key,
  };
  if (preset.layer) item.layer = preset.layer;
  if (preset.shape) item.shape = preset.shape;
  if (opts.elevation !== undefined) item.elevation = opts.elevation;
  else if (preset.layer === "wall") item.elevation = preset.elevation ?? WALL_MOUNT_ELEVATION;
  return item;
}

// Both functions below reflect the user's own hand-tuned pass over the
// generated default (exported 2026-07, re-imported here verbatim) --
// positions/rotations/openings match that export exactly (values just
// rounded to 2 decimals, since the originals are raw mouse-drag floats
// with no meaningful extra precision). The one deliberate deviation:
// books-stack keeps using the *current* preset default width/length
// instead of the export's literal 25x20 -- that 25x20 was the preset
// default at export time, before the kitModel aspect-ratio fix (see
// planner-presets.ts's books-stack entry), and hard-coding the old
// pre-fix number here would silently reintroduce the same 3D stretch bug.
export function buildDefaultOfficeOpenings(): Opening[] {
  return [
    {
      id: "default-door-1",
      wall: "bottom",
      position: 310.25,
      width: 90,
      kind: "door",
      hinge: "end",
      swing: "in",
    },
    { id: "default-window-1", wall: "top", position: 190, width: 140, kind: "window" },
    { id: "default-window-2", wall: "right", position: 144.8, width: 100, kind: "window" },
  ];
}

export function buildDefaultOfficeItems(): Item[] {
  defaultItemIdCounter = 0;
  return [
    // Main layer -- desk + seating area, storage along the walls.
    defaultOfficeItem("desk", 170, 15),
    // Every Kenney kit model (and the matching procedural families, like
    // cabinetBox below) is authored "facing" its own local +Z at
    // rotation:0 -- confirmed by inspecting the actual mesh geometry (a
    // chair/sofa/bed's tall backrest/headboard consistently sits at the
    // model's minZ extreme, its origin flush with maxZ=0 on the open/front
    // side). In this app, rotation:0 that means "faces toward larger y"
    // (south/into the room, away from a wall the item is backed up
    // against at y=0). See kit-models.ts for the general note.
    //
    // The desk backs up to the top wall (y=15) and needs no rotation --
    // its front (drawer side, where the chair goes) already faces south at
    // rotation:0. The chair sits just south of the desk, so it needs to
    // face NORTH (back toward the desk) instead of the unrotated default
    // of facing south (away from it) -- rotation:180.
    defaultOfficeItem("chair-office", 220, 100, { rotation: 180 }),
    defaultOfficeItem("bookshelf", 40.26, 6.89),
    // Backed up to the right wall -- faces west (into the room).
    defaultOfficeItem("office-credenza", 409.97, 173.65, { rotation: 90 }),
    // Three filing cabinets stacked flush against the left wall, all
    // facing east (into the room, away from that wall).
    defaultOfficeItem("filing-cabinet", -0.98, 233.67, { rotation: 270 }),
    defaultOfficeItem("filing-cabinet", -0.5, 169.76, { rotation: 270 }),
    defaultOfficeItem("filing-cabinet", -0.37, 106.89, { rotation: 270 }),
    // Reading nook near the bottom wall -- faces north, into the room.
    defaultOfficeItem("guest-chair", 79.24, 338.73, { rotation: 180 }),
    defaultOfficeItem("side-table", 140.1, 346.21),
    defaultOfficeItem("floor-lamp", 443.63, 7.06),
    defaultOfficeItem("plant", 443.92, 343.73),
    defaultOfficeItem("plant", 5.86, 344.36),
    // Under layer -- rug beneath the desk + chair.
    defaultOfficeItem("rug", 150, 80),
    // On-top layer -- desk surface + side-table surface.
    defaultOfficeItem("monitor", 221.75, 21.85, { elevation: 75 }),
    defaultOfficeItem("desk-lamp", 302.92, 21.12, { elevation: 75 }),
    defaultOfficeItem("books-stack", 175.37, 20.01, { elevation: 75 }),
    // A laptop open next to the monitor, given a slight stylistic tilt
    // instead of sitting perfectly axis-aligned.
    defaultOfficeItem("laptop", 180.42, 52.4, { rotation: 333.9, elevation: 75 }),
    defaultOfficeItem("plant-small", 145.1, 361.21, { elevation: 55 }),
    // Wall layer -- overhead light + a cork board for the "office" feel.
    defaultOfficeItem("pendant-light", 235, 185, { elevation: 175 }),
    defaultOfficeItem("corkboard", 487.88, 45.94, { swapDims: true, elevation: 140 }),
  ];
}
