import type { Lang } from "@/types/planner";

/**
 * The keys, in one place: behind the "?" on the canvas and in the settings' Help. "Ctrl" and "Alt" are
 * written for a PC and shown as ⌘ and ⌥ on a Mac; "Control" is that very key on both.
 */
type Keys = [keys: string, what: string][];
type Shortcuts = Record<"room" | "home" | "three", { title: string; keys: Keys }>;

const en: Shortcuts = {
  room: {
    title: "In a room",
    keys: [
      ["Shift + click", "Select several"],
      ["Control + drag", "Select with a box"],
      ["Arrows", "Move by 1 cm, with Shift by 10 cm"],
      ["R", "Turn by 15°"],
      ["Shift while dragging", "5 cm grid, 15° steps"],
      ["Alt while dragging", "No snapping"],
      ["Ctrl + D", "Duplicate"],
      ["Del", "Remove"],
      ["Ctrl + Z", "Undo, with Shift redo"],
      ["Mouse wheel", "Zoom"],
    ],
  },
  home: {
    title: "In a home",
    keys: [
      ["Drag", "Move a room; it stops at its neighbors"],
      ["Double-click", "Open a room to furnish it"],
      ["Control + drag", "Select several rooms with a box"],
      ["Arrows", "Move by 1 cm, with Shift by 10 cm"],
      ["Ctrl + Z", "Undo, with Shift redo"],
      ["Mouse wheel", "Zoom"],
    ],
  },
  three: {
    title: "In 3D",
    keys: [
      ["Drag", "Look around"],
      ["Right-drag", "Move sideways"],
      ["Mouse wheel", "Closer or farther"],
      ["Arrows", "Walk, with Shift faster"],
      ["0 or Esc", "Back to the start view"],
    ],
  },
};

const de: Shortcuts = {
  room: {
    title: "In einem Raum",
    keys: [
      ["Shift + Klick", "Mehrere auswählen"],
      ["Control + Ziehen", "Mit einem Rahmen auswählen"],
      ["Pfeiltasten", "1 cm verschieben, mit Shift 10 cm"],
      ["R", "Um 15° drehen"],
      ["Shift beim Ziehen", "5-cm-Raster, 15°-Schritte"],
      ["Alt beim Ziehen", "Ohne Einrasten"],
      ["Ctrl + D", "Duplizieren"],
      ["Del", "Löschen"],
      ["Ctrl + Z", "Rückgängig, mit Shift wiederholen"],
      ["Mausrad", "Zoomen"],
    ],
  },
  home: {
    title: "In einem Zuhause",
    keys: [
      ["Ziehen", "Raum verschieben; an Nachbarn hält er an"],
      ["Doppelklick", "Raum öffnen und einrichten"],
      ["Control + Ziehen", "Mehrere Räume mit einem Rahmen auswählen"],
      ["Pfeiltasten", "1 cm verschieben, mit Shift 10 cm"],
      ["Ctrl + Z", "Rückgängig, mit Shift wiederholen"],
      ["Mausrad", "Zoomen"],
    ],
  },
  three: {
    title: "In 3D",
    keys: [
      ["Ziehen", "Umsehen"],
      ["Rechts ziehen", "Seitlich bewegen"],
      ["Mausrad", "Näher oder weiter weg"],
      ["Pfeiltasten", "Gehen, mit Shift schneller"],
      ["0 oder Esc", "Zurück zur Startansicht"],
    ],
  },
};

export const SHORTCUTS: Record<Lang, Shortcuts> = { en, de };

const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent);

/** A key as this computer's keyboard has it. */
export function keyLabel(keys: string, lang: Lang, mac = IS_MAC): string {
  if (mac) {
    return keys
      .replace(/\bCtrl\b/, "⌘")
      .replace(/\bAlt\b/, "⌥")
      .replace(/\bDel\b/, "⌫");
  }
  const named = keys.replace(/\bControl\b/, "Ctrl");
  return lang === "de" ? named.replace(/\bCtrl\b/, "Strg").replace(/\bDel\b/, "Entf") : named;
}
