import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type PointerEvent,
  type SetStateAction,
} from "react";
import { toast } from "sonner";
import { useCtrlHeld } from "@/hooks/use-ctrl-held";
import { useHistory } from "@/hooks/use-history";
import { useItemEditing } from "@/hooks/use-item-editing";
import { useItemKeys, useItemMoving } from "@/hooks/use-item-moving";
import { useNewThings } from "@/hooks/use-new-things";
import { usePinch } from "@/hooks/use-pinch";
import { usePlanFrame } from "@/hooks/use-plan-frame";
import { useRoomOpenings } from "@/hooks/use-room-openings";
import { useRuler } from "@/hooks/use-ruler";
import { useSettings } from "@/hooks/use-settings";
import {
  MAX_ZOOM,
  release,
  useMarquee,
  usePan,
  useStageSize,
  useWheelZoom,
} from "@/hooks/use-stage";
import { ITEM_PANEL_H, isInPlainSight, type Rect } from "@/lib/canvas-layout";
import { findPlacementIssues } from "@/lib/clearance";
import {
  DEFAULT_ROOM_L,
  DEFAULT_ROOM_W,
  buildDefaultOfficeItems,
  buildDefaultOfficeOpenings,
} from "@/lib/default-office";
import { buildExportFilename } from "@/lib/export-filename";
import { DEFAULT_FLOORING } from "@/lib/floor-materials";
import { findHome, updateHome } from "@/lib/homes";
import { scheduleSave } from "@/lib/pending-save";
import { clampPos, rectCorners } from "@/lib/planner-math";
import { getDefaultHeight, resolveEffectiveElevation } from "@/lib/planner-presets";
import { formatZodError, importSchema } from "@/lib/planner-schema";
import { STRINGS } from "@/lib/planner-translations";
import {
  computeAutoOpenIntervals,
  resolveEffectiveOpenIntervals,
  type WallOpenInterval,
} from "@/lib/room-adjacency";
import { checkRoomFile, roomFile, summarizeRoom } from "@/lib/room-file";
import { importedRoomContents } from "@/lib/room-import";
import { findSingleRoom, updateSingleRoom } from "@/lib/single-rooms";
import {
  DEFAULT_CEILING_HEIGHT,
  checkItemFitsUnderSlopes,
  type WallSlopeMap,
} from "@/lib/wall-slopes";
import type {
  Item,
  Lang,
  Opening,
  Point,
  RoomFlooring,
  RoomLayout,
  RoomSource,
  SlopeFitIssue,
  SnapGuide,
  Snapshot,
} from "@/types/planner";

export const LEAST_ZOOM = 0.1;
/** The room's border: its floor is drawn this far inside what `offsetX` and `offsetY` place. */
const FRAME_PX = 4;

const box = (width: number, length: number) => rectCorners({ x: 0, y: 0, width, length });
const plainWalls = (): Record<string, string> => ({
  top: "#f1f5f9",
  right: "#f1f5f9",
  bottom: "#f1f5f9",
  left: "#f1f5f9",
});
const itemSpan = (it: Item, items: Item[]) => {
  const bottom = resolveEffectiveElevation(it, items);
  return { bottom, top: bottom + (it.height ?? getDefaultHeight(it.icon, it.kind)) };
};

/** The saved room, and the rooms on its floor: they decide which of its walls are open. */
function loadRoom(
  roomId: string | undefined,
  source: RoomSource,
  homeId: string | undefined,
): { room: RoomLayout | null; siblings: RoomLayout[] } {
  if (!roomId) return { room: null, siblings: [] };
  if (source === "single") return { room: findSingleRoom(roomId), siblings: [] };
  const floors = (homeId && findHome(homeId)?.floors) || [];
  const siblings = floors.find((f) => f.rooms.some((r) => r.id === roomId))?.rooms ?? [];
  return { room: siblings.find((r) => r.id === roomId) ?? null, siblings };
}

function saveRoom(
  roomId: string,
  source: RoomSource,
  homeId: string | undefined,
  patch: Partial<RoomLayout>,
): void {
  if (source === "single") {
    updateSingleRoom(roomId, patch);
    return;
  }
  const home = homeId ? findHome(homeId) : null;
  if (!homeId || !home) return;
  const floors = home.floors.map((floor) =>
    floor.rooms.some((r) => r.id === roomId)
      ? { ...floor, rooms: floor.rooms.map((r) => (r.id === roomId ? { ...r, ...patch } : r)) }
      : floor,
  );
  updateHome(homeId, { floors });
}

