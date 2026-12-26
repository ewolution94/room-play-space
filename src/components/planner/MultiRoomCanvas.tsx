import {
  Suspense,
  lazy,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type PointerEvent,
  type SetStateAction,
} from "react";
import { Maximize2 } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { CanvasLoadingOverlay } from "@/components/planner/canvas/CanvasLoadingOverlay";
import { FloorSwitcher } from "@/components/planner/FloorSwitcher";
import { HomeViewOptions } from "@/components/planner/home/HomeViewOptions";
import { RoomCard } from "@/components/planner/home/RoomCard";
import { MultiRoomInspector } from "@/components/planner/MultiRoomInspector";
import { StageBar } from "@/components/planner/stage/StageBar";
import { FloatingPanel } from "@/components/planner/stage/FloatingPanel";
import { ThreeDViewFallback } from "@/components/planner/ThreeDViewFallback";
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
import { useCtrlHeld } from "@/hooks/use-ctrl-held";
import { useFloatingPanel } from "@/hooks/use-floating-panel";
import type { HistoryControls } from "@/hooks/use-history";
import { usePinch } from "@/hooks/use-pinch";
import { usePlanFrame } from "@/hooks/use-plan-frame";
import { useRoomMoving } from "@/hooks/use-room-moving";
import { useSettings } from "@/hooks/use-settings";
import {
  MAX_ZOOM,
  release,
  useMarquee,
  usePan,
  useStageSize,
  useWheelZoom,
} from "@/hooks/use-stage";
import { ITEM_PANEL_H, type Rect } from "@/lib/canvas-layout";
import { roomInstances, whyNo3d } from "@/lib/home-3d";
import {
  FLOOR_L,
  FLOOR_W,
  duplicateRoomLayout,
  patchRoomLayout,
  removeRoomLayout,
  rotateRoomLayout,
} from "@/lib/multi-room-actions";
import type { TranslationStrings } from "@/lib/planner-translations";
import { computeAutoOpenIntervals } from "@/lib/room-adjacency";
import type { Floor, Lang, Point, RoomLayout } from "@/types/planner";

interface MultiRoomCanvasProps {
  t: TranslationStrings;
  /** Only to open a room: its address needs both ids. */
  homeId: string;
  /** The active floor's. */
  rooms: RoomLayout[];
  setRooms: Dispatch<SetStateAction<RoomLayout[]>>;
  history: HistoryControls;
  selectedRoomId: string | null;
  setSelectedRoomId: (id: string | null) => void;
  selectedRoomIds: Set<string>;
  setSelectedRoomIds: Dispatch<SetStateAction<Set<string>>>;
  collisionEnabled: boolean;
  setCollisionEnabled: (enabled: boolean) => void;
  zoomFactor: number;
  setZoomFactor: Dispatch<SetStateAction<number>>;
  lang: Lang;
  isDark: boolean;
  multiSelectMode: boolean;
  setMultiSelectMode: (enabled: boolean) => void;
  threeDActive: boolean;
  setThreeDActive: (active: boolean) => void;
  floors: Floor[];
  activeFloorId: string;
  floorSwitchDirection: "up" | "down";
  onSelectFloor: (id: string) => void;
  onAddFloor: () => void;
  onRenameFloor: (id: string, name: string) => void;
  onDeleteFloor: (id: string) => void;
  onReorderFloors: (orderedIds: string[]) => void;
}

// three.js is only fetched once someone looks at 3D.
const ThreeDView = lazy(() => import("./ThreeDView").then((m) => ({ default: m.ThreeDView })));

const LEAST_ZOOM = 0.2;

/** The part of the floor 100 % shows: its rooms, or the whole floor while there are none. */
function roomsInView(rooms: RoomLayout[]): Rect {
  if (rooms.length === 0) return { x: 0, y: 0, w: FLOOR_W, h: FLOOR_L };
  const x = Math.min(...rooms.map((r) => r.x));
  const y = Math.min(...rooms.map((r) => r.y));
  const w = Math.max(...rooms.map((r) => r.x + r.width)) - x;
  const h = Math.max(...rooms.map((r) => r.y + r.length)) - y;
  // One small room doesn't fill the window: there's space to put the next one beside it.
  const [wide, high] = [Math.max(w, 800), Math.max(h, 600)];
  return { x: x - (wide - w) / 2, y: y - (high - h) / 2, w: wide, h: high };
}

