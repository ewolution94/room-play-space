// First of all, and here rather than with the settings: Dashboard's feedback script (index.html) brings a
// sheet of its own, and whichever is defined first is the page's.
import "../vendor/ewo/elements/sheet.js";
import "./lib/storage-fallback";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider, createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import "./styles.css";

const router = createRouter({
  routeTree,
  scrollRestoration: true,
  defaultPreloadStaleTime: 0,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

function mount() {
  createRoot(document.getElementById("app")!).render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
}

// While the splash is up (src/boot.js), it gets its first frame before React takes the thread.
if (document.documentElement.classList.contains("splash")) {
  requestAnimationFrame(() => requestAnimationFrame(mount));
} else {
  mount();
}
