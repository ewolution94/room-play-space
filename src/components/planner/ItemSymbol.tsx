import type { ReactNode } from "react";
import type { Item } from "@/types/planner";
import { itemLine } from "@/lib/item-paint";

type Draw = (w: number, l: number) => ReactNode;

const rect = (x: number, y: number, w: number, h: number, r = 3) =>
  w > 0 && h > 0 ? <rect key={`${x}-${y}`} x={x} y={y} width={w} height={h} rx={r} /> : null;

// The few lines an architect draws inside a footprint, in the item's own centimetres. An item's
// back is at y = 0, as in 3D.
const bed: Draw = (w, l) => {
  const pillows = w >= 130 ? 2 : 1;
  const each = (w * 0.86) / pillows;
  return (
    <>
      {Array.from({ length: pillows }, (_, i) =>
        rect(w * 0.07 + i * each + 3, 8, each - 6, Math.min(36, l * 0.18), 6),
      )}
      <path d={`M0 ${l * 0.32}H${w}`} />
    </>
  );
};
const sofa: Draw = (w, l) => {
  const arm = Math.min(18, w * 0.15, l * 0.2);
  const seats = Math.max(1, Math.round((w - 2 * arm) / 75));
  return (
    <>
      {rect(arm, arm, w - 2 * arm, l - arm - 3, 5)}
      {Array.from({ length: seats - 1 }, (_, i) => {
        const x = arm + ((w - 2 * arm) * (i + 1)) / seats;
        return <path key={i} d={`M${x} ${arm}V${l - 3}`} />;
      })}
    </>
  );
};
const chair: Draw = (w, l) => (
  <>
    {rect(w * 0.12, l * 0.2, w * 0.76, l * 0.7, Math.min(w, l) * 0.14)}
    <path d={`M${w * 0.12} ${l * 0.1}Q${w / 2} ${-l * 0.01} ${w * 0.88} ${l * 0.1}`} />
  </>
);
const plant: Draw = (w, l) => {
  const r = Math.min(w, l) * 0.42;
  const leaf = `M0 0Q${r * 0.42} ${-r * 0.42} ${r * 0.06} ${-r}Q${-r * 0.36} ${-r * 0.46} 0 0`;
  return (
    <g transform={`translate(${w / 2} ${l / 2})`}>
      {[0, 60, 120, 180, 240, 300].map((deg) => (
        <path key={deg} d={leaf} transform={`rotate(${deg})`} />
      ))}
    </g>
  );
};
const lamp: Draw = (w, l) => {
  const r = Math.min(w, l) * 0.25;
  const [x, y] = [w / 2, l / 2];
  return (
    <>
      <circle cx={x} cy={y} r={r} />
      <path d={`M${x} ${y - r * 1.5}V${y + r * 1.5}M${x - r * 1.5} ${y}H${x + r * 1.5}`} />
    </>
  );
};
/** Full height: the crossed box of a cupboard on a plan. */
const cupboard: Draw = (w, l) => <path d={`M0 0L${w} ${l}M${w} 0L0 ${l}`} opacity={0.5} />;
const shelf: Draw = (w, l) => <path d={`M0 ${l * 0.82}H${w}`} />;
const rug: Draw = (w, l) => rect(6, 6, w - 12, l - 12, 1);
const roundRug: Draw = (w, l) => <ellipse cx={w / 2} cy={l / 2} rx={w / 2 - 6} ry={l / 2 - 6} />;
const basin: Draw = (w, l) => (
  <>
    {rect(w * 0.14, l * 0.24, w * 0.72, l * 0.62, Math.min(w, l) * 0.16)}
    <circle cx={w / 2} cy={l * 0.14} r={Math.min(w, l) * 0.04} />
  </>
);
const tub: Draw = (w, l) => rect(w * 0.08, l * 0.08, w * 0.84, l * 0.84, Math.min(w, l) * 0.3);
const toilet: Draw = (w, l) => (
  <>
    {rect(w * 0.08, 2, w * 0.84, l * 0.24, 3)}
    <ellipse cx={w / 2} cy={l * 0.62} rx={w * 0.38} ry={l * 0.32} />
  </>
);
const shower: Draw = (w, l) => (
  <>
    <path d={`M0 0L${w} ${l}M${w} 0L0 ${l}`} opacity={0.5} />
    <circle cx={w / 2} cy={l / 2} r={Math.min(w, l) * 0.06} />
  </>
);
const hob: Draw = (w, l) => {
  const r = Math.min(w, l) * 0.14;
  return (
    <>
      {[0.28, 0.72].flatMap((x) =>
        [0.3, 0.72].map((y) => <circle key={`${x}-${y}`} cx={w * x} cy={l * y} r={r} />),
      )}
    </>
  );
};
const drum: Draw = (w, l) => <circle cx={w / 2} cy={l * 0.55} r={Math.min(w, l) * 0.32} />;
const steps: Draw = (w, l) => {
  const along = l >= w;
  const n = Math.max(3, Math.round((along ? l : w) / 28));
  const lines = Array.from({ length: n - 1 }, (_, i) => {
    const at = ((along ? l : w) * (i + 1)) / n;
    return along ? `M0 ${at}H${w}` : `M${at} 0V${l}`;
  });
  return <path d={lines.join("")} />;
};

const FAMILIES: [Draw, string][] = [
  [bed, "bed-double bed-single bunk-bed crib"],
  [sofa, "sofa loveseat armchair accent-chair futon recliner outdoor-sofa chaise-lounge"],
  [
    chair,
    "chair-office guest-chair dining-chair kids-chair gaming-chair outdoor-chair rocking-chair glider-chair high-chair",
  ],
  [plant, "plant planter-tall plant-small plant-small-2 plant-small-3"],
  [
    lamp,
    "floor-lamp desk-lamp table-lamp pendant-light pendant-hallway ceiling-flush-mount chandelier-dining",
  ],
  [
    cupboard,
    "wardrobe door-wardrobe dresser filing-cabinet office-credenza sideboard buffet-hutch linen-closet pantry-cabinet leg-cabinet bathroom-cabinet tool-chest console-table",
  ],
  [shelf, "bookshelf ladder-bookcase cube-shelf kids-bookshelf wire-shelving-unit shoe-rack"],
  [rug, "rug rug-small runner-rug bath-mat doormat floor-mat-kitchen play-mat yoga-mat"],
  [roundRug, "rug-round"],
  [basin, "sink bathroom-sink-vanity utility-sink"],
  [tub, "bathtub soaking-tub"],
  [toilet, "toilet bidet"],
  [shower, "shower-stall shower-round"],
  [hob, "stove"],
  [drum, "washing-machine dryer washer-dryer-stacked"],
  [steps, "stairs-straight stairs-open stairs-open-single"],
];
const SYMBOLS = new Map(FAMILIES.flatMap(([draw, keys]) => keys.split(" ").map((k) => [k, draw])));

/**
 * What an item is, drawn on its footprint: a chair's seat and back, a plant's leaves. SVG lines in
 * the item's own centimetres, from its top left corner, for the plan, the overview and the print
 * alike. Nothing for an item that has no symbol, or your own boxes.
 */
export function ItemSymbol({ item }: { item: Item }) {
  const draw = item.icon ? SYMBOLS.get(item.icon) : undefined;
  if (!draw) return null;
  return (
    <g
      className="item-symbol"
      fill="none"
      strokeWidth={1.1}
      strokeLinejoin="round"
      style={{ stroke: itemLine(item.color) }}
    >
      {draw(item.width, item.length)}
    </g>
  );
}
