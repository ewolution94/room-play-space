import { useState, type ReactNode } from "react";
import { ChevronRight, Pencil } from "lucide-react";
import { RenameField } from "@/components/ui/rename-field";
import type { Lang } from "@/types/planner";

interface PlanTitleProps {
  lang: Lang;
  /** The way back: a link to what this is part of. */
  parent: ReactNode;
  name: string;
  /** Left out where names can't be changed (a phone). */
  onRename?: (name: string) => void;
}

/** Where you are, in a header: "My Home › Kitchen". The name is changed by clicking it. */
export function PlanTitle({ lang, parent, name, onRename }: PlanTitleProps) {
  const [renaming, setRenaming] = useState(false);
  const label = lang === "de" ? "Umbenennen" : "Rename";
  return (
    <div className="flex min-w-0 items-center gap-1 text-lg">
      <span className="min-w-0 shrink truncate text-muted-foreground [&_a:hover]:text-foreground [&_a:hover]:underline [&_a]:underline-offset-4">
        {parent}
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      {renaming ? (
        <RenameField
          label={lang === "de" ? "Neuer Name" : "New name"}
          value={name}
          onDone={(next) => {
            setRenaming(false);
            if (next !== null && next !== name) onRename?.(next);
          }}
          className="h-8 w-56 font-semibold"
        />
      ) : (
        <h1 className="min-w-0 shrink-[0.5] truncate font-semibold">
          {onRename ? (
            <button
              type="button"
              title={label}
              onClick={() => setRenaming(true)}
              className="group flex max-w-full items-center gap-1.5 rounded-sm px-1.5 py-0.5 hover:bg-accent"
            >
              <span className="truncate">{name}</span>
              <Pencil
                className="h-3.5 w-3.5 shrink-0 text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
                aria-hidden="true"
              />
            </button>
          ) : (
            <span className="px-1.5">{name}</span>
          )}
        </h1>
      )}
    </div>
  );
}
