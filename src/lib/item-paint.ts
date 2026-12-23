/**
 * How a plan draws an item's colour: thinned towards the paper, with a darker line of the same hue
 * around it. The item's own colour stays what was picked (swatches, 3D and files use it as it is).
 *
 * In CSS variables (src/styles.css), so light, dark, print and any theme set their own strength
 * without the plan being drawn again. tests/item-paint.test.ts keeps names readable on all of the
 * catalogue.
 */
export const itemFill = (color: string) =>
  `color-mix(in oklab, ${color} var(--item-tint), var(--item-paper))`;

export const itemLine = (color: string) =>
  `color-mix(in oklab, ${color} var(--item-edge), var(--item-pencil))`;
