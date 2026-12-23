import chairBaseUrl from "@/assets/chair-base.png";
import sofaUrl from "@/assets/presets/sofa.png";
import armchairUrl from "@/assets/presets/armchair.png";
import bedUrl from "@/assets/presets/bed.png";
import roundTableUrl from "@/assets/presets/round-table.png";
import type { Preset } from "@/types/planner";

/** The catalogue: bedrooms, seating, tables and storage. */
export const LIVING_PRESETS: Preset[] = [
  // ---------------------------------------------------------------------
  // MAIN layer -- freestanding furniture, collides normally (unchanged
  // behavior for every item below unless noted). `h` is the real-world
  // height in cm, used for the 3D view. `material` is an explicit hint for
  // the 3D view's surface treatment (see getMaterialParams in
  // src/scene/item-textures.ts) -- wood grain, upholstery weave, brushed metal, glossy
  // ceramic, and so on. This used to be *guessed* from keywords in the
  // item's icon key/name, which had real gaps (several wood/fabric/metal
  // pieces fell through to a flat generic material) and at least one
  // outright bug (a "bed" keyword match made bunk-bed render in upholstery
  // fabric); every preset now sets it explicitly.
  // ---------------------------------------------------------------------

  // Seating
  {
    key: "chair-office",
    category: "seating",
    nameEn: "Office chair",
    nameDe: "Bürostuhl",
    w: 60,
    l: 60,
    h: 85,
    color: "#5e7777",
    iconUrl: chairBaseUrl,
    material: "leather",
    kitModel: {
      file: "chairDesk.glb",
      minX: 0,
      minY: 0,
      minZ: -31.43,
      maxX: 33.5,
      maxY: 60.76,
      maxZ: 0,
    },
  },
  {
    key: "armchair",
    category: "seating",
    nameEn: "Armchair",
    nameDe: "Sessel",
    w: 90,
    l: 90,
    h: 80,
    color: "#f15e57",
    iconUrl: armchairUrl,
    material: "fabric",
    kitModel: {
      file: "loungeChairRelax.glb",
      minX: 0,
      minY: 0,
      minZ: -67.47,
      maxX: 49,
      maxY: 63,
      maxZ: 0,
    },
  },
  {
    key: "sofa",
    category: "seating",
    nameEn: "Sofa",
    nameDe: "Sofa",
    w: 220,
    l: 95,
    h: 80,
    color: "#5b84dd",
    iconUrl: sofaUrl,
    material: "fabric",
    kitModel: {
      file: "loungeDesignSofa.glb",
      minX: 0,
      minY: 0,
      minZ: -41,
      maxX: 112,
      maxY: 40,
      maxZ: 0,
    },
  },
  {
    key: "loveseat",
    category: "seating",
    nameEn: "Loveseat",
    nameDe: "Zweisitzer-Sofa",
    w: 150,
    l: 90,
    h: 80,
    color: "#f15e57",
    material: "fabric",
    kitModel: { file: "loungeSofa.glb", minX: 0, minY: 0, minZ: -41, maxX: 98, maxY: 46, maxZ: 0 },
  },
  {
    key: "accent-chair",
    category: "seating",
    nameEn: "Accent chair",
    nameDe: "Akzentstuhl",
    w: 70,
    l: 70,
    h: 80,
    color: "#f15e57",
    material: "fabric",
    kitModel: { file: "loungeChair.glb", minX: 0, minY: 0, minZ: -41, maxX: 49, maxY: 46, maxZ: 0 },
  },
  {
    // Reuses the existing sun-lounger silhouette (stepped seat+back
    // section on short legs, see loungerShape in procedural-models.ts) --
    // an indoor chaise reads the same, just upholstered rather than
    // weatherproof, which the material/color fields already cover.
    key: "chaise-lounge",
    category: "seating",
    nameEn: "Chaise lounge",
    nameDe: "Chaiselongue",
    w: 70,
    l: 170,
    h: 85,
    color: "#c9a876",
    material: "fabric",
    proceduralModel: { family: "loungerShape" },
  },
  {
    key: "bean-bag-chair",
    category: "seating",
    nameEn: "Bean bag chair",
    nameDe: "Sitzsack",
    w: 90,
    l: 90,
    h: 75,
    color: "#6b7280",
    shape: "circle",
    material: "fabric",
    proceduralModel: { family: "beanBagShape" },
  },
  {
    key: "futon",
    category: "seating",
    nameEn: "Futon",
    nameDe: "Futon",
    w: 90,
    l: 195,
    h: 40,
    color: "#94a3b8",
    material: "fabric",
    proceduralModel: { family: "paddedBaseShape" },
  },
  {
    // Real Kenney mesh (loungeSofaLong.glb, previously unused -- see
    // resources/kenney_furniture-kit/) rather than procedural, at a
    // noticeably larger footprint than the regular "sofa" above to read as
    // a genuine multi-module sectional.
    key: "sectional-sofa",
    category: "seating",
    nameEn: "Sectional sofa",
    nameDe: "Ecksofa",
    w: 280,
    l: 100,
    h: 85,
    color: "#8896a6",
    material: "fabric",
    kitModel: {
      file: "loungeSofaLong.glb",
      minX: 0,
      minY: 0,
      minZ: -41,
      maxX: 98,
      maxY: 46,
      maxZ: 41,
    },
  },
  // Sleeping / Bedroom
  {
    key: "bed-double",
    category: "sleeping",
    nameEn: "Double bed",
    nameDe: "Doppelbett",
    w: 160,
    l: 200,
    h: 45,
    color: "#f8ffff",
    iconUrl: bedUrl,
    material: "fabric",
    kitModel: {
      file: "bedDouble.glb",
      minX: 0,
      minY: 0,
      minZ: -112.5,
      maxX: 95.6,
      maxY: 37.5,
      maxZ: 0,
    },
  },
  {
    key: "bed-single",
    category: "sleeping",
    nameEn: "Single bed",
    nameDe: "Einzelbett",
    w: 90,
    l: 200,
    h: 45,
    color: "#f8ffff",
    iconUrl: bedUrl,
    material: "fabric",
    kitModel: {
      file: "bedSingle.glb",
      minX: 38.5,
      minY: 0,
      minZ: -112.5,
      maxX: 95.6,
      maxY: 37.5,
      maxZ: 0,
    },
  },
  {
    key: "nightstand",
    category: "sleeping",
    nameEn: "Nightstand",
    nameDe: "Nachttisch",
    w: 45,
    l: 40,
    h: 55,
    color: "#e59964",
    material: "wood",
    kitModel: {
      file: "cabinetBedDrawer.glb",
      minX: -1,
      minY: 0,
      minZ: -20.5,
      maxX: 25.6,
      maxY: 26.32,
      maxZ: 1.23,
    },
  },
  {
    key: "dresser",
    category: "sleeping",
    nameEn: "Dresser",
    nameDe: "Kommode",
    w: 100,
    l: 50,
    h: 85,
    color: "#a9744f",
    material: "wood",
    proceduralModel: { family: "cabinetBox", params: { doorLines: 3 } },
  },
  {
    key: "vanity-table",
    category: "sleeping",
    nameEn: "Vanity table",
    nameDe: "Schminktisch",
    w: 110,
    l: 45,
    h: 75,
    color: "#d9c2a6",
    material: "wood",
    proceduralModel: { family: "legFrame" },
  },
  {
    key: "vanity-stool",
    category: "sleeping",
    nameEn: "Vanity stool",
    nameDe: "Schminkhocker",
    w: 38,
    l: 38,
    h: 45,
    color: "#e2c9a0",
    shape: "circle",
    material: "fabric",
    proceduralModel: { family: "legFrame", params: { roundTop: true, legFrac: 0.1 } },
  },
  {
    // Was 160cm -- real floor mirrors run closer to 170-180cm; bumped so it
    // reads correctly against a person's height in the 3D view. Also now an
    // explicit "glass" material (a genuinely reflective-looking surface)
    // instead of the flat generic default it fell through to before.
    key: "mirror-full-length",
    category: "sleeping",
    nameEn: "Full-length mirror",
    nameDe: "Standspiegel",
    w: 45,
    l: 10,
    h: 175,
    color: "#cbd5e1",
    material: "glass",
  },
  {
    key: "bedside-bench",
    category: "sleeping",
    nameEn: "Bed bench",
    nameDe: "Bettbank",
    w: 100,
    l: 40,
    h: 45,
    color: "#e59964",
    material: "wood",
    kitModel: {
      file: "benchCushionLow.glb",
      minX: -1,
      minY: 0,
      minZ: -21,
      maxX: 41,
      maxY: 20,
      maxZ: 1,
    },
  },
  // Tables
  {
    key: "desk",
    category: "tables",
    nameEn: "Desk",
    nameDe: "Schreibtisch",
    w: 160,
    l: 75,
    h: 75,
    color: "#e59964",
    material: "wood",
    kitModel: {
      file: "desk.glb",
      minX: -1,
      minY: 0,
      minZ: -38,
      maxX: 72.45,
      maxY: 38.44,
      maxZ: 1.23,
    },
  },
  {
    key: "round-table",
    category: "tables",
    nameEn: "Round table",
    nameDe: "Runder Tisch",
    w: 110,
    l: 110,
    h: 75,
    color: "#e59964",
    iconUrl: roundTableUrl,
    shape: "circle",
    material: "wood",
    kitModel: {
      file: "tableRound.glb",
      minX: 0,
      minY: -27,
      minZ: -80,
      maxX: 69.28,
      maxY: 9.67,
      maxZ: 0,
    },
  },
  {
    key: "coffee-table",
    category: "tables",
    nameEn: "Coffee table",
    nameDe: "Couchtisch",
    w: 100,
    l: 55,
    h: 45,
    color: "#e59964",
    material: "wood",
    kitModel: {
      file: "tableCoffee.glb",
      minX: -46.1,
      minY: 0,
      minZ: -30,
      maxX: 20,
      maxY: 23,
      maxZ: 10,
    },
  },
  {
    key: "side-table",
    category: "tables",
    nameEn: "Side table",
    nameDe: "Beistelltisch",
    w: 45,
    l: 45,
    h: 55,
    color: "#e59964",
    material: "wood",
    kitModel: {
      file: "sideTable.glb",
      minX: -1,
      minY: 0,
      minZ: -21,
      maxX: 52.45,
      maxY: 38.44,
      maxZ: 1,
    },
  },
  // Storage
  {
    key: "bookshelf",
    category: "storage",
    nameEn: "Bookshelf",
    nameDe: "Bücherregal",
    w: 80,
    l: 30,
    h: 180,
    color: "#e59964",
    material: "wood",
    kitModel: {
      file: "bookcaseOpen.glb",
      minX: 0,
      minY: 0,
      minZ: -25,
      maxX: 40,
      maxY: 88,
      maxZ: 0,
    },
  },
  {
    key: "wardrobe",
    category: "storage",
    nameEn: "Wardrobe",
    nameDe: "Kleiderschrank",
    w: 150,
    l: 60,
    h: 200,
    color: "#e59964",
    material: "wood",
    kitModel: {
      file: "bookcaseClosedWide.glb",
      minX: 0,
      minY: 0,
      minZ: -25,
      maxX: 80,
      maxY: 79,
      maxZ: 0,
    },
  },
  {
    // Open cube-grid shelving (KALLAX/EKET/TROFAST-style) -- a proceduralModel
    // rather than a kitModel deliberately, since these product lines' real
    // dimensions span a much wider range (a 42cm-wide KALLAX 1x2 up to a
    // 147cm-wide 4x4) than any single Kenney kit-model envelope tolerates;
    // cubeGridShelf reads the item's own current w/h and always renders an
    // exactly-fitting grid, so it never falls back to a plain flat box the
    // way an out-of-envelope kitModel item would.
    key: "cube-shelf",
    category: "storage",
    nameEn: "Cube Storage Shelf",
    nameDe: "Würfelregal",
    w: 77,
    l: 39,
    h: 147,
    color: "#ffffff",
    material: "wood",
    proceduralModel: { family: "cubeGridShelf" },
  },
  {
    // Open bookcase (BILLY/IVAR/HEMNES-style) -- side panels + evenly spaced
    // shelf boards, open front. See "cube-shelf" above for why this is a
    // proceduralModel: BILLY alone ranges from a 106cm-tall low unit to a
    // 202cm tall one, well past one kitModel's usable stretch envelope.
    key: "ladder-bookcase",
    category: "storage",
    nameEn: "Ladder Bookcase",
    nameDe: "Standregal",
    w: 80,
    l: 28,
    h: 202,
    color: "#ffffff",
    material: "wood",
    proceduralModel: { family: "ladderShelf" },
  },
  {
    // Tall hinged-door wardrobe (PAX/BRIMNES-style) -- door-seam lines and
    // handle accents split the front into leaves whose count is derived
    // from width, so a 78cm 2-door BRIMNES and a 150cm 3-door PAX both read
    // correctly from the one generator. See "cube-shelf" above for why this
    // is a proceduralModel rather than a kitModel.
    key: "door-wardrobe",
    category: "storage",
    nameEn: "Door Wardrobe",
    nameDe: "Kleiderschrank mit Türen",
    w: 100,
    l: 60,
    h: 220, // generic default kept within this app's freestanding-furniture height ceiling; the IKEA PAX entry (up to 236cm) sets its own real h and isn't bound by this preset's default

    color: "#ffffff",
    material: "wood",
    proceduralModel: { family: "doorWardrobe" },
  },
  {
    // Low storage cabinet on short feet (BESTÅ/sideboard-style) -- reuses
    // cabinetBox's existing door-line accents with its `legs` option turned
    // on, rather than a bespoke family, since a legged low cabinet is
    // otherwise identical to the plain cabinetBox silhouette.
    key: "leg-cabinet",
    category: "storage",
    nameEn: "Low Cabinet",
    nameDe: "Sideboard",
    w: 140,
    l: 42,
    h: 74,
    color: "#2b2523",
    material: "wood",
    proceduralModel: { family: "cabinetBox", params: { doorLines: 2, legs: true } },
  },
  {
    // Was rendering in wood grain regardless of its gray color -- the old
    // keyword logic's metal-override check compared against a hardcoded
    // hex the preset's own default color never matched, so the "metal"
    // branch was dead code in practice. An explicit material fixes it.
    key: "filing-cabinet",
    category: "storage",
    nameEn: "Filing cabinet",
    nameDe: "Aktenschrank",
    w: 60,
    l: 45,
    h: 120,
    color: "#cfd8dc",
    material: "metal",
    proceduralModel: { family: "cabinetBox", params: { doorLines: 2 } },
  },
];
