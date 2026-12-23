/** The longest of these that's about 80 px or shorter, as on a map. */
const lengthFor = (scale: number): number => {
  const target = 80 / scale;
  if (target < 25) return 10;
  if (target < 75) return 50;
  if (target < 150) return 100;
  return target < 350 ? 200 : 500;
};

/** How long a metre is on the screen right now. */
export function ScaleBar({ scale }: { scale: number }) {
  const cm = lengthFor(scale);
  return (
    <div className="absolute bottom-3 right-3 z-20 pointer-events-none flex flex-col items-center select-none tabular-nums text-[11px] font-semibold text-muted-foreground bg-background/60 backdrop-blur-sm px-2 py-1 rounded border border-border/20 shadow-sm animate-in fade-in duration-200">
      <span className="mb-0.5">{cm >= 100 ? `${cm / 100} m` : `${cm} cm`}</span>
      <div className="relative flex items-center justify-between" style={{ width: cm * scale }}>
        <div className="w-[1.5px] h-2 bg-muted-foreground" />
        <div className="flex-1 h-[1.5px] bg-muted-foreground" />
        <div className="w-[1.5px] h-2 bg-muted-foreground" />
      </div>
    </div>
  );
}
