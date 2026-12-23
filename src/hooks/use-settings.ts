import { useSyncExternalStore } from "react";
import type {
  LangChoice,
  LastActiveTarget,
  PlannerSettings,
  UseSettingsReturn,
  ViewOptions,
} from "@/types/planner";
import { loadSettings, resolveLang, saveSettings } from "@/lib/settings";

/**
 * The settings, as one store every page and panel shares: the settings sheet and the quick
 * options on the canvas change the same values, and each sees the other's change at once.
 */
let state: PlannerSettings | null = null;
const listeners = new Set<() => void>();

function current(): PlannerSettings {
  if (!state) {
    state = loadSettings();
    document.documentElement.lang = state.lang;
  }
  return state;
}

export function updateSettings(patch: Partial<PlannerSettings>): void {
  const next = { ...current(), ...patch };
  // A language picked anywhere is a choice; "system" follows the browser.
  if (patch.langChoice) next.lang = resolveLang(patch.langChoice);
  else if (patch.lang) next.langChoice = patch.lang as LangChoice;
  state = next;
  document.documentElement.lang = next.lang;
  saveSettings(next);
  listeners.forEach((listener) => listener());
}

export function updateView(patch: Partial<ViewOptions>): void {
  updateSettings({ view: { ...current().view, ...patch } });
}

const recordLastActive = (target: LastActiveTarget) => updateSettings({ lastActive: target });

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useSettings(): UseSettingsReturn {
  const settings = useSyncExternalStore(subscribe, current);
  return { settings, update: updateSettings, updateView, recordLastActive };
}
