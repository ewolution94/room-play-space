/** The grid of an editor: its left column, narrow when folded and gone in 3D, and the stage. */
export function editorColumns(collapsed: boolean, threeD: boolean): string {
  const grid = "grid w-full gap-4 px-4 py-4 tablet:flex-1 tablet:min-h-0";
  if (threeD) return `${grid} tablet:grid-cols-[minmax(0,1fr)]`;
  return collapsed
    ? `${grid} tablet:grid-cols-[64px_minmax(0,1fr)]`
    : `${grid} tablet:grid-cols-[minmax(240px,32%)_minmax(0,1fr)] lg:grid-cols-[320px_minmax(0,1fr)]`;
}
