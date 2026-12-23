import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FloorSelect } from "@/components/viewer/FloorSelect";
import { VIEWER_PILL } from "@/components/viewer/pill";
import { PlanViewer } from "@/components/viewer/PlanViewer";
import { useCreateSingleRoom } from "@/hooks/use-create-single-room";
import { useSettings } from "@/hooks/use-settings";
import { roomInstances } from "@/lib/home-3d";
import { addHome, createHome, saveActiveHomeId, withFreshIds } from "@/lib/homes";
import { createRoomLayout } from "@/lib/multi-room-actions";
import { STRINGS, type TranslationStrings } from "@/lib/planner-translations";
import { readSharedPlan, type SharedPlan } from "@/lib/shared-plan";
import type { Lang } from "@/types/planner";

export const Route = createFileRoute("/share")({
  component: ShareRoute,
});

/**
 * Where a share link lands (lib/share.ts). The plan is read from the URL's fragment, which the browser
 * never sends to a server, so it only exists here, in this tab, until "Open as a new …" saves a copy.
 * Visiting the page writes nothing on its own.
 */
function ShareRoute() {
  const { lang } = useSettings().settings;
  const t = STRINGS[lang];
  const [state, setState] = useState<Awaited<ReturnType<typeof readSharedPlan>> | null>(null);
  useEffect(() => {
    let current = true;
    const read = () =>
      void readSharedPlan(window.location.hash).then((next) => current && setState(next));
    read();
    // Another link opened in the same tab only changes the fragment.
    window.addEventListener("hashchange", read);
    return () => {
      current = false;
      window.removeEventListener("hashchange", read);
    };
  }, []);

  if (state && "plan" in state) {
    const { plan } = state;
    return plan.kind === "home" ? (
      <SharedHome t={t} lang={lang} plan={plan} />
    ) : (
      <SharedRoom t={t} lang={lang} plan={plan} />
    );
  }
  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/70">
        <div className="mx-auto flex w-full max-w-4xl items-center gap-3 px-4 py-3">
          <Link
            to="/dashboard"
            aria-label="PLANUM, Dashboard"
            className="flex min-w-0 items-center gap-3 rounded-md transition-opacity hover:opacity-80"
          >
            <img
              src="/logo.svg"
              alt="PLANUM"
              className="h-10 w-10 shrink-0 object-contain rounded-md shadow-sm border border-border/20 bg-background/50 p-1"
            />
            <span className="text-xl font-bold tracking-tight text-foreground">PLANUM</span>
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-4xl px-4 py-6">
        {state ? (
          <div className="space-y-4">
            <p className="text-base font-medium">{t.sharedRoomBroken}</p>
            {state.reason && <p className="text-xs text-muted-foreground">{state.reason}</p>}
            <Button asChild variant="outline">
              <Link to="/dashboard">
                <ArrowLeft className="mr-1.5 h-4 w-4" />
                {t.backToDashboard}
              </Link>
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">…</p>
        )}
      </main>
    </div>
  );
}

interface SharedProps<K extends SharedPlan["kind"]> {
  t: TranslationStrings;
  lang: Lang;
  plan: Extract<SharedPlan, { kind: K }>;
}

function SharedRoom({ t, lang, plan }: SharedProps<"room">) {
  const createSingleRoom = useCreateSingleRoom();
  const [threeD, setThreeD] = useState(false);
  const name = plan.name ?? t.sharedRoom;
  const rooms = useMemo(
    () => [{ id: "shared", name, color: plan.color, x: 0, y: 0, rotation: 0, ...plan.room }],
    [plan, name],
  );
  return (
    <SharedFrame
      title={name}
      details={[
        ...(plan.name ? [t.sharedRoom] : []),
        `${Math.round(plan.room.width)} × ${Math.round(plan.room.length)} cm`,
      ]}
      open={t.sharedRoomOpen}
      note={t.sharedRoomNote}
      onOpen={() => {
        const { width, length } = plan.room;
        createSingleRoom({
          ...createRoomLayout([], { name, width, length, color: plan.color }),
          ...plan.room,
        });
      }}
    >
      <PlanViewer t={t} lang={lang} rooms={rooms} threeD={threeD} setThreeD={setThreeD} />
    </SharedFrame>
  );
}

