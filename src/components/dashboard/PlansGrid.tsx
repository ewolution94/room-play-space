import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Copy, MoreHorizontal, Pencil, Share2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { RenameField } from "@/components/ui/rename-field";
import { ShareLinkDialog } from "@/components/planner/ShareLinkDialog";
import { PlanDrawing } from "@/components/planner/PlanDrawing";
import {
  countItems,
  countRooms,
  homeDisplayName,
  loadActiveFloorId,
  removeHome,
  updateHome,
} from "@/lib/homes";
import { roomBackup } from "@/lib/backup";
import { duplicateHome, duplicateSingleRoom } from "@/lib/duplicate";
import { homeToShare } from "@/lib/home-share";
import { STRINGS } from "@/lib/planner-translations";
import { removeSingleRoom, updateSingleRoom } from "@/lib/single-rooms";
import type { Home, Lang, LastActiveTarget, RoomLayout } from "@/types/planner";

interface PlansGridProps {
  lang: Lang;
  homes: Home[];
  rooms: RoomLayout[];
  setHomes: (homes: Home[]) => void;
  setRooms: (rooms: RoomLayout[]) => void;
  lastActive: LastActiveTarget | null;
}

type Plan =
  | { kind: "home"; id: string; name: string; home: Home }
  | { kind: "room"; id: string; name: string; room: RoomLayout };

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Everything you've planned, homes and single rooms, each as a small drawing of itself. What you had
 * open last comes first, then the newest. Here a whole home or a single room is
 * renamed, copied, shared and deleted, on a phone too.
 */
