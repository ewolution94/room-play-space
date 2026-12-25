import React, { useState } from "react";
import type { RoomLayout } from "@/types/planner";
import type { TranslationStrings } from "@/lib/planner-translations";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumberField } from "@/components/ui/number-field";
import { Label } from "@/components/ui/label";
import { HoverTooltip } from "@/components/ui/hover-tooltip";
import {
  Plus,
  FolderOpen,
  LayoutGrid,
  DoorOpen,
  Route,
  PanelLeftClose,
  PanelLeftOpen,
  Sparkles,
  Wand2,
} from "lucide-react";
import { createRoomLayout, createHallwayLayout } from "@/lib/multi-room-actions";
import {
  buildStraightHallwayCorners,
  buildLHallwayCorners,
  buildTHallwayCorners,
  polygonBoundingBox,
  type HallwayShape,
} from "@/lib/hallway-shapes";
import { ColorSwatchPicker } from "@/components/room-creation/ColorSwatchPicker";
import { IkeaRoomWizard } from "@/components/room-creation/IkeaRoomWizard";
import { buildHomeOfficeRoom } from "@/lib/room-templates";
import { ROOM_SWATCHES } from "@/lib/swatches";

interface MultiRoomSidebarProps {
  t: TranslationStrings;
  rooms: RoomLayout[];
  setRooms: React.Dispatch<React.SetStateAction<RoomLayout[]>>;
  // Records an undo snapshot of `rooms` -- see the matching doc comment on
  // rooms.index.tsx's pushRoomsHistory. Called once before every discrete
  // room-adding action below (never inside a setRooms updater itself, same
  // convention as the single-room planner's pushHistory calls).
  pushRoomsHistory: () => void;
  selectedRoomId: string | null;
  setSelectedRoomId: (id: string | null) => void;
  selectedRoomIds: Set<string>;
  setSelectedRoomIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  lang: "en" | "de";
  // Manual collapse toggle -- see useSidebarCollapsed and the matching
  // Sidebar.tsx treatment for the single-room planner.
  collapsed: boolean;
  onToggleCollapsed: () => void;
}

// The room-identity palette, shared with every other room-creation surface
// (see ROOM_SWATCHES) -- it lived here first, as a local COLOR_PRESETS
// array, back when this sidebar was the only place a floor's rooms could be
// made. Values only; the picker itself renders the named entries.
const COLOR_PRESETS = ROOM_SWATCHES.map((sw) => sw.value);

/**
 * Which of the three ways to make a room the sidebar is currently showing.
 * These are the same three the dashboard offers for a standalone room --
 * deliberately, since "the dashboard has three ways and the floor sidebar
 * has a bare name+size form" was the app's most visible inconsistency.
 * Rendered as a picker with a body rather than three fire-on-click buttons:
 * a sidebar has room to say what each one does before it happens, and
 * "from scratch" needs a form under it regardless.
 */
type RoomFlow = "scratch" | "example" | "guided";

// Small normalized (0-100 viewBox) outline preview for each hallway shape
// option, built from the exact same corner templates used to actually
// create the room -- so what you see in the picker is the true shape, not
// a hand-drawn stand-in.
const HALLWAY_SHAPES: { value: HallwayShape; labelEn: string; labelDe: string }[] = [
  { value: "straight", labelEn: "Straight", labelDe: "Gerade" },
  { value: "l", labelEn: "L-Shape", labelDe: "L-Form" },
  { value: "l-mirrored", labelEn: "L-Shape (mirrored)", labelDe: "L-Form (gespiegelt)" },
  { value: "t", labelEn: "T-Shape", labelDe: "T-Form" },
];

function shapePreviewPoints(shape: HallwayShape): string {
  const armWidth = 30;
  const corners =
    shape === "straight"
      ? buildStraightHallwayCorners(armWidth, 100)
      : shape === "t"
        ? buildTHallwayCorners(armWidth, 100, 70).corners
        : buildLHallwayCorners(armWidth, 100, 100, shape === "l-mirrored").corners;
  const bb = polygonBoundingBox(corners);
  return corners.map((c) => `${c.x - bb.minX},${c.y - bb.minY}`).join(" ");
}

