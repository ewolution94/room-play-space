import { useEffect, useState } from "react";

/**
 * Fields as they're typed, before they're applied. They follow the thing itself: whenever it's another one
 * (`id`) or one of its values changes, what was typed gives way.
 */
export function useDraft<K extends string>(id: string, values: Record<K, string>) {
  const now = JSON.stringify([id, values]);
  const [draft, setDraft] = useState(values);
  useEffect(() => {
    const [, latest] = JSON.parse(now) as [string, Record<K, string>];
    setDraft(latest);
  }, [now]);
  return {
    draft,
    /** For a field's onChange. */
    type: (key: K) => (typed: string) => setDraft((d) => ({ ...d, [key]: typed })),
    dirty: JSON.stringify([id, draft]) !== now,
  };
}
