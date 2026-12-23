import { useCallback, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { findHomeIdForRoom, loadHomes } from "@/lib/homes";
import { loadSingleRooms } from "@/lib/single-rooms";
import { useMobileViewOnly } from "@/hooks/use-mobile-view-only";
import { tour } from "@/hooks/use-editor-tour";
import type { Home, Lang, PlannerSettings } from "@/types/planner";
import { NewPlanCards, NewPlanMenu } from "@/components/dashboard/NewPlan";
import { PlansGrid } from "@/components/dashboard/PlansGrid";
import { useNewPlan } from "@/components/dashboard/use-new-plan";
import { UnreadableNotice } from "@/components/dashboard/UnreadableNotice";
import { RestoreDialog } from "@/components/settings/RestoreDialog";
import { SettingsButton } from "@/components/settings/SettingsButton";
import { SettingsSheet } from "@/components/settings/SettingsSheet";

export function Dashboard({ settings }: { settings: PlannerSettings }) {
  const lang: Lang = settings.lang;
  const newPlan = useNewPlan(lang);
  // Read once; what's renamed or deleted here is saved and changed here alike.
  const [homes, setHomes] = useState<Home[]>(() => loadHomes() ?? []);
  const [rooms, setRooms] = useState(loadSingleRooms);
  const navigate = useNavigate();
  const { isMobileViewOnly } = useMobileViewOnly();
  const [restoring, setRestoring] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const closeSettings = useCallback(() => setSettingsOpen(false), []);

  /**
   * The tour explains the room editor, so it can only run inside a room --
   * which is why the dashboard's settings showed no "take the tour"
   * option at all, even though the identical dialog inside a room does.
   * Rather than duplicate the tour here, this asks the next room to open it
   * (tour.handOver) and opens a room. Returns null when there's no room to tour yet, which
   * leaves the button hidden (see SettingsSheet's `onTakeTour`).
   */
  const startTour = () => {
    const single = loadSingleRooms()[0];
    if (single) {
      tour.handOver();
      navigate({ to: "/room/$roomId", params: { roomId: single.id } });
      return;
    }
    const homes = loadHomes() ?? [];
    const homeRoom = homes.flatMap((h) => h.floors).flatMap((f) => f.rooms)[0];
    if (!homeRoom) return;
    const homeId = findHomeIdForRoom(homes, homeRoom.id);
    if (!homeId) return;
    tour.handOver();
    navigate({ to: "/home/$homeId/room/$roomId", params: { homeId, roomId: homeRoom.id } });
  };

  const hasAnyRoom =
    rooms.length > 0 || homes.some((home) => home.floors.some((floor) => floor.rooms.length > 0));

  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/70">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-4 py-3">
          {/* A link to the page you're already on, deliberately: a logo
              that stops being clickable on one page is the kind of small
              inconsistency people notice without being able to say why. */}
          <Link
            to="/dashboard"
            aria-label="PLANUM — Dashboard"
            className="flex min-w-0 items-center gap-3 rounded-md transition-opacity hover:opacity-80"
          >
            <img
              src="/logo.svg"
              alt="PLANUM"
              className="h-10 w-10 shrink-0 object-contain rounded-md shadow-sm border border-border/20 bg-background/50 p-1"
            />
            <div className="min-w-0">
              <h1 className="text-xl font-bold tracking-tight text-foreground">PLANUM</h1>
              <p className="hidden sm:block truncate text-xs text-muted-foreground">
                {lang === "de"
                  ? "Plane den Raum, den du wirklich hast."
                  : "Plan the space you actually have."}
              </p>
            </div>
          </Link>
          <div className="flex items-center gap-2">
            <SettingsButton lang={lang} onClick={() => setSettingsOpen(true)} />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl space-y-6 px-4 py-8">
        <UnreadableNotice lang={lang} />

        {homes.length + rooms.length > 0 ? (
          <>
            <div className="flex items-center justify-between gap-4">
              <h2 className="text-lg font-semibold">
                {lang === "de" ? "Deine Pläne" : "Your plans"}
              </h2>
              <NewPlanMenu lang={lang} room={newPlan.room} home={newPlan.home} />
            </div>
            <PlansGrid
              lang={lang}
              homes={homes}
              rooms={rooms}
              setHomes={setHomes}
              setRooms={setRooms}
              lastActive={settings.lastActive}
            />
          </>
        ) : (
          <>
            <NewPlanCards lang={lang} room={newPlan.room} home={newPlan.home} />
            <p className="text-center text-sm text-muted-foreground">
              {lang === "de" ? "Schon Pläne auf einem anderen Gerät?" : "Plans on another device?"}{" "}
              <button
                type="button"
                onClick={() => setRestoring(true)}
                className="font-medium text-primary underline underline-offset-4"
              >
                {lang === "de" ? "Sicherung wiederherstellen" : "Restore a backup"}
              </button>
            </p>
          </>
        )}
      </main>

      {newPlan.dialogs}
      <RestoreDialog lang={lang} open={restoring} onOpenChange={setRestoring} />
      <SettingsSheet
        open={settingsOpen}
        onClose={closeSettings}
        viewOnly={isMobileViewOnly}
        onTakeTour={hasAnyRoom && !isMobileViewOnly ? startTour : undefined}
      />
    </div>
  );
}