function SharedHome({ t, lang, plan }: SharedProps<"home">) {
  const de = lang === "de";
  const navigate = useNavigate();
  const [threeD, setThreeD] = useState(false);
  const [floorId, setFloorId] = useState(plan.floors[0].id);
  /** A room of this floor, looked at on its own. */
  const [roomId, setRoomId] = useState<string | null>(null);
  const floor = plan.floors.find((f) => f.id === floorId) ?? plan.floors[0];
  const inside = useMemo(() => {
    const room = floor.rooms.find((r) => r.id === roomId);
    if (!room) return null;
    const openWalls = roomInstances(floor.rooms).find((r) => r.id === room.id)?.openWalls;
    return { rooms: [{ ...room, x: 0, y: 0 }], openWalls };
  }, [floor, roomId]);

  const count = plan.floors.reduce((n, f) => n + f.rooms.length, 0);
  const name = plan.name ?? t.sharedHome;
  const open = () => {
    const home = createHome(withFreshIds(plan.floors), plan.name);
    // Not saved (storage full): SaveFailedNotice says so, and there's no home to open.
    if (!addHome(home)) return;
    saveActiveHomeId(home.id);
    navigate({ to: "/home/$homeId", params: { homeId: home.id } });
  };
  return (
    <SharedFrame
      title={inside ? `${name} › ${inside.rooms[0].name}` : name}
      details={[
        ...(plan.name ? [t.sharedHome] : []),
        ...(plan.floors.length > 1 ? [`${plan.floors.length} ${de ? "Etagen" : "floors"}`] : []),
        `${count} ${de ? (count === 1 ? "Raum" : "Räume") : count === 1 ? "room" : "rooms"}`,
      ]}
      open={t.sharedHomeOpen}
      note={t.sharedHomeNote}
      onOpen={open}
    >
      {inside ? (
        <PlanViewer
          key={roomId}
          t={t}
          lang={lang}
          {...inside}
          threeD={threeD}
          setThreeD={setThreeD}
        >
          <button type="button" onClick={() => setRoomId(null)} className={VIEWER_PILL}>
            <ArrowLeft className="h-4 w-4 text-primary" />
            {t.sharedAllRooms}
          </button>
        </PlanViewer>
      ) : (
        <PlanViewer
          key={floor.id}
          t={t}
          lang={lang}
          rooms={floor.rooms}
          onOpenRoom={setRoomId}
          threeD={threeD}
          setThreeD={setThreeD}
        >
          <FloorSelect lang={lang} floors={plan.floors} value={floor.id} onChange={setFloorId} />
        </PlanViewer>
      )}
    </SharedFrame>
  );
}

/** A shared plan to look at, and the way to make it one's own. */
function SharedFrame({
  title,
  details,
  open,
  note,
  onOpen,
  children,
}: {
  title: string;
  details: string[];
  open: string;
  note: string;
  onOpen: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="flex h-dvh flex-col bg-background">
      <header className="flex items-center gap-3 border-b px-4 py-3">
        <Link to="/dashboard" aria-label="PLANUM, Dashboard" className="shrink-0 rounded-md">
          <img src="/logo.svg" alt="PLANUM" className="h-9 w-9 object-contain" />
        </Link>
        <div className="min-w-0">
          <h1 className="truncate text-lg font-semibold">{title}</h1>
          <p className="truncate text-xs text-muted-foreground">{details.join(" · ")}</p>
        </div>
      </header>
      <main className="flex min-h-0 flex-1 flex-col gap-3 p-2 sm:p-4">
        {children}
        <div className="flex flex-col gap-2 px-2 pb-[env(safe-area-inset-bottom)] sm:flex-row-reverse sm:items-center sm:justify-between">
          <Button onClick={onOpen} className="h-11 shrink-0 sm:h-9">
            <Plus className="mr-1.5 h-4 w-4" />
            {open}
          </Button>
          <p className="text-xs text-muted-foreground">{note}</p>
        </div>
      </main>
    </div>
  );
}
