import { useEffect, useState } from "react";
import { CircleHelp } from "lucide-react";
import { ShortcutList } from "@/components/planner/ShortcutList";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { isElsewhere } from "@/lib/keys";
import { SHORTCUTS } from "@/lib/shortcuts";
import type { Lang } from "@/types/planner";

/** "?": what the keys and the mouse do here. The ? key opens it too. */
export function ShortcutsButton({ lang, view }: { lang: Lang; view: "room" | "home" | "three" }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "?" || isElsewhere(e)) return;
      e.preventDefault();
      setOpen((o) => !o);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={lang === "de" ? "Tastatur und Maus" : "Keyboard and mouse"}
          className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground aria-expanded:bg-accent aria-expanded:text-accent-foreground"
        >
          <CircleHelp className="h-4 w-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        sideOffset={8}
        className="w-80 max-w-[calc(100vw-2rem)]"
        // Keys pressed in it aren't for the plan behind it.
        onKeyDown={(e) => e.stopPropagation()}
      >
        <p className="mb-2 text-sm font-semibold">{SHORTCUTS[lang][view].title}</p>
        <ShortcutList
          lang={lang}
          view={view}
          className="space-y-1.5 text-xs [&_dd]:min-w-0 [&_dd]:flex-1 [&_dd]:text-muted-foreground [&_div]:flex [&_div]:gap-3 [&_dt]:w-32 [&_dt]:shrink-0 [&_dt]:font-medium"
        />
      </PopoverContent>
    </Popover>
  );
}
