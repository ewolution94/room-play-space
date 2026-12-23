import { useRef, useState } from "react";

/**
 * A name being changed where it stands: Enter or leaving it keeps the new one, Escape the old one.
 * The caller shows it in place of the name.
 */
export function RenameField({
  label,
  value,
  onDone,
  className = "",
}: {
  label: string;
  value: string;
  /** The new name, trimmed (it may be empty), or null when it was cancelled. */
  onDone: (name: string | null) => void;
  className?: string;
}) {
  const [draft, setDraft] = useState(value);
  // Leaving an input that is being taken away blurs it too; only the first way out counts.
  const done = useRef(false);
  const finish = (name: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(name);
  };
  return (
    <input
      autoFocus
      aria-label={label}
      value={draft}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => finish(draft.trim())}
      onKeyDown={(e) => {
        if (e.key === "Enter") finish(draft.trim());
        if (e.key === "Escape") finish(null);
      }}
      className={`min-w-0 rounded-sm border border-input bg-background px-1.5 outline-none focus:border-primary ${className}`}
    />
  );
}
