import type { Item, Opening, Point, RoomFlooring } from "@/types/planner";
import type { SceneColors } from "@/scene/colors";
import type { WallOpenInterval } from "@/lib/room-adjacency";
import type { WallSlopeMap } from "@/lib/wall-slopes";

/**
 * One room as the 3D scene draws it, in the shared floor-plan space of room-adjacency.ts: `corners`
 * and everything in the room are local (0..width x 0..length, rotation already baked in), `x`/`y` is
 * where the room lies on the floor. A room on its own is a list of one at 0, 0.
 */
export interface RoomInstance3D {
  id: string;
  x: number; // cm
  y: number;
  width: number;
  length: number;
  corners: Point[];
  items: Item[];
  openings: Opening[];
  wallColors: Record<string, string>;
  /** Spans per wall (wallColorKey() format) with no wall at all, open to the neighbour. */
  openWalls: Map<string, WallOpenInterval[]>;
  /** Absent in rooms saved before floors had a material: the default one. */
  flooring?: RoomFlooring;
  /** Floor to ceiling in cm; absent is DEFAULT_CEILING_HEIGHT. */
  ceilingHeight?: number;
  /** Sloped ceilings, keyed like wallColors. */
  wallSlopes?: WallSlopeMap;
}

/** Everything the 3D view shows. */
export interface SceneState {
  rooms: RoomInstance3D[];
  selectedIds: ReadonlySet<string>;
  isDark: boolean;
  colors: SceneColors;
  labels: boolean;
  flooring: boolean;
  ceiling: boolean;
  sunlight: boolean;
  /** Degrees around the plan. */
  sunAngle: number;
  /** The lamps are on, except the items in `lightsOff`. */
  lighting: boolean;
  lightsOff: ReadonlySet<string>;
  /** How much is left of a wall that's in the way, 0..1. */
  wallFade: number;
}
