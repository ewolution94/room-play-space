import { useEffect, useState } from "react";
import { isPhoneViewport } from "@/lib/viewport";

/**
 * A phone gets the stripped-down "view only" canvas instead of the editor: tools hidden,
 * floating panels as bottom sheets. What counts as a phone is decided by the viewport's short
 * side (isPhoneViewport in lib/viewport.ts), so a phone stays in view-only mode in both
 * orientations -- rotating to landscape only ever gives it more canvas room, which is what the
 * "rotate hint" suggests -- while a tablet, portrait included, gets the full editor.
 *
 * Until 2026-10-03 this was a flat 1024px width, the `lg` breakpoint, which also caught every
 * portrait iPad. Between 600px and `lg` the editor now uses its narrow layout: the sidebar
 * stacked above a canvas of fixed height (RoomEditor.tsx, CanvasArea.tsx).
 */
export interface MobileViewOnlyState {
  /** True on a phone, in either orientation. */
  isMobileViewOnly: boolean;
  /** True when the viewport is taller than it is wide -- drives the
   * "rotate to landscape" hint, independent of isMobileViewOnly itself. */
  isPortrait: boolean;
}

function readState(): MobileViewOnlyState {
  return {
    isMobileViewOnly: isPhoneViewport(window.innerWidth, window.innerHeight),
    isPortrait: window.innerHeight > window.innerWidth,
  };
}

// Starts as a desktop and reads the real viewport right after mounting. That order dates from when
// the server rendered the first version; nothing depends on it any more.
export function useMobileViewOnly(): MobileViewOnlyState {
  const [state, setState] = useState<MobileViewOnlyState>({
    isMobileViewOnly: false,
    isPortrait: false,
  });

  useEffect(() => {
    const update = () => setState(readState());
    update();
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
    };
  }, []);

  return state;
}
