import { ViewOption, ViewOptionsPanel } from "@/components/planner/stage/ViewOptionsPanel";
import { LEAST_ZOOM, type RoomPlanner } from "@/hooks/use-room-planner";
import { useSettings } from "@/hooks/use-settings";

/** What the room's plan shows, how it's edited, and its zoom. */
export function RoomViewOptions({
  planner,
  makeRoom,
}: {
  planner: RoomPlanner;
  makeRoom?: () => void;
}) {
  const { settings, updateView } = useSettings();
  const { view } = settings;
  const de = planner.lang === "de";
  return (
    <ViewOptionsPanel
      makeRoom={makeRoom}
      lang={planner.lang}
      title={de ? "Ansichtsoptionen" : "View Options"}
      zoom={planner.zoomFactor}
      setZoom={planner.setZoomFactor}
      leastZoom={LEAST_ZOOM}
    >
      <ViewOption
        label={de ? "Raster anzeigen" : "Show Grid Lines"}
        checked={view.grid}
        onChange={(grid) => updateView({ grid })}
      />
      <ViewOption
        label={de ? "Wandnummern anzeigen" : "Show Wall Numbers"}
        help={
          de
            ? "Zeigt die Wand-ID neben jeder Wand an. Praktisch, um die richtige Wand im Tür-/Fenster-Dialog auszuwählen."
            : "Shows each wall's id next to it on the canvas. Handy for picking the right wall in the Add Door/Window dialog."
        }
        checked={view.wallNumbers}
        onChange={(wallNumbers) => updateView({ wallNumbers })}
      />
      <ViewOption
        label={de ? "Bodenbelag anzeigen" : "Show Flooring"}
        checked={view.flooring}
        onChange={(flooring) => updateView({ flooring })}
      />
      <ViewOption
        label={de ? "Kollision aktivieren" : "Enable Collision"}
        checked={planner.collisionEnabled}
        onChange={planner.setCollisionEnabled}
      />
      <ViewOption
        label={de ? "Magnetisch ausrichten" : "Snap to Walls & Items"}
        help={
          de
            ? "Beim Ziehen rasten Kanten an Wänden und anderen Möbeln ein, Drehungen bei rechten Winkeln. Shift beim Ziehen: 5-cm-Raster bzw. 15°-Schritte. Alt (⌥): frei, ohne Einrasten."
            : "While dragging, edges snap to walls and other items, and rotation to right angles. Shift while dragging: 5 cm grid or 15° steps. Alt (⌥): free, no snapping."
        }
        checked={planner.snapEnabled}
        onChange={planner.setSnapEnabled}
      />
      <ViewOption
        label={de ? "Hilfslinien beim Ziehen" : "Show Guide Lines"}
        checked={view.guides}
        disabled={!planner.snapEnabled}
        className={planner.snapEnabled ? "" : "opacity-50"}
        onChange={(guides) => updateView({ guides })}
      />
      <ViewOption
        label={de ? "Mehrfachauswahl" : "Enable Multi-Select"}
        help={
          de
            ? "Wenn deaktiviert, verschiebt das Ziehen auf leerer Fläche die Ansicht. Wenn aktiviert, zieht es ein Auswahlrechteck auf. Tipp: Strg gedrückt halten aktiviert die Mehrfachauswahl vorübergehend."
            : "When off, dragging on empty canvas pans the view. When on, it draws a marquee multi-select box instead. Tip: hold Ctrl to activate multi-select temporarily."
        }
        checked={planner.multiSelectMode}
        onChange={planner.setMultiSelectMode}
      />
    </ViewOptionsPanel>
  );
}
