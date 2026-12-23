import {
  legFrame,
  cabinetBox,
  cubeGridShelf,
  ladderShelf,
  doorWardrobe,
  panelAccentBox,
  pedestalFixture,
  tubShape,
} from "@/lib/procedural/cases";
import {
  poleLamp,
  bunkBedShape,
  loungerShape,
  potAndFoliage,
  domedCart,
  standAndPole,
  hingedScreen,
  gamepadShape,
  taperedVessel,
  railGate,
  ballPit,
} from "@/lib/procedural/single";
import {
  postShelfUnit,
  pegGridPanel,
  ladderShape,
  cylinderTank,
  lidBox,
  treadmillShape,
  exerciseBikeShape,
  dumbbellRackShape,
  squatRackShape,
} from "@/lib/procedural/workout";
import {
  wallBarShape,
  catTreeShape,
  crateShape,
  bowlStation,
  firePitShape,
  hammockShape,
  cribShape,
  highChairShape,
  beanBagShape,
  paddedBaseShape,
} from "@/lib/procedural/outdoor-kids";
import type { Dimensions3D, ProceduralGenerator, ProceduralPart } from "@/lib/procedural/parts";
import type { ProceduralModel } from "@/types/planner";

export type { Dimensions3D, ProceduralPart } from "@/lib/procedural/parts";

export const PROCEDURAL_GENERATORS: Record<string, ProceduralGenerator> = {
  legFrame,
  cabinetBox,
  cubeGridShelf,
  ladderShelf,
  doorWardrobe,
  postShelfUnit,
  pegGridPanel,
  ladderShape,
  cylinderTank,
  lidBox,
  treadmillShape,
  exerciseBikeShape,
  dumbbellRackShape,
  squatRackShape,
  wallBarShape,
  catTreeShape,
  crateShape,
  bowlStation,
  firePitShape,
  hammockShape,
  cribShape,
  highChairShape,
  beanBagShape,
  paddedBaseShape,
  panelAccentBox,
  pedestalFixture,
  tubShape,
  poleLamp,
  bunkBedShape,
  loungerShape,
  potAndFoliage,
  domedCart,
  standAndPole,
  hingedScreen,
  gamepadShape,
  taperedVessel,
  railGate,
  ballPit,
};

/** Every family name a Preset.proceduralModel is allowed to reference. */
export const PROCEDURAL_FAMILIES = Object.keys(PROCEDURAL_GENERATORS);

/**
 * Resolves a preset's proceduralModel spec against this item's actual
 * current dimensions. Returns an empty array (falls back to the plain box)
 * if the family name doesn't match a known generator -- defensive only;
 * a catalog-integrity test asserts every preset's family is real.
 */
export function generateProceduralParts(
  model: ProceduralModel,
  dims: Dimensions3D,
): ProceduralPart[] {
  const gen = PROCEDURAL_GENERATORS[model.family];
  if (!gen) return [];
  return gen(dims, model.params ?? {});
}