export function PlansGrid({ lang, homes, rooms, setHomes, setRooms, lastActive }: PlansGridProps) {
  const de = lang === "de";
  const [renaming, setRenaming] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Plan | null>(null);
  const [sharing, setSharing] = useState<Plan | null>(null);

  const lastId =
    lastActive && (lastActive.type === "single-room" ? lastActive.roomId : lastActive.homeId);
  const plans: Plan[] = [
    ...homes.map((home, i): Plan => ({
      kind: "home",
      id: home.id,
      name: homeDisplayName(home, i, lang),
      home,
    })),
    ...rooms.map((room): Plan => ({ kind: "room", id: room.id, name: room.name, room })),
  ].reverse();
  plans.sort((a, b) => Number(b.id === lastId) - Number(a.id === lastId));

  const rename = (plan: Plan, name: string | null) => {
    setRenaming(null);
    if (name === null || name === plan.name) return;
    if (plan.kind === "home") {
      // Emptied: back to the default name, which is translated and counted ("My Home", "Home 2").
      const next = name || null;
      updateHome(plan.id, { name: next });
      setHomes(homes.map((h) => (h.id === plan.id ? { ...h, name: next } : h)));
    } else if (name) {
      updateSingleRoom(plan.id, { name });
      setRooms(rooms.map((r) => (r.id === plan.id ? { ...r, name } : r)));
    }
  };

  const duplicate = (plan: Plan) => {
    // null: not saved, which SaveFailedNotice says.
    const copy =
      plan.kind === "home" ? duplicateHome(plan.id, lang) : duplicateSingleRoom(plan.id, lang);
    if (!copy) return;
    if ("floors" in copy) setHomes([...homes, copy]);
    else setRooms([...rooms, copy]);
    toast.success(de ? `„${copy.name}“ ist fertig` : `“${copy.name}” is ready`);
  };

  const confirmDelete = () => {
    if (deleting?.kind === "home") {
      removeHome(deleting.id);
      setHomes(homes.filter((h) => h.id !== deleting.id));
    } else if (deleting) {
      removeSingleRoom(deleting.id);
      setRooms(rooms.filter((r) => r.id !== deleting.id));
    }
    setDeleting(null);
  };

  const details = (plan: Plan) => {
    if (plan.kind === "room") {
      const { width, length, items } = plan.room;
      return `${Math.round(width)} × ${Math.round(length)} cm · ${count(items.length, de ? "Objekt" : "item", de ? "Objekte" : "items")}`;
    }
    const floors = plan.home.floors.length;
    return [
      ...(floors > 1 ? [count(floors, "", de ? "Etagen" : "floors")] : []),
      count(countRooms(plan.home), de ? "Raum" : "room", de ? "Räume" : "rooms"),
      count(countItems(plan.home), de ? "Objekt" : "item", de ? "Objekte" : "items"),
    ].join(" · ");
  };

  return (
    <>
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {plans.map((plan) => {
          const drawn =
            plan.kind === "room"
              ? [{ ...plan.room, x: 0, y: 0 }]
              : (
                  plan.home.floors.find((f) => f.id === loadActiveFloorId(plan.home)) ??
                  plan.home.floors[0]
                )?.rooms;
          // The room you were in, when that's inside this home.
          const inside =
            plan.kind === "home" && lastActive?.type === "room" && lastActive.homeId === plan.id
              ? plan.home.floors.flatMap((f) => f.rooms).find((r) => r.id === lastActive.roomId)
              : undefined;
          const picture = (
            <span className="flex aspect-[4/3] items-center justify-center rounded-t-[inherit] bg-stage p-4 text-[var(--wall)]">
              {drawn && drawn.length > 0 ? (
                <PlanDrawing rooms={drawn} className="h-full w-full" />
              ) : (
                <span className="text-xs text-muted-foreground">
                  {de ? "Noch keine Räume" : "No rooms yet"}
                </span>
              )}
            </span>
          );
          return (
            <li
              key={plan.id}
              className="relative flex flex-col rounded-xl border bg-card transition-colors focus-within:border-primary/60 hover:border-primary/60"
            >
              <div className="relative rounded-t-[inherit]">
                {renaming === plan.id ? (
                  <>
                    {picture}
                    <span className="block border-t px-3 pb-3 pt-2.5">
                      <RenameField
                        label={de ? "Neuer Name" : "New name"}
                        value={plan.name}
                        onDone={(name) => rename(plan, name)}
                        className="-ml-1.5 h-5 w-[calc(100%-2rem)] text-sm font-semibold"
                      />
                      <span className="block text-xs text-muted-foreground">{details(plan)}</span>
                    </span>
                  </>
                ) : (
                  <PlanLink plan={plan}>
                    {picture}
                    <span className="block border-t px-3 pb-3 pt-2.5">
                      <span className="flex items-center gap-2 pr-9 text-sm font-semibold">
                        <span className="truncate">{plan.name}</span>
                        {plan.id === lastId && (
                          <span className="shrink-0 rounded-full bg-accent px-2 text-[11px] font-medium leading-5 text-accent-foreground">
                            {de ? "Zuletzt geöffnet" : "Last opened"}
                          </span>
                        )}
                      </span>
                      <span className="block truncate pr-9 text-xs text-muted-foreground">
                        {details(plan)}
                      </span>
                    </span>
                  </PlanLink>
                )}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={de ? `Mehr zu ${plan.name}` : `More for ${plan.name}`}
                      className="absolute bottom-3 right-1.5 h-9 w-9 p-0 text-muted-foreground"
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="end"
                    // The field takes the focus; the menu mustn't hand it back to its button.
                    onCloseAutoFocus={(e) => renaming && e.preventDefault()}
                  >
                    <DropdownMenuItem onClick={() => setRenaming(plan.id)}>
                      <Pencil className="mr-2 h-4 w-4" /> {de ? "Umbenennen" : "Rename"}
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => duplicate(plan)}>
                      <Copy className="mr-2 h-4 w-4" /> {de ? "Duplizieren" : "Duplicate"}
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setSharing(plan)}>
                      <Share2 className="mr-2 h-4 w-4" /> {STRINGS[lang].shareLink}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => setDeleting(plan)}
                      className="text-destructive focus:text-destructive"
                    >
                      <Trash2 className="mr-2 h-4 w-4" /> {de ? "Löschen" : "Delete"}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              {inside && (
                <Link
                  to="/home/$homeId/room/$roomId"
                  params={{ homeId: plan.id, roomId: inside.id }}
                  className="flex items-center justify-between gap-2 rounded-b-[inherit] border-t px-3 py-2 text-xs font-medium text-primary hover:bg-accent"
                >
                  <span className="truncate">
                    {de ? `Weiter in ${inside.name}` : `Continue in ${inside.name}`}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                </Link>
              )}
            </li>
          );
        })}
      </ul>

      <ShareLinkDialog
        t={STRINGS[lang]}
        kind={sharing?.kind}
        open={sharing !== null}
        onOpenChange={(open) => !open && setSharing(null)}
        buildPayload={() =>
          sharing?.kind === "home"
            ? homeToShare(sharing.name, sharing.home)
            : sharing && {
                ...(roomBackup(sharing.room).json as object),
                name: sharing.room.name,
                color: sharing.room.color,
              }
        }
      />

      <AlertDialog open={deleting !== null} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {de ? `„${deleting?.name}“ löschen?` : `Delete “${deleting?.name}”?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {deleting?.kind === "home"
                ? de
                  ? `Mit allen Etagen und Räumen darin (${details(deleting)}). Das lässt sich nicht rückgängig machen.`
                  : `With every floor and room in it (${details(deleting)}). This can't be undone.`
                : de
                  ? "Das lässt sich nicht rückgängig machen."
                  : "This can't be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{de ? "Abbrechen" : "Cancel"}</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete}>
              {de ? "Löschen" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function PlanLink({ plan, children }: { plan: Plan; children: React.ReactNode }) {
  const className = "block rounded-t-[inherit]";
  return plan.kind === "home" ? (
    <Link to="/home/$homeId" params={{ homeId: plan.id }} className={className}>
      {children}
    </Link>
  ) : (
    <Link to="/room/$roomId" params={{ roomId: plan.id }} className={className}>
      {children}
    </Link>
  );
}
