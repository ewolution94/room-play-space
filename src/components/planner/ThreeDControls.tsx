import { useState } from "react";
import { Eye } from "lucide-react";
import { OptionCheckbox } from "@/components/planner/OptionCheckbox";
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import { HoverTooltip } from "@/components/ui/hover-tooltip";
import { useMobileViewOnly } from "@/hooks/use-mobile-view-only";
import { useSettings } from "@/hooks/use-settings";

interface ThreeDControlsProps {
  lang: string;
  /** Every lamp in view, to switch one by one. */
  lamps: { id: string; name: string }[];
  lightsOff: ReadonlySet<string>;
  toggleLamp: (id: string) => void;
  onReset: () => void;
}

/** The 3D view's options: a panel in the corner, on a phone a sheet behind a button. */
export function ThreeDControls(props: ThreeDControlsProps) {
  const isDe = props.lang === "de";
  const { isMobileViewOnly: isPhone } = useMobileViewOnly();
  const [open, setOpen] = useState(false);
  const title = isDe ? "3D-Steuerung" : "3D View Controls";

  if (!isPhone) {
    return (
      <div
        id="tour-3d-controls"
        className="absolute top-3 right-3 z-10 w-64 max-h-[85vh] overflow-y-auto flex flex-col gap-3 rounded-xl border border-border/40 bg-background/85 backdrop-blur-md p-3.5 shadow-lg select-none text-[11px] text-foreground"
      >
        <div className="flex items-center justify-between font-semibold border-b border-border/20 pb-2 text-xs">
          <span>{title}</span>
        </div>
        <Options {...props} />
      </div>
    );
  }
  return (
    <Drawer open={open} onOpenChange={setOpen}>
      <HoverTooltip content={title}>
        <DrawerTrigger asChild>
          <button
            aria-label={title}
            className="absolute top-3 right-3 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-border/40 bg-background/85 backdrop-blur-md shadow-md text-foreground hover:bg-accent transition-colors"
          >
            <Eye className="h-4 w-4" />
          </button>
        </DrawerTrigger>
      </HoverTooltip>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>{title}</DrawerTitle>
        </DrawerHeader>
        <div className="flex flex-col gap-3 px-4 pb-6 text-sm">
          <Options {...props} />
        </div>
      </DrawerContent>
    </Drawer>
  );
}

function Options({ lang, lamps, lightsOff, toggleLamp, onReset }: ThreeDControlsProps) {
  const isDe = lang === "de";
  // Remembered, and shared with the settings sheet.
  const { settings, updateView } = useSettings();
  const { labels3d, flooring3d, ceiling3d, sunlight, sunAngle, lighting, wallFade } = settings.view;

  return (
    <>
      <div className="flex flex-col gap-2">
        <OptionCheckbox checked={labels3d} onChange={(labels3d) => updateView({ labels3d })}>
          <span>{isDe ? "Beschriftungen anzeigen" : "Show Item Labels"}</span>
        </OptionCheckbox>

        <OptionCheckbox checked={flooring3d} onChange={(flooring3d) => updateView({ flooring3d })}>
          <span>{isDe ? "Bodenbelag anzeigen" : "Show Flooring"}</span>
        </OptionCheckbox>

        <OptionCheckbox checked={ceiling3d} onChange={(ceiling3d) => updateView({ ceiling3d })}>
          <span>{isDe ? "Decke anzeigen" : "Show Ceiling"}</span>
        </OptionCheckbox>

        <OptionCheckbox checked={sunlight} onChange={(sunlight) => updateView({ sunlight })}>
          <span>{isDe ? "Sonnenlicht aktivieren" : "Enable Sunlight"}</span>
        </OptionCheckbox>

        <OptionCheckbox checked={lighting} onChange={(lighting) => updateView({ lighting })}>
          <span>{isDe ? "Beleuchtung aktivieren" : "Enable Lighting"}</span>
        </OptionCheckbox>
      </div>
      {/* Every lamp in view, one by one, once the lamps are on. */}
      {lighting && lamps.length > 0 && (
        <div className="flex flex-col gap-1 border-t border-border/20 pt-2">
          <span className="text-xs font-semibold text-muted-foreground">
            {isDe ? "Einzelne Lichtquellen" : "Individual Lights"}
          </span>
          <div className="flex flex-col gap-1 max-h-28 overflow-y-auto pr-1">
            {lamps.map((lamp) => (
              <label
                key={lamp.id}
                className="flex items-center gap-2 cursor-pointer text-[11px] font-medium"
              >
                <input
                  type="checkbox"
                  checked={!lightsOff.has(lamp.id)}
                  onChange={() => toggleLamp(lamp.id)}
                  className="h-4 w-4 cursor-pointer rounded accent-primary text-primary focus:ring-primary"
                />
                <span className="truncate">{lamp.name}</span>
              </label>
            ))}
          </div>
        </div>
      )}
      {sunlight && (
        <div className="flex flex-col gap-1">
          <div className="flex justify-between text-xs text-muted-foreground font-semibold">
            <span>{isDe ? "Sonnenlicht-Winkel" : "Sunlight Angle"}</span>
            <span>{sunAngle}°</span>
          </div>
          <input
            type="range"
            min="0"
            max="360"
            step="5"
            value={sunAngle}
            onChange={(e) => updateView({ sunAngle: Number(e.target.value) })}
            className="h-1 w-full cursor-pointer bg-secondary accent-primary rounded-lg appearance-none"
          />
        </div>
      )}
      <div className="flex flex-col gap-1">
        <div className="flex justify-between text-xs text-muted-foreground font-semibold">
          <span>{isDe ? "Wand-Transparenz" : "Faded Wall Opacity"}</span>
          <span>{Math.round(wallFade * 100)}%</span>
        </div>
        <input
          type="range"
          min="0"
          max="1"
          step="0.05"
          value={wallFade}
          onChange={(e) => updateView({ wallFade: Number(e.target.value) })}
          className="h-1 w-full cursor-pointer bg-secondary accent-primary rounded-lg appearance-none"
        />
      </div>
      <HoverTooltip
        content={isDe ? "Kamera zurücksetzen (Taste 0 / Esc)" : "Reset camera target (Key 0 / Esc)"}
      >
        <button
          onClick={onReset}
          className="mt-1.5 w-full h-8 text-[11px] bg-primary text-primary-foreground font-semibold rounded-lg shadow hover:bg-primary/95 flex items-center justify-center gap-1.5 transition-all active:scale-[0.97]"
        >
          {isDe ? "Ansicht zurücksetzen" : "Reset Camera View"}
          <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[11px] text-primary-foreground rounded border border-primary-foreground/40">
            Esc / 0
          </kbd>
        </button>
      </HoverTooltip>
    </>
  );
}
