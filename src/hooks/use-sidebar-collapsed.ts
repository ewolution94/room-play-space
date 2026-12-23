import { useSyncExternalStore } from "react";
import { writeStorage } from "@/lib/storage";

const STORAGE_KEY = "planner-sidebar-collapsed";

/**
 * Whether the sidebar is folded away, for a narrow window on a desktop. Independent of the phone's
 * view-only layout (useMobileViewOnly). Shared, so the settings sheet and the button in the
 * sidebar agree.
 */
let collapsed: boolean | null = null;
const listeners = new Set<() => void>();

const current = () => (collapsed ??= window.localStorage.getItem(STORAGE_KEY) === "1");

function toggle() {
  collapsed = !current();
  writeStorage(STORAGE_KEY, collapsed ? "1" : "0");
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useSidebarCollapsed() {
  return { collapsed: useSyncExternalStore(subscribe, current), toggle };
}
