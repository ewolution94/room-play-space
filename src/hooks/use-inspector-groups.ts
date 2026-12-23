import { useCallback, useEffect, useState } from "react";

const STORAGE_KEY = "planner-inspector-groups-v1";

/** Every collapsible block in the Inspector, and whether it starts open. */
export const INSPECTOR_GROUP_DEFAULTS = {
  /* Room settings, shown when nothing is selected. */
  size: true,
  height: false,
  walls: false,
  floor: false,
  /* Selected-item settings. */
  itemColor: false,
  itemSize: true,
  itemRotation: false,
} satisfies Record<string, boolean>;

export type InspectorGroupId = keyof typeof INSPECTOR_GROUP_DEFAULTS;

function savedGroups(): Record<string, boolean> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    // Merged, so a group added later gets its default.
    if (saved && typeof saved === "object" && !Array.isArray(saved)) {
      return { ...INSPECTOR_GROUP_DEFAULTS, ...saved };
    }
  } catch {
    // Unreadable: the defaults.
  }
  return INSPECTOR_GROUP_DEFAULTS;
}

/**
 * Which groups of the inspector are open, remembered. Only the sizes start open: with everything open the
 * panel grew as tall as the stage.
 */
export function useInspectorGroups() {
  const [open, setOpen] = useState(savedGroups);
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(open));
    } catch {
      // Private mode or full: not worth a message.
    }
  }, [open]);

  const toggle = useCallback((id: InspectorGroupId) => {
    setOpen((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  const isOpen = useCallback(
    (id: InspectorGroupId) => open[id] ?? INSPECTOR_GROUP_DEFAULTS[id],
    [open],
  );

  return { isOpen, toggle };
}