/** A home's floor: its rooms, to move, join and open, in 2D or 3D. */
export function MultiRoomCanvas({
  t,
  homeId,
  rooms,
  setRooms,
  history,
  selectedRoomId,
  setSelectedRoomId,
  selectedRoomIds,
  setSelectedRoomIds,
  collisionEnabled,
  setCollisionEnabled,
  zoomFactor,
  setZoomFactor,
  lang,
  isDark,
  multiSelectMode,
  setMultiSelectMode,
  threeDActive,
  setThreeDActive,
  floors,
  activeFloorId,
  floorSwitchDirection,
  onSelectFloor,
  onAddFloor,
  onRenameFloor,
  onDeleteFloor,
  onReorderFloors,
}: MultiRoomCanvasProps) {
  const de = lang === "de";
  const navigate = useNavigate();
  const { settings } = useSettings();
  const ctrlHeld = useCtrlHeld();
  const selecting = multiSelectMode || ctrlHeld;

  const touching = useMemo(() => computeAutoOpenIntervals(rooms), [rooms]);
  // 3D once every room can be reached from every other.
  const no3dReason = useMemo(() => whyNo3d(rooms, lang), [rooms, lang]);
  const instances = useMemo(() => roomInstances(rooms), [rooms]);

  // -------- The stage --------
  const stageRef = useRef<HTMLDivElement>(null);
  const { size: stageSize, ready: stageReady } = useStageSize(stageRef, { w: 800, h: 600 });
  useWheelZoom(stageRef, setZoomFactor, LEAST_ZOOM, !threeDActive);
  const inspector = useFloatingPanel(stageRef, stageSize.w);
  const { setCollapsed } = inspector;
  useEffect(() => {
    if (selectedRoomId || selectedRoomIds.size > 0) setCollapsed(false);
  }, [selectedRoomId, selectedRoomIds, setCollapsed]);

  // What 100 % shows: the rooms, as large as they fit beside the panels. Taken when a floor opens or a
  // room arrives out of sight, not while rooms are moved, or the plan would shift under them.
  const [view, setView] = useState(() => roomsInView(rooms));
  const frame = usePlanFrame(
    stageRef,
    stageSize,
    { w: view.w, h: view.h },
    `${threeDActive} ${activeFloorId} ${settings.view.optionsPanel}`,
    // Selecting a room opens the inspector: there's a place for it from the start.
    { ...inspector.pos, w: 288, h: ITEM_PANEL_H },
  );
  const { pan, setPan, isPanning, ...panning } = usePan();
  const marquee = useMarquee();
  const scale = frame.scale * zoomFactor;
  const cm = (v: number) => v * scale;
  /** The middle of what 100 % shows, at this scale. */
  const middle = (px: number): Point => ({
    x: frame.cx - (view.x + view.w / 2) * px,
    y: frame.cy - (view.y + view.h / 2) * px,
  });
  const offset = { x: middle(scale).x + pan.x, y: middle(scale).y + pan.y };

  const resetView = () => {
    setView(roomsInView(rooms));
    setPan({ x: 0, y: 0 });
    setZoomFactor(1);
  };
  const seen = useRef({ floor: activeFloorId, rooms: rooms.length });
  useLayoutEffect(() => {
    const before = seen.current;
    seen.current = { floor: activeFloorId, rooms: rooms.length };
    const hidden = (r: RoomLayout) =>
      offset.x + cm(r.x) < 0 ||
      offset.y + cm(r.y) < 0 ||
      offset.x + cm(r.x + r.width) > stageSize.w ||
      offset.y + cm(r.y + r.length) > stageSize.h;
    if (
      before.floor !== activeFloorId ||
      (before.rooms === 0 && rooms.length > 0) ||
      (rooms.length > before.rooms && rooms.some(hidden))
    ) {
      resetView();
    }
  });

  const moving = useRoomMoving({
    rooms,
    setRooms,
    history,
    selectedRoomId,
    selectedRoomIds,
    selectRoom: (id) => {
      setSelectedRoomId(id);
      setSelectedRoomIds(new Set());
    },
    collision: collisionEnabled,
    scale,
  });

  // Two fingers zoom; a room being dragged by the first one stays where it got to.
  usePinch(stageRef, {
    view: { scale, ...offset },
    limits: [frame.scale * LEAST_ZOOM, frame.scale * MAX_ZOOM],
    enabled: !threeDActive,
    onStart: () => {
      panning.end();
      marquee.end([]);
      moving.stop();
    },
    setView: (next) => {
      const at = middle(next.scale);
      setZoomFactor(next.scale / frame.scale);
      setPan({ x: next.x - at.x, y: next.y - at.y });
    },
  });

  const toCm = (e: PointerEvent): Point => {
    const r = stageRef.current!.getBoundingClientRect();
    return {
      x: (e.clientX - r.left - offset.x) / scale,
      y: (e.clientY - r.top - offset.y) / scale,
    };
  };
  const clearSelection = () => {
    setSelectedRoomId(null);
    setSelectedRoomIds(new Set());
  };
  const onStagePointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    clearSelection();
    e.currentTarget.setPointerCapture(e.pointerId);
    if (selecting) marquee.begin(toCm(e));
    else panning.begin(e);
  };
  const onStagePointerMove = (e: PointerEvent) => {
    if (!marquee.move(() => toCm(e))) panning.move(e);
  };
  const onStagePointerUp = (e: PointerEvent) => {
    release(e);
    panning.end();
    const picked = marquee.end(rooms);
    if (!picked || picked.ids.length === 0) return;
    setSelectedRoomIds(new Set(picked.ids));
    if (picked.ids.length === 1) setSelectedRoomId(picked.ids[0]);
  };

  // -------- What the inspector does --------
  const rotateRoom = (roomId: string) => {
    history.record();
    setRooms((prev) => rotateRoomLayout(prev, roomId, collisionEnabled));
  };
  const duplicateRoom = (roomId: string) => {
    const copy = duplicateRoomLayout(rooms, roomId, lang);
    if (!copy) return;
    history.record();
    setRooms((prev) => [...prev, copy]);
    setSelectedRoomId(copy.id);
  };
  const duplicateSelectedRooms = () => {
    let working = rooms;
    const copies: string[] = [];
    for (const id of selectedRoomIds) {
      const copy = duplicateRoomLayout(working, id, lang);
      if (!copy) continue;
      working = [...working, copy];
      copies.push(copy.id);
    }
    if (copies.length === 0) return;
    history.record();
    setRooms(working);
    setSelectedRoomIds(new Set(copies));
  };
  const updateSelectedRoom = (patch: Partial<RoomLayout>) => {
    if (!selectedRoomId) return;
    history.record();
    setRooms((prev) => patchRoomLayout(prev, selectedRoomId, patch, collisionEnabled));
  };

  // Deleting a room deletes everything in it, so it asks first.
  const [toDelete, setToDelete] = useState<{ roomId: string } | "selection" | null>(null);
  const confirmDelete = () => {
    if (!toDelete) return;
    history.record();
    if (toDelete === "selection") {
      setRooms((prev) => prev.filter((r) => !selectedRoomIds.has(r.id)));
      setSelectedRoomIds(new Set());
    } else {
      setRooms((prev) => removeRoomLayout(prev, toDelete.roomId));
      if (selectedRoomId === toDelete.roomId) setSelectedRoomId(null);
    }
    setToDelete(null);
  };

  // A higher floor comes in from below, a lower one from above. Whole class names: Tailwind reads the
  // source.
  const floorEntrance =
    floorSwitchDirection === "up"
      ? "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-6 duration-300 ease-out"
      : "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-6 duration-300 ease-out";
  const cursor = threeDActive
    ? ""
    : selecting
      ? "cursor-crosshair"
      : isPanning
        ? "cursor-grabbing"
        : "cursor-grab";
  const gridId = `multiCanvasGridPattern-${Math.round(scale * 1000)}`;

  return (
    <main className="min-w-0 flex-1 min-h-0 tablet:h-full flex flex-col gap-2">
      <AlertDialog open={toDelete !== null} onOpenChange={(o) => !o && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {toDelete === "selection" ? t.deleteRoomsTitle : t.deleteRoomTitle}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {toDelete === "selection"
                ? t.confirmDeleteRooms(selectedRoomIds.size)
                : t.confirmDeleteRoom}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.cancel}</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {de ? "Löschen" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <div
        ref={stageRef}
        id="home-stage"
        className={`relative min-h-0 flex-1 w-full rounded-lg border bg-stage overflow-hidden select-none transition-colors duration-150 ${cursor}`}
        style={{ touchAction: "none" }}
        onPointerDown={threeDActive ? undefined : onStagePointerDown}
        onPointerMove={threeDActive ? undefined : onStagePointerMove}
        onPointerUp={threeDActive ? undefined : onStagePointerUp}
      >
        <CanvasLoadingOverlay ready={stageReady} />

        <div
          data-covers-plan=""
          title={t.overviewGrid}
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute top-3 left-3 z-20 flex items-center gap-1.5 rounded-full border border-border/40 bg-background/60 px-3 py-1.5 text-xs font-semibold text-foreground/80 shadow-sm backdrop-blur-sm select-none"
        >
          <Maximize2 className="h-3.5 w-3.5 text-primary" />
          {FLOOR_W / 100} × {FLOOR_L / 100} m
        </div>

        {/* 3D shows one floor, so there's nothing to switch there. */}
        {!threeDActive && (
          <FloorSwitcher
            floors={floors}
            activeFloorId={activeFloorId}
            lang={lang}
            onSelectFloor={onSelectFloor}
            onAddFloor={onAddFloor}
            onRenameFloor={onRenameFloor}
            onDeleteFloor={onDeleteFloor}
            onReorderFloors={onReorderFloors}
          />
        )}

        <StageBar
          lang={lang}
          view="home"
          threeD={threeDActive}
          setThreeD={setThreeDActive}
          blocked={no3dReason}
        />

        {threeDActive ? (
          <div className="absolute inset-0 z-10">
            <Suspense fallback={<ThreeDViewFallback />}>
              <ThreeDView lang={lang} rooms={instances} isDark={isDark} />
            </Suspense>
          </div>
        ) : (
          <HomeViewOptions
            lang={lang}
            collisionEnabled={collisionEnabled}
            setCollisionEnabled={setCollisionEnabled}
            multiSelectMode={multiSelectMode}
            setMultiSelectMode={setMultiSelectMode}
            zoom={zoomFactor}
            setZoom={setZoomFactor}
            leastZoom={LEAST_ZOOM}
            resetView={resetView}
            makeRoom={selectedRoomId || selectedRoomIds.size > 0 ? inspector.makeRoom : undefined}
          />
        )}

        {!threeDActive && scale > 0 && (
          <div
            className="absolute box-content border border-dashed border-border/40 shadow-sm"
            style={{
              left: offset.x,
              top: offset.y,
              width: cm(FLOOR_W),
              height: cm(FLOOR_L),
              zIndex: 0,
            }}
          >
            <svg className="absolute inset-0 pointer-events-none w-full h-full">
              <defs>
                <pattern id={gridId} width={cm(50)} height={cm(50)} patternUnits="userSpaceOnUse">
                  <circle
                    cx={1.5}
                    cy={1.5}
                    r={1.5}
                    className="fill-foreground/10 dark:fill-foreground/15"
                  />
                </pattern>
              </defs>
              <rect width="100%" height="100%" fill={`url(#${gridId})`} />
            </svg>

            {marquee.rect && (
              <div
                className="absolute border-2 border-primary/70 bg-primary/10 pointer-events-none z-30 rounded-sm"
                style={{
                  left: cm(marquee.rect.x),
                  top: cm(marquee.rect.y),
                  width: cm(marquee.rect.w),
                  height: cm(marquee.rect.h),
                }}
              />
            )}

            {/* By floor, so another floor's rooms make their entrance. */}
            <div key={activeFloorId} className={`absolute inset-0 ${floorEntrance}`}>
              {rooms.map((room) => (
                <RoomCard
                  key={room.id}
                  room={room}
                  scale={scale}
                  view={settings.view}
                  touching={touching.get(room.id)}
                  selected={selectedRoomId === room.id || selectedRoomIds.has(room.id)}
                  dragged={moving.dragged.has(room.id)}
                  blocked={moving.blocked.has(room.id)}
                  onPointerDown={moving.onPointerDown}
                  onPointerMove={moving.onPointerMove}
                  onPointerUp={moving.onPointerUp}
                  onOpen={() =>
                    navigate({
                      to: "/home/$homeId/room/$roomId",
                      params: { homeId, roomId: room.id },
                    })
                  }
                />
              ))}
            </div>
          </div>
        )}

        {!threeDActive && (selectedRoomId || selectedRoomIds.size > 0) && (
          <FloatingPanel panel={inspector}>
            <MultiRoomInspector
              t={t}
              lang={lang}
              homeId={homeId}
              selectedRoom={rooms.find((r) => r.id === selectedRoomId) || null}
              selectedRoomIds={selectedRoomIds}
              autoOpenWalls={(selectedRoomId && touching.get(selectedRoomId)) || new Map()}
              updateSelectedRoom={updateSelectedRoom}
              rotateRoom={rotateRoom}
              duplicateRoom={duplicateRoom}
              deleteRoom={(roomId) => setToDelete({ roomId })}
              duplicateSelectedRooms={duplicateSelectedRooms}
              deleteSelectedRooms={() => setToDelete("selection")}
              {...inspector.header}
            />
          </FloatingPanel>
        )}
      </div>
    </main>
  );
}
