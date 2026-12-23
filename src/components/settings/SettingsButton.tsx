import { Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HoverTooltip } from "@/components/ui/hover-tooltip";
import type { Lang } from "@/types/planner";

/** The way into the settings, the same in every header: the family's sliders icon. */
export function SettingsButton({ lang, onClick }: { lang: Lang; onClick: () => void }) {
  const label = lang === "de" ? "Einstellungen" : "Settings";
  return (
    <HoverTooltip content={label}>
      <Button
        aria-label={label}
        variant="outline"
        size="sm"
        onClick={onClick}
        className="h-9 w-9 shrink-0 p-0"
      >
        <Settings2 className="h-4 w-4" />
      </Button>
    </HoverTooltip>
  );
}
