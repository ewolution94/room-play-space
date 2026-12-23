import { useEffect, useRef } from "react";
import type {} from "../../../vendor/ewo/elements/react";
import "../../../vendor/ewo/elements/tour.js";
import "../../../vendor/ewo/elements/tour-offer.js";
import type { TranslationStrings } from "@/lib/planner-translations";
import type { EditorTourState } from "@/hooks/use-editor-tour";

interface EditorTourProps extends EditorTourState {
  t: TranslationStrings;
  /** A phone only looks: the parts the tour shows aren't there. */
  viewOnly: boolean;
  threeDActive: boolean;
  setThreeDActive: (on: boolean) => void;
}

/** What each step points at; the texts are in lib/planner-translations.ts. */
const STEPS = [
  { key: "welcome" },
  { key: "catalog", target: "#tour-catalog" },
  { key: "canvas", target: "#tour-canvas" },
  { key: "inspector", target: "#tour-inspector" },
  { key: "ruler", target: "#tour-ruler" },
  { key: "threeD", target: "#tour-3d-toggle", in3d: true },
  { key: "threeDControls", target: "#tour-3d-controls", in3d: true },
] as const satisfies { key: keyof TranslationStrings["tour"]; target?: string; in3d?: boolean }[];

/** The tour of the room editor (Folio's <ewo-tour>), and the card that offers it on a first visit. */
export function EditorTour({
  t,
  open,
  offered,
  start,
  end,
  viewOnly,
  threeDActive,
  setThreeDActive,
}: EditorTourProps) {
  // The tour shows 3D itself for its last steps, and hands back the view it found.
  const before = useRef<boolean | null>(null);
  useEffect(() => {
    if (!open || before.current !== null) return;
    before.current = threeDActive;
  }, [open, threeDActive]);
  const close = () => {
    if (before.current !== null) setThreeDActive(before.current);
    before.current = null;
    end();
  };

  if (viewOnly) return null;
  return (
    <>
      {offered && !open && (
        <ewo-tour-offer heading={t.tourOfferTitle} onstart={start} onlater={end}>
          {t.tourOfferBody}
        </ewo-tour-offer>
      )}
      <ewo-tour
        open={open}
        label={t.takeTheTour}
        onstep={(e) => {
          if (e.target !== e.currentTarget) return;
          setThreeDActive("in3d" in STEPS[e.detail.index]);
        }}
        onclose={close}
      >
        {STEPS.map((step) => (
          <section
            key={step.key}
            data-key={step.key}
            data-target={"target" in step ? step.target : undefined}
          >
            <h2 className="text-base font-semibold">{t.tour[step.key].title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t.tour[step.key].body}</p>
          </section>
        ))}
      </ewo-tour>
    </>
  );
}
