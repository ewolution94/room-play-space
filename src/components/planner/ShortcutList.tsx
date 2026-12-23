import { SHORTCUTS, keyLabel } from "@/lib/shortcuts";
import type { Lang } from "@/types/planner";

/** The keys for one view, as rows. */
export function ShortcutList({
  lang,
  view,
  className,
}: {
  lang: Lang;
  view: keyof (typeof SHORTCUTS)["en"];
  className?: string;
}) {
  return (
    <dl className={className}>
      {SHORTCUTS[lang][view].keys.map(([keys, what]) => (
        <div key={keys}>
          <dt>{keyLabel(keys, lang)}</dt>
          <dd>{what}</dd>
        </div>
      ))}
    </dl>
  );
}
