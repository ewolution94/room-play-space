import { useEffect, useMemo, useRef, useState } from "react";
import { ThreeDControls } from "@/components/planner/ThreeDControls";
import { useSettings } from "@/hooks/use-settings";
import { useTheme } from "@/hooks/use-theme";
import { sceneColors } from "@/scene/colors";
import { isElsewhere } from "@/lib/keys";
import { isLamp } from "@/scene/lamps";
import { PlanView } from "@/scene/plan-view";
import type { RoomInstance3D } from "@/scene/types";

interface ThreeDViewProps {
  lang: string;
  rooms: RoomInstance3D[];
  selectedIds?: ReadonlySet<string>;
  isDark?: boolean;
}

const NOTHING: ReadonlySet<string> = new Set();

/** Rooms in 3D: the canvas and its controls. What's drawn, and when, is src/scene's business. */
export function ThreeDView({
  lang,
  rooms,
  selectedIds = NOTHING,
  isDark = false,
}: ThreeDViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewRef = useRef<PlanView | null>(null);
  const { labels3d, flooring3d, ceiling3d, sunlight, sunAngle, lighting, wallFade } =
    useSettings().settings.view;
  const { palette } = useTheme();
  const colors = sceneColors(palette, isDark);

  // Which lamps are switched off is a mood while looking, not part of the plan: it isn't kept.
  const [lightsOff, setLightsOff] = useState<ReadonlySet<string>>(NOTHING);
  const toggleLamp = (id: string) =>
    setLightsOff((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const lamps = useMemo(() => rooms.flatMap((room) => room.items.filter(isLamp)), [rooms]);

  useEffect(() => {
    if (!containerRef.current || !canvasRef.current) return;
    const view = new PlanView(containerRef.current, canvasRef.current);
    viewRef.current = view;
    const onKeyDown = (e: KeyboardEvent) => {
      // The sliders use the arrow keys themselves, and Escape closes what's open.
      if (isElsewhere(e)) return;
      if (view.key(e.key, e.shiftKey)) e.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      view.dispose();
      viewRef.current = null;
    };
  }, []);

  useEffect(() => {
    viewRef.current?.update({
      rooms,
      selectedIds,
      isDark,
      colors,
      labels: labels3d,
      flooring: flooring3d,
      ceiling: ceiling3d,
      sunlight,
      sunAngle,
      lighting,
      lightsOff,
      wallFade,
    });
  }, [
    rooms,
    selectedIds,
    isDark,
    colors,
    labels3d,
    flooring3d,
    ceiling3d,
    sunlight,
    sunAngle,
    lighting,
    lightsOff,
    wallFade,
  ]);

  return (
    <div
      ref={containerRef}
      // Pinned to the stage rather than h-full: upright on a phone the stage's height comes from
      // flex, which a percentage can't be measured against.
      className="absolute inset-0 overflow-hidden bg-stage rounded-lg"
    >
      {/* Out of the flow, so its fixed pixel size never holds the container open. */}
      <canvas ref={canvasRef} className="absolute inset-0 block" />
      <ThreeDControls
        lang={lang}
        lamps={lamps}
        lightsOff={lightsOff}
        toggleLamp={toggleLamp}
        onReset={() => viewRef.current?.reset()}
      />
    </div>
  );
}
