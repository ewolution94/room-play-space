import type { DetailedHTMLProps, HTMLAttributes } from "react";

/** The feedback button, defined by Dashboard's script (index.html, server/feedback.mjs). */
declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "ewo-feedback": DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement>;
    }
  }
}