export function MultiRoomSidebar({
  t,
  rooms,
  setRooms,
  pushRoomsHistory,
  selectedRoomId,
  setSelectedRoomId,
  selectedRoomIds,
  setSelectedRoomIds,
  lang,
  collapsed,
  onToggleCollapsed,
}: MultiRoomSidebarProps) {
  const [createMode, setCreateMode] = useState<"room" | "hallway">("room");
  const [roomFlow, setRoomFlow] = useState<RoomFlow>("scratch");
  const [wizardOpen, setWizardOpen] = useState(false);
  const [newRoomName, setNewRoomName] = useState("");
  const [newRoomW, setNewRoomW] = useState(400);
  const [newRoomL, setNewRoomL] = useState(300);
  const [newRoomColor, setNewRoomColor] = useState(COLOR_PRESETS[0]);

  const [hallwayShape, setHallwayShape] = useState<HallwayShape>("straight");
  const [hallwayArmWidth, setHallwayArmWidth] = useState(120);
  // "straight": hallwayLegX = total length (hallwayLegY unused).
  // "l"/"l-mirrored": hallwayLegX/hallwayLegY = each arm's full extent.
  // "t": hallwayLegX = bar length, hallwayLegY = stem length.
  const [hallwayLegX, setHallwayLegX] = useState(400);
  const [hallwayLegY, setHallwayLegY] = useState(300);

  /**
   * The one way a room reaches the active floor, whichever flow built it --
   * every path has to record undo history before mutating and leave the new
   * room selected, and the three of them drifting apart on that is exactly
   * what a shared helper prevents (the dashboard's own three flows learned
   * this the hard way; see useCreateSingleRoom).
   *
   * Note what it deliberately doesn't do: no navigation, and nothing written
   * to the single-room store. A room made here belongs to a floor.
   */
  const addToFloor = (room: RoomLayout) => {
    pushRoomsHistory();
    setRooms((prev) => [...prev, room]);
    setSelectedRoomIds(new Set());
    setSelectedRoomId(room.id);
  };

  // Hand the next room a different color, so a floor plan doesn't come out
  // all one shade.
  const advanceColor = (used: string) =>
    setNewRoomColor(COLOR_PRESETS[(COLOR_PRESETS.indexOf(used) + 1) % COLOR_PRESETS.length]);

  const addRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newRoomName.trim() || `${lang === "de" ? "Raum" : "Room"} ${rooms.length + 1}`;

    // Choose a random color from presets if newRoomColor is somehow empty
    const color = newRoomColor || COLOR_PRESETS[Math.floor(Math.random() * COLOR_PRESETS.length)];

    addToFloor(createRoomLayout(rooms, { name, width: newRoomW, length: newRoomL, color }));
    setNewRoomName("");
    advanceColor(color);
  };

  /** The app's one example room (the hand-tuned home office), added beside
   * whatever is already on this floor rather than opened on its own. */
  const addExampleRoom = () => {
    addToFloor(buildHomeOfficeRoom(lang, rooms));
  };

  const addHallway = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newRoomName.trim() || (lang === "de" ? "Flur" : "Hallway");
    const color = newRoomColor || COLOR_PRESETS[Math.floor(Math.random() * COLOR_PRESETS.length)];

    addToFloor(
      createHallwayLayout(rooms, {
        name,
        shape: hallwayShape,
        armWidth: hallwayArmWidth,
        legX: hallwayLegX,
        legY: hallwayLegY,
        color,
      }),
    );
    setNewRoomName("");
    advanceColor(color);
  };

  const ROOM_FLOWS: { key: RoomFlow; icon: typeof DoorOpen; labelEn: string; labelDe: string }[] = [
    { key: "scratch", icon: DoorOpen, labelEn: "From scratch", labelDe: "Von Grund auf" },
    { key: "example", icon: Sparkles, labelEn: "From example", labelDe: "Aus Beispiel" },
    { key: "guided", icon: Wand2, labelEn: "Guided", labelDe: "Geführt" },
  ];

  if (collapsed) {
    return (
      <aside className="flex flex-col items-center gap-2 py-1 tablet:h-full tablet:shrink-0">
        <HoverTooltip content={lang === "de" ? "Seitenleiste einblenden" : "Expand sidebar"}>
          <Button
            aria-label={lang === "de" ? "Seitenleiste einblenden" : "Expand sidebar"}
            variant="outline"
            size="sm"
            onClick={onToggleCollapsed}
            className="h-9 w-9 p-0"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </Button>
        </HoverTooltip>
        <HoverTooltip content={lang === "de" ? "Raum hinzufügen" : "Create New Room"}>
          <Button
            aria-label={lang === "de" ? "Raum hinzufügen" : "Create New Room"}
            variant="outline"
            size="sm"
            className="h-9 w-9 p-0"
            onClick={onToggleCollapsed}
          >
            <Plus className="h-4 w-4 text-primary" />
          </Button>
        </HoverTooltip>
      </aside>
    );
  }

  return (
    <aside className="w-full flex flex-col gap-4 select-none tablet:h-full tablet:overflow-y-auto pr-1">
      <div className="flex justify-end">
        <HoverTooltip content={lang === "de" ? "Seitenleiste einklappen" : "Collapse sidebar"}>
          <Button
            aria-label={lang === "de" ? "Seitenleiste einklappen" : "Collapse sidebar"}
            variant="outline"
            size="sm"
            onClick={onToggleCollapsed}
            className="h-8 w-8 p-0"
          >
            <PanelLeftClose className="h-4 w-4" />
          </Button>
        </HoverTooltip>
      </div>

      {/* SECTION: Add New Room / Hallway */}
      <div className="rounded-xl border bg-card p-4 shadow-sm flex flex-col gap-3">
        <div className="flex items-center gap-1.5 font-semibold border-b pb-2">
          <Plus className="h-4 w-4 text-primary" />
          <span>
            {createMode === "hallway"
              ? lang === "de"
                ? "Flur hinzufügen"
                : "Create New Hallway"
              : lang === "de"
                ? "Raum hinzufügen"
                : "Create New Room"}
          </span>
        </div>

        {/* Room / Hallway mode toggle */}
        <div className="grid grid-cols-2 gap-1.5 rounded-lg border bg-muted/30 p-1">
          <button
            aria-pressed={createMode === "room"}
            type="button"
            onClick={() => setCreateMode("room")}
            className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold transition-colors ${
              createMode === "room"
                ? "bg-card shadow-sm text-primary"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <DoorOpen className="h-3.5 w-3.5" />
            {lang === "de" ? "Raum" : "Room"}
          </button>
          <button
            aria-pressed={createMode === "hallway"}
            type="button"
            onClick={() => setCreateMode("hallway")}
            className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold transition-colors ${
              createMode === "hallway"
                ? "bg-card shadow-sm text-primary"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Route className="h-3.5 w-3.5" />
            {lang === "de" ? "Flur" : "Hallway"}
          </button>
        </div>

        {createMode === "room" ? (
          <>
            {/* The same three ways to make a room the dashboard offers for a
                standalone one, so the two halves of the app don't disagree
                about what creating a room involves. */}
            <div className="grid grid-cols-3 gap-1.5">
              {ROOM_FLOWS.map((flow) => {
                const Icon = flow.icon;
                const active = roomFlow === flow.key;
                return (
                  <button
                    key={flow.key}
                    type="button"
                    onClick={() => setRoomFlow(flow.key)}
                    aria-pressed={active}
                    className={`flex flex-col items-center justify-center gap-1 rounded-lg border px-1 py-2 text-center transition-colors ${
                      active
                        ? "border-primary bg-primary/5 text-primary"
                        : "border-border/60 text-muted-foreground hover:border-primary/40 hover:text-foreground"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span className="text-xs font-semibold leading-tight">
                      {lang === "de" ? flow.labelDe : flow.labelEn}
                    </span>
                  </button>
                );
              })}
            </div>

            {roomFlow === "scratch" && (
              <form onSubmit={addRoom} className="flex flex-col gap-3">
                <div>
                  <Label className="text-xs">{lang === "de" ? "Name" : "Name"}</Label>
                  <Input
                    placeholder={lang === "de" ? "z. B. Wohnzimmer" : "e.g. Living Room"}
                    value={newRoomName}
                    onChange={(e) => setNewRoomName(e.target.value)}
                    className="h-8 text-xs mt-1"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label className="text-xs">
                      {lang === "de" ? "Breite (cm)" : "Width (cm)"}
                    </Label>
                    <NumberField
                      min={50}
                      max={1500}
                      value={newRoomW}
                      onCommit={setNewRoomW}
                      className="h-8 text-xs mt-1"
                      aria-label={lang === "de" ? "Breite (cm)" : "Width (cm)"}
                    />
                  </div>
                  <div>
                    <Label className="text-xs">
                      {lang === "de" ? "Länge (cm)" : "Length (cm)"}
                    </Label>
                    <NumberField
                      min={50}
                      max={1500}
                      value={newRoomL}
                      onCommit={setNewRoomL}
                      className="h-8 text-xs mt-1"
                      aria-label={lang === "de" ? "Länge (cm)" : "Length (cm)"}
                    />
                  </div>
                </div>

                <ColorSwatchPicker
                  lang={lang}
                  value={newRoomColor}
                  onChange={setNewRoomColor}
                  compact
                />

                <Button
                  type="submit"
                  size="sm"
                  className="w-full text-xs h-8 font-semibold bg-primary hover:bg-primary/90 text-primary-foreground mt-1 gap-1"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{t.addRoom}</span>
                </Button>
              </form>
            )}

            {roomFlow === "example" && (
              <div className="flex flex-col gap-3">
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  {lang === "de"
                    ? "Ein fertig eingerichtetes Home-Office, das du frei umstellen kannst. Es wird neben deinen vorhandenen Räumen platziert."
                    : "A fully furnished home office you can rearrange however you like. It's placed beside the rooms already on this floor."}
                </p>
                <Button
                  type="button"
                  size="sm"
                  onClick={addExampleRoom}
                  className="w-full text-xs h-8 font-semibold bg-primary hover:bg-primary/90 text-primary-foreground gap-1"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{lang === "de" ? "Beispielraum hinzufügen" : "Add the example room"}</span>
                </Button>
              </div>
            )}

            {roomFlow === "guided" && (
              <div className="flex flex-col gap-3">
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  {lang === "de"
                    ? "Wähle eine Form, zieh die Wände auf Maß und setze Türen und Fenster, Schritt für Schritt."
                    : "Pick a shape, drag its walls to size, then place doors and windows, one step at a time."}
                </p>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setWizardOpen(true)}
                  className="w-full text-xs h-8 font-semibold bg-primary hover:bg-primary/90 text-primary-foreground gap-1"
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  <span>{lang === "de" ? "Assistent öffnen" : "Open the wizard"}</span>
                </Button>
              </div>
            )}
          </>
        ) : (
          <form onSubmit={addHallway} className="flex flex-col gap-3">
            <div>
              <Label className="text-xs">{lang === "de" ? "Name" : "Name"}</Label>
              <Input
                placeholder={lang === "de" ? "z. B. Flur" : "e.g. Hallway"}
                value={newRoomName}
                onChange={(e) => setNewRoomName(e.target.value)}
                className="h-8 text-xs mt-1"
              />
            </div>

            <div>
              <Label className="text-xs">{lang === "de" ? "Grundriss" : "Floor shape"}</Label>
              <div className="grid grid-cols-4 gap-1.5 mt-1">
                {HALLWAY_SHAPES.map((s) => (
                  <HoverTooltip key={s.value} content={lang === "de" ? s.labelDe : s.labelEn}>
                    <button
                      aria-pressed={hallwayShape === s.value}
                      type="button"
                      onClick={() => setHallwayShape(s.value)}
                      className={`flex aspect-square flex-col items-center justify-center rounded-md border p-1 transition-colors ${
                        hallwayShape === s.value
                          ? "border-primary bg-primary/5"
                          : "border-border/60 hover:border-primary/40"
                      }`}
                    >
                      <svg viewBox="0 0 100 100" className="h-7 w-7">
                        <polygon
                          points={shapePreviewPoints(s.value)}
                          className={
                            hallwayShape === s.value
                              ? "fill-primary/30 stroke-primary"
                              : "fill-muted-foreground/20 stroke-muted-foreground/70"
                          }
                          strokeWidth={4}
                        />
                      </svg>
                    </button>
                  </HoverTooltip>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs">{lang === "de" ? "Breite (cm)" : "Width (cm)"}</Label>
                <NumberField
                  min={60}
                  max={400}
                  value={hallwayArmWidth}
                  onCommit={setHallwayArmWidth}
                  className="h-8 text-xs mt-1"
                  aria-label={lang === "de" ? "Breite (cm)" : "Width (cm)"}
                />
              </div>
              <div>
                <Label className="text-xs">
                  {hallwayShape === "straight"
                    ? lang === "de"
                      ? "Länge (cm)"
                      : "Length (cm)"
                    : hallwayShape === "t"
                      ? lang === "de"
                        ? "Balkenlänge (cm)"
                        : "Bar length (cm)"
                      : lang === "de"
                        ? "Arm 1 (cm)"
                        : "Arm 1 (cm)"}
                </Label>
                <NumberField
                  min={100}
                  max={1500}
                  value={hallwayLegX}
                  onCommit={setHallwayLegX}
                  className="h-8 text-xs mt-1"
                  aria-label={
                    hallwayShape === "straight"
                      ? lang === "de"
                        ? "Länge (cm)"
                        : "Length (cm)"
                      : hallwayShape === "t"
                        ? lang === "de"
                          ? "Balkenlänge (cm)"
                          : "Bar length (cm)"
                        : lang === "de"
                          ? "Arm 1 (cm)"
                          : "Arm 1 (cm)"
                  }
                />
              </div>
            </div>

            {hallwayShape !== "straight" && (
              <div>
                <Label className="text-xs">
                  {hallwayShape === "t"
                    ? lang === "de"
                      ? "Stiellänge (cm)"
                      : "Stem length (cm)"
                    : lang === "de"
                      ? "Arm 2 (cm)"
                      : "Arm 2 (cm)"}
                </Label>
                <NumberField
                  min={100}
                  max={1500}
                  value={hallwayLegY}
                  onCommit={setHallwayLegY}
                  className="h-8 text-xs mt-1"
                  aria-label={
                    hallwayShape === "t"
                      ? lang === "de"
                        ? "Stiellänge (cm)"
                        : "Stem length (cm)"
                      : lang === "de"
                        ? "Arm 2 (cm)"
                        : "Arm 2 (cm)"
                  }
                />
              </div>
            )}

            <Button
              type="submit"
              size="sm"
              className="w-full text-xs h-8 font-semibold bg-primary hover:bg-primary/90 text-primary-foreground mt-1 gap-1"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{lang === "de" ? "Flur hinzufügen" : "Add Hallway"}</span>
            </Button>
          </form>
        )}
      </div>

      {/* SECTION: List of Rooms */}
      <div className="rounded-xl border bg-card p-4 shadow-sm flex flex-col gap-2">
        <div className="flex items-center gap-1.5 font-semibold border-b pb-2 mb-1">
          <FolderOpen className="h-4 w-4 text-primary" />
          <span>
            {lang === "de" ? "Räume" : "Rooms"} ({rooms.length})
          </span>
        </div>

        {rooms.length === 0 ? (
          <p className="text-[11px] text-muted-foreground text-center py-4">
            {lang === "de"
              ? "Noch keine Räume erstellt. Füge oben einen hinzu!"
              : "No rooms created yet. Add one above!"}
          </p>
        ) : (
          <div className="flex flex-col gap-1.5 max-h-[250px] overflow-y-auto">
            {rooms.map((room) => (
              <div
                key={room.id}
                role="button"
                tabIndex={0}
                aria-pressed={room.id === selectedRoomId || selectedRoomIds.has(room.id)}
                onKeyDown={(e) => {
                  if ((e.key !== "Enter" && e.key !== " ") || e.repeat) return;
                  e.preventDefault();
                  e.currentTarget.click();
                }}
                onClick={() => {
                  setSelectedRoomIds(new Set());
                  setSelectedRoomId(room.id === selectedRoomId ? null : room.id);
                }}
                className={`flex items-center justify-between p-2 rounded-lg border text-xs cursor-pointer select-none transition-colors
                  ${
                    room.id === selectedRoomId || selectedRoomIds.has(room.id)
                      ? "border-primary bg-primary/5 font-semibold"
                      : "border-border hover:bg-accent/40"
                  }`}
              >
                <div className="flex items-center gap-2 truncate">
                  {room.roomKind === "hallway" ? (
                    <Route className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                  ) : (
                    <LayoutGrid className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                  )}
                  <span className="truncate">{room.name}</span>
                </div>
                {/* Rounded, like every other size readout (MultiRoomCanvas's
                    labels, RoomDimensionBadge): a room whose walls were
                    dragged in the guided wizard has a fractional footprint,
                    and unrounded that prints ~15 digits in a 320px column. */}
                <span className="text-xs text-muted-foreground tabular-nums shrink-0 ml-2">
                  {Math.round(room.width)}x{Math.round(room.length)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* The dashboard's guided shape wizard, pointed at this floor instead
          of the standalone-room store: `siblings` keeps the finished room
          clear of what's already here, and onCreate is the only thing that
          decides where it lands. */}
      <IkeaRoomWizard
        lang={lang}
        open={wizardOpen}
        onOpenChange={setWizardOpen}
        onCreate={addToFloor}
        siblings={rooms}
      />
    </aside>
  );
}
