import { useCallback, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { themeShift } from "../../vendor/ewo/elements/theme-shift.js";
import { DEFAULT_PALETTE, PALETTES, isPalette, type Palette } from "@/lib/palettes";
import { writeStorage } from "@/lib/storage";

export type Theme = "light" | "dark";
/** What was picked: "system" follows the device. */
export type ThemeChoice = Theme | "system";

const KEY = "planner-theme";
const PALETTE_KEY = "planner-palette";

const prefersDark = () => window.matchMedia("(prefers-color-scheme: dark)");

/** Nothing stored is "system". */
function readChoice(): ThemeChoice {
  const saved = window.localStorage.getItem(KEY);
  return saved === "light" || saved === "dark" ? saved : "system";
}

/** Nothing stored, or a theme there no longer is, is the default. */
function readPalette(): Palette {
  const saved = window.localStorage.getItem(PALETTE_KEY);
  return isPalette(saved) ? saved : DEFAULT_PALETTE;
}

const resolve = (choice: ThemeChoice): Theme =>
  choice === "system" ? (prefersDark().matches ? "dark" : "light") : choice;

// One store for every page and panel. `src/boot.js` has already put the theme on the page before
// the first paint, so the first read only has to agree with it.
type State = { choice: ThemeChoice; theme: Theme; palette: Palette };
let state: State | null = null;
const listeners = new Set<() => void>();

function current(): State {
  if (!state) {
    const choice = readChoice();
    state = { choice, theme: resolve(choice), palette: readPalette() };
    // The print dialog makes the page "light" for the paper, and the browser reports that like any
    // change of the system's theme. The screen behind the dialog stays as it is.
    let printing = false;
    const follow = () => {
      if (printing || window.matchMedia("print").matches || state?.choice !== "system") return;
      const theme = resolve("system");
      if (theme !== state.theme) put({ ...state, theme });
    };
    prefersDark().addEventListener("change", follow);
    window.addEventListener("beforeprint", () => (printing = true));
    window.addEventListener("afterprint", () => {
      // The page may be back on the screen a moment before the system's theme is.
      setTimeout(() => {
        printing = false;
        follow();
      }, 300);
    });
  }
  return state;
}

function put(next: State) {
  state = next;
  const root = document.documentElement;
  root.classList.toggle("dark", next.theme === "dark");
  root.dataset.palette = next.palette;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", PALETTES[next.palette].page[next.theme]);
  listeners.forEach((listener) => listener());
}

function choose(choice: ThemeChoice) {
  if (choice === "system") window.localStorage.removeItem(KEY);
  else writeStorage(KEY, choice);
  want({ choice, theme: resolve(choice) });
}

function choosePalette(palette: Palette) {
  if (palette === DEFAULT_PALETTE) window.localStorage.removeItem(PALETTE_KEY);
  else writeStorage(PALETTE_KEY, palette);
  want({ palette });
}

/** What was picked last: the page follows a moment later, and a second pick may come before it has. */
let wanted: State | null = null;

function want(change: Partial<State>) {
  const now = wanted ?? current();
  const next = { ...now, ...change };
  if (next.theme === now.theme && next.palette === now.palette) {
    if (wanted) wanted = next;
    else put(next);
    return;
  }
  wanted = next;
  // Under a short blur, with React's part of the change (the 3D view) in the same step.
  themeShift(() => {
    if (!wanted) return;
    const latest = wanted;
    wanted = null;
    flushSync(() => put(latest));
  });
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useTheme() {
  const { choice, theme, palette } = useSyncExternalStore(subscribe, current);
  const toggleTheme = useCallback(() => choose(current().theme === "dark" ? "light" : "dark"), []);
  return {
    choice,
    theme,
    palette,
    isDark: theme === "dark",
    setTheme: choose,
    setPalette: choosePalette,
    toggleTheme,
  };
}
