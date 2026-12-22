import { useEffect } from "react";
import {
  Outlet,
  Link,
  createRootRoute,
  type ErrorComponentProps,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";

import { Toaster } from "@/components/ui/sonner";
import { SaveFailedNotice } from "@/components/SaveFailedNotice";
import { TooltipProvider } from "@/components/ui/tooltip";
import { isRedirectGate, loadCensus } from "@/lib/census";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRoute({
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootComponent() {
  // The offline shell -- see public/sw.js for what it does and doesn't cache.
  // Production only, and deliberately: a service worker in front of the dev
  // server caches the very modules Vite is trying to hot-replace. Registered
  // after `load` so it competes with nothing on the first paint, which is the
  // paint this exists to make faster on every visit after it.
  useEffect(() => {
    if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
    const register = () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // An unavailable worker costs the offline shell and nothing else.
      });
    };
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
  }, []);

  // Visit counting, once the first real page is showing -- see lib/census.ts.
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  // The splash screen lifts on the same page, a frame after it shows (src/boot.js).
  useEffect(() => {
    if (isRedirectGate(pathname)) return;
    loadCensus();
    requestAnimationFrame(() => window.dispatchEvent(new Event("splash:ready")));
  }, [pathname]);

  return (
    <>
      {/* Shared across every Tooltip in the app so hovering from one
          tooltipped element straight to another shows the next one
          almost instantly (Radix's skipDelayDuration) instead of
          re-waiting the full delayDuration each time -- only works when
          they all share one provider. delayDuration itself is deliberately
          much shorter than a native browser tooltip's (~1000ms+). */}
      <TooltipProvider delayDuration={150}>
        <Outlet />
        <Toaster />
        <SaveFailedNotice />
      </TooltipProvider>
    </>
  );
}