/**
 * The room editor's state: what's in the room, what's selected, how it's shown, and everything that can
 * be done to it. Moving things is in lib/item-drag.ts, undo in lib/history.ts, the rules for doors and
 * slopes in lib/roof-windows.ts; the stage's own tools are shared with the home (use-stage.ts).
 */
export function useRoomPlanner(
  roomId?: string,
  source: RoomSource = "floor",
  /** The home of a room on a floor: the route knows it, so it's never searched for. */
  homeId?: string,
) {
  const { settings, update: updateSettings, updateView } = useSettings();
  const lang = settings.lang;
  const setLang = useCallback((l: Lang) => updateSettings({ lang: l }), [updateSettings]);
  const t = STRINGS[lang];

  // -------- The room --------
  // Once: it reads and parses the whole store, which must not happen on every render of a drag.
  const [{ room: saved, siblings }] = useState(() => loadRoom(roomId, source, homeId));
  const [openWalls] = useState<Map<string, WallOpenInterval[]>>(() => {
    if (!saved) return new Map();
    const corners =
      saved.corners && saved.corners.length >= 3 ? saved.corners : box(saved.width, saved.length);
    const touching = computeAutoOpenIntervals(siblings).get(saved.id) ?? new Map();
    return resolveEffectiveOpenIntervals(saved, corners, touching);
  });

  const [roomName, setRoomName] = useState(saved?.name ?? null);
  const [roomW, setRoomW] = useState(saved?.width ?? DEFAULT_ROOM_W);
  const [roomL, setRoomL] = useState(saved?.length ?? DEFAULT_ROOM_L);
  const [corners, setCorners] = useState<Point[]>(() => saved?.corners ?? box(roomW, roomL));
  const [wallColors, setWallColors] = useState(() => saved?.wallColors ?? plainWalls());
  const [flooring, setFlooring] = useState<RoomFlooring>(
    () => saved?.flooring ?? { ...DEFAULT_FLOORING },
  );
  const [ceilingHeight, setCeilingHeight] = useState(
    saved?.ceilingHeight ?? DEFAULT_CEILING_HEIGHT,
  );
  const [wallSlopes, setWallSlopes] = useState<WallSlopeMap>(() => saved?.wallSlopes ?? {});
  const [items, setItems] = useState<Item[]>(() => saved?.items ?? buildDefaultOfficeItems());
  const [openings, setOpenings] = useState<Opening[]>(
    () => saved?.openings ?? buildDefaultOfficeOpenings(),
  );
  // Typed into the size fields, not applied yet.
  const [draftW, setDraftW] = useState(String(roomW));
  const [draftL, setDraftL] = useState(String(roomL));
  const dirty = draftW !== String(roomW) || draftL !== String(roomL);

  const contents = useMemo<Snapshot>(
    () => ({
      items,
      openings,
      roomW,
      roomL,
      corners,
      wallColors,
      flooring,
      ceilingHeight,
      wallSlopes,
    }),
    [items, openings, roomW, roomL, corners, wallColors, flooring, ceilingHeight, wallSlopes],
  );
  const setContents = (s: Snapshot) => {
    setItems(s.items);
    setOpenings(s.openings);
    setRoomW(s.roomW);
    setRoomL(s.roomL);
    setDraftW(String(s.roomW));
    setDraftL(String(s.roomL));
    setCorners(s.corners && s.corners.length >= 3 ? s.corners : box(s.roomW, s.roomL));
    setWallColors(s.wallColors ?? plainWalls());
    setFlooring(s.flooring ?? { ...DEFAULT_FLOORING });
    setCeilingHeight(s.ceilingHeight ?? DEFAULT_CEILING_HEIGHT);
    setWallSlopes(s.wallSlopes ?? {});
  };
  const history = useHistory(contents, setContents);

  // Waits for a pause (lib/pending-save.ts), so a drag is saved once, when it's let go.
  useEffect(() => {
    if (!roomId) return;
    const { roomW: width, roomL: length, ...rest } = contents;
    const patch = { ...(roomName !== null && { name: roomName }), width, length, ...rest };
    scheduleSave(`room:${roomId}`, () => saveRoom(roomId, source, homeId, patch));
  }, [source, homeId, roomId, roomName, contents]);

  // -------- What's wrong with it --------
  // Worked out here, once, for the canvas and the Elements list; live, so it follows a drag.
  /** Items too tall for the slope above them. */
  const slopeIssues = useMemo(() => {
    const issues = new Map<string, SlopeFitIssue>();
    if (Object.keys(wallSlopes).length === 0) return issues;
    for (const it of items) {
      const required = itemSpan(it, items).top;
      const fit = checkItemFitsUnderSlopes(it, required, corners, wallSlopes, ceilingHeight);
      if (fit.fits) continue;
      issues.set(it.id, { available: fit.availableHeight, required, shortfall: fit.shortfallCm });
    }
    return issues;
  }, [items, corners, wallSlopes, ceilingHeight]);
  /** Items in each other's way, in a door's swing or in front of a window. */
  const placementIssues = useMemo(() => {
    // One in a wall that's open to a neighbour isn't drawn, so it isn't checked.
    const present = openings.filter((o) => {
      const spans = openWalls.get(String(o.wall)) ?? [];
      return !spans.some((iv) => o.position < iv.end && o.position + o.width > iv.start);
    });
    return findPlacementIssues(items, present, corners, (it) => itemSpan(it, items));
  }, [items, openings, corners, openWalls]);

  // -------- The stage --------
  const [threeDActive, setThreeDActive] = useState(settings.defaultView === "3d");
  const [zoomFactor, setZoomFactor] = useState(settings.defaultZoom);
  const stageRef = useRef<HTMLDivElement>(null);
  const { size: stageSize, ready: stageReady } = useStageSize(stageRef, { w: 600, h: 400 });
  useWheelZoom(stageRef, setZoomFactor, LEAST_ZOOM, !threeDActive);
  // 100 % is the biggest the room can be with nothing lying on it.
  const frame = usePlanFrame(
    stageRef,
    stageSize,
    { w: roomW, h: roomL },
    `${threeDActive} ${settings.view.optionsPanel}`,
  );
  const scale = frame.scale * zoomFactor;
  const cm = (v: number) => v * scale;
  const { pan, setPan, isPanning, ...panning } = usePan();
  /** Where the room's corner is on the stage, at this scale, before it's moved by hand. */
  const corner = (px: number): Point => ({
    x: frame.cx - (roomW * px) / 2,
    y: frame.cy - (roomL * px) / 2,
  });
  const origin = { x: corner(scale).x + pan.x, y: corner(scale).y + pan.y };
  const toCm = (e: { clientX: number; clientY: number }): Point => {
    const r = stageRef.current!.getBoundingClientRect();
    return {
      x: (e.clientX - r.left - origin.x) / scale,
      y: (e.clientY - r.top - origin.y) / scale,
    };
  };
  const toScreen = (at: Point): Point => {
    const r = stageRef.current!.getBoundingClientRect();
    return { x: r.left + origin.x + cm(at.x), y: r.top + origin.y + cm(at.y) };
  };
  /** On the visible part of the plan and under no floating panel. */
  const isInView = (spot: Rect): boolean => {
    const stage = stageRef.current;
    if (!stage) return true;
    const s = stage.getBoundingClientRect();
    const panels = [...stage.querySelectorAll<HTMLElement>("[data-covers-plan]")].map((el) => {
      const r = el.getBoundingClientRect();
      const y = r.top - s.top;
      // The inspector grows when the new item is selected: count the room it may take.
      const h = el.dataset.coversPlan === "inspector" ? Math.max(r.height, ITEM_PANEL_H) : r.height;
      return { x: r.left - s.left, y, w: r.width, h: Math.min(h, s.height - y) };
    });
    const at = {
      x: origin.x + cm(spot.x),
      y: origin.y + cm(spot.y),
      w: cm(spot.w),
      h: cm(spot.h),
    };
    return isInPlainSight(at, { w: s.width, h: s.height }, panels);
  };

  // -------- Selection --------
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectedOpeningId, setSelectedOpeningId] = useState<string | null>(null);
  // Off: dragging the empty canvas moves the view. On, or while Ctrl is held: it draws a box.
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const ctrlHeld = useCtrlHeld();
  const marquee = useMarquee();
  // 3D has no way to change a selection, and its outline would only puzzle.
  useEffect(() => {
    if (threeDActive) setSelectedIds(new Set());
  }, [threeDActive]);
  useEffect(() => {
    const id = [...selectedIds].at(-1);
    if (!id) return;
    const raf = requestAnimationFrame(() => showItemRow(id));
    return () => cancelAnimationFrame(raf);
  }, [selectedIds]);

  // -------- Editing --------
  const collisionEnabled = settings.collisionDefault;
  const setCollisionEnabled = (on: boolean) => updateSettings({ collisionDefault: on });
  const snapEnabled = settings.view.snap;
  const setSnapEnabled = (on: boolean) => updateView({ snap: on });
  const [snapGuides, setSnapGuides] = useState<SnapGuide[]>([]);
  const floor = { corners, collision: collisionEnabled };

  const { addCustomItem, ...editing } = useItemEditing({
    t,
    lang,
    history,
    items,
    setItems,
    selectedIds,
    select: setSelectedIds,
    corners,
    collision: collisionEnabled,
    snap: snapEnabled,
    setGuides: setSnapGuides,
    scale,
    toCm,
    isInView,
  });
  const { addOpening, applyCeilingHeight, applyWallSlopes, ...openingEdits } = useRoomOpenings({
    t,
    history,
    corners,
    openings,
    setOpenings,
    wallSlopes,
    setWallSlopes,
    ceilingHeight,
    setCeilingHeight,
  });
  // The surfaces as the panels set them: an undo step each, a whole picker drag being one.
  const applyWallColors: Dispatch<SetStateAction<Record<string, string>>> = (value) => {
    history.recordRun("wallColors");
    setWallColors(value);
  };
  const applyFlooring: Dispatch<SetStateAction<RoomFlooring>> = (value) => {
    history.recordRun("flooring");
    setFlooring(value);
  };

  const form = useNewThings();
  const addCustomBox = () => {
    const {
      nName: name,
      nW: width,
      nL: length,
      nColor: color,
      nLayer: layer,
      nShape: shape,
    } = form;
    if (addCustomItem({ name, width, length, color, layer, shape })) form.setNName("");
  };
  const addFormOpening = () =>
    addOpening(form.oKind, {
      wall: form.oWall,
      position: form.oPos,
      width: form.oWidth,
      leaves: form.oLeaves,
      slopeLength: form.oSlopeLength,
    });

  /** The size from the fields. An L or T has no single width to set, so there it does nothing. */
  const applyRoom = (customW?: number, customL?: number) => {
    if (corners.length !== 4) return;
    const w = customW ?? Math.max(50, parseInt(draftW, 10) || 0);
    const l = customL ?? Math.max(50, parseInt(draftL, 10) || 0);
    if (w === roomW && l === roomL) return;
    history.record();
    setRoomW(w);
    setRoomL(l);
    setDraftW(String(w));
    setDraftL(String(l));
    setCorners(box(w, l));
    setItems((prev) => prev.map((i) => ({ ...i, ...clampPos(i, box(w, l), i.x, i.y) })));
  };

  const [resetMode, setResetMode] = useState<"items" | "all" | null>(null);
  const confirmReset = () => {
    if (!resetMode) return;
    history.record();
    setItems([]);
    if (resetMode === "all") setOpenings([]);
    setSelectedIds(new Set());
    setResetMode(null);
  };

  // -------- Pointer and keys --------
  const { pressRuler, setRulerHover, ...ruler } = useRuler();
  const moving = useItemMoving({
    history,
    items,
    setItems,
    selectedIds,
    setSelectedIds,
    floor,
    snap: snapEnabled,
    setGuides: setSnapGuides,
    scale,
    toScreen,
  });
  useItemKeys({
    history,
    setItems,
    selectedIds,
    clearSelection: () => setSelectedIds(new Set()),
    floor,
    duplicateSelected: editing.duplicateSelected,
    removeSelected: editing.removeSelected,
    escape: () => {
      if (!ruler.rulerMode) return false;
      if (ruler.rulerStart || ruler.rulerEnd) ruler.clearRuler();
      else ruler.setRulerMode(false);
      return true;
    },
  });
  // Two fingers zoom; an item being dragged by the first one stays where it got to.
  usePinch(stageRef, {
    view: { scale, ...origin },
    limits: [frame.scale * LEAST_ZOOM, frame.scale * MAX_ZOOM],
    enabled: !threeDActive,
    onStart: () => {
      panning.end();
      marquee.end([]);
      moving.stop();
    },
    setView: (next) => {
      const at = corner(next.scale);
      setZoomFactor(next.scale / frame.scale);
      setPan({ x: next.x - at.x, y: next.y - at.y });
    },
  });

  const onItemPointerDown = (e: PointerEvent, item: Item) => {
    if (ruler.rulerMode) {
      e.stopPropagation();
      pressRuler(toCm(e));
      return;
    }
    setSelectedOpeningId(null);
    moving.press(e, item);
  };
  const onStagePointerDown = (e: PointerEvent) => {
    if (ruler.rulerMode) {
      pressRuler(toCm(e));
      return;
    }
    const selecting = multiSelectMode || ctrlHeld;
    if (!selecting && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const add = selecting && e.shiftKey;
    if (!add) {
      setSelectedIds(new Set());
      setSelectedOpeningId(null);
    }
    if (selecting) marquee.begin(toCm(e), add);
    else panning.begin(e);
  };
  const onStagePointerMove = (e: PointerEvent) => {
    if (ruler.rulerMode) setRulerHover(toCm(e));
    else if (!panning.move(e) && !moving.move(e)) marquee.move(() => toCm(e));
  };
  const onStagePointerUp = (e: PointerEvent) => {
    release(e);
    if (panning.end() || moving.drop()) return;
    const picked = marquee.end(items);
    if (!picked || picked.ids.length === 0) return;
    setSelectedIds((prev) => new Set(picked.add ? [...prev, ...picked.ids] : picked.ids));
  };

  // -------- Files --------
  const buildRoomExportPreview = () => ({
    summaryLines: summarizeRoom(contents, lang),
    filename: buildExportFilename(roomName || (lang === "de" ? "Raum" : "Room")),
    json: roomFile(contents),
  });
  /** What a share link carries: the file, and the name and colour a file leaves out. */
  const buildSharePayload = (): Record<string, unknown> => ({
    ...roomFile(contents),
    name: roomName ?? undefined,
    color: saved?.color,
  });
  const applyRoomImport = (raw: unknown) => {
    try {
      const { width, length, ...rest } = importedRoomContents(importSchema.parse(raw));
      history.record();
      setContents({ roomW: width, roomL: length, ...rest });
      setSelectedIds(new Set());
      toast.success(t.imported);
    } catch (err) {
      console.error("Import failed:", err);
      toast.error(t.importFail + formatZodError(err));
    }
  };

  return {
    lang,
    setLang,
    t,
    roomName,
    setRoomName,
    roomW,
    roomL,
    draftW,
    setDraftW,
    draftL,
    setDraftL,
    dirty,
    applyRoom,
    corners,
    openWalls,
    wallColors,
    setWallColors: applyWallColors,
    flooring,
    setFlooring: applyFlooring,
    ceilingHeight,
    setCeilingHeight: applyCeilingHeight,
    wallSlopes,
    setWallSlopes: applyWallSlopes,

    items,
    slopeIssues,
    placementIssues,
    selectedIds,
    setSelectedIds,
    ...editing,
    addCustomBox,

    openings,
    setOpenings,
    selectedOpeningId,
    setSelectedOpeningId,
    ...openingEdits,
    addOpening: addFormOpening,
    ...form,

    undo: history.undo,
    redo: history.redo,
    canUndo: history.canUndo,
    canRedo: history.canRedo,
    pushHistoryOnChange: history.recordOnChange,
    resetMode,
    setResetMode,
    confirmReset,

    stageRef,
    stageReady,
    stageSize,
    scale,
    cm,
    roomPxW: cm(roomW),
    roomPxL: cm(roomL),
    offsetX: origin.x - FRAME_PX,
    offsetY: origin.y - FRAME_PX,
    zoomFactor,
    setZoomFactor,
    threeDActive,
    setThreeDActive,
    collisionEnabled,
    setCollisionEnabled,
    snapEnabled,
    setSnapEnabled,
    snapGuides,
    multiSelectMode,
    setMultiSelectMode,
    ctrlHeld,
    isPanning,
    marqueeRect: marquee.rect,
    ...ruler,
    onItemPointerDown,
    onRotateHandleDown: moving.pressTurn,
    onStagePointerDown,
    onStagePointerMove,
    onStagePointerUp,

    buildRoomExportPreview,
    buildSharePayload,
    validateRoomImport: (raw: unknown) => checkRoomFile(raw, lang),
    applyRoomImport,
  };
}

export type RoomPlanner = ReturnType<typeof useRoomPlanner>;

/** Scrolls the Elements list to an item, if its row is there and out of sight. */
function showItemRow(id: string): void {
  const row = document.querySelector<HTMLElement>(`[data-item-row="${id}"]`);
  let list = row?.parentElement ?? null;
  while (list && list !== document.body) {
    const scrolls = /(auto|scroll)/.test(getComputedStyle(list).overflowY);
    if (scrolls && list.scrollHeight > list.clientHeight) break;
    list = list.parentElement;
  }
  if (!row || !list || list === document.body) return;
  const r = row.getBoundingClientRect();
  const l = list.getBoundingClientRect();
  if (r.top >= l.top && r.bottom <= l.bottom) return;
  const above = Math.max(0, (list.clientHeight - row.offsetHeight) / 2);
  list.scrollTo({ top: Math.max(0, list.scrollTop + r.top - l.top - above), behavior: "smooth" });
}
