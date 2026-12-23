import { toast } from "sonner";
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { List, Minus, Plus, X } from "lucide-react";
import { ViewSwitch } from "@/components/planner/stage/ViewSwitch";
import { RoomCaption } from "@/components/planner/RoomCaption";
import { RoomPlanSvg } from "@/components/planner/RoomPlanSvg";
import type { RoomInstance3D } from "@/scene/types";
import { ThreeDViewFallback } from "@/components/planner/ThreeDViewFallback";
import { VIEWER_PILL } from "@/components/viewer/pill";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { usePinch } from "@/hooks/use-pinch";
import { usePlanFrame } from "@/hooks/use-plan-frame";
import { useSettings } from "@/hooks/use-settings";
import { useTheme } from "@/hooks/use-theme";
import { blueprintNumbers } from "@/lib/blueprint";
import { isPlainFloor } from "@/lib/floor-materials";
import { roomInstances, whyNo3d } from "@/lib/home-3d";
import { itemLabel, middleCovered } from "@/lib/item-label";
import { zoomTo, type PlanView, type Spot } from "@/lib/pinch";
import { itemAt } from "@/lib/plan-hit";
import { getDefaultHeight } from "@/lib/planner-presets";
import type { TranslationStrings } from "@/lib/planner-translations";
import { largestRect, roomPolygon } from "@/lib/room-shape";
import type { Item, Lang, RoomLayout } from "@/types/planner";

const ThreeDView = lazy(() =>
  import("@/components/planner/ThreeDView").then((m) => ({ default: m.ThreeDView })),
);

interface PlanViewerProps {
  t: TranslationStrings;
  lang: Lang;
  /** One room, or a floor of a home. */
  rooms: RoomLayout[];
  /** A floor: rooms are what's named and tapped, and this opens one. Without it, furniture is. */
  onOpenRoom?: (id: string) => void;
  /** One room's walls that are open to a neighbour (the editor knows them; a floor finds its own). */
  openWalls?: RoomInstance3D["openWalls"];
  threeD: boolean;
  setThreeD: (on: boolean) => void;
  /** Something of the caller's over the top edge (a home's floors). */
  children?: React.ReactNode;
}

/**
 * A plan to look at, on a phone and behind a shared link: one finger moves it, two zoom it, a tap says
 * what something is and how large. Names stand where they fit whole; what's too small has its number
 * in the list. Nothing can be changed here.
 */
export function PlanViewer({
  t,
  lang,
  rooms,
  onOpenRoom,
  openWalls,
  threeD,
  setThreeD,
  children,
}: PlanViewerProps) {
  const de = lang === "de";
  const { isDark } = useTheme();
  const { settings } = useSettings();
  const { view: show } = settings;
  const stageRef = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => setStage({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const bounds = useMemo(() => {
    const x = Math.min(...rooms.map((r) => r.x), Infinity);
    const y = Math.min(...rooms.map((r) => r.y), Infinity);
    if (!Number.isFinite(x)) return { x: 0, y: 0, w: 400, h: 400 };
    const w = Math.max(...rooms.map((r) => r.x + r.width)) - x;
    const h = Math.max(...rooms.map((r) => r.y + r.length)) - y;
    return { x, y, w, h };
  }, [rooms]);

  // As large as it fits until someone moves it; turning the phone fits it again.
  const frame = usePlanFrame(stageRef, stage, { w: bounds.w, h: bounds.h }, String(threeD));
  const fitted: PlanView = {
    scale: frame.scale,
    x: frame.cx - (bounds.x + bounds.w / 2) * frame.scale,
    y: frame.cy - (bounds.y + bounds.h / 2) * frame.scale,
  };
  const [moved, setMoved] = useState<{ view: PlanView; fit: string } | null>(null);
  const fit = `${frame.scale} ${frame.cx} ${frame.cy} ${bounds.x} ${bounds.y}`;
  const view = moved?.fit === fit ? moved.view : fitted;
  const setView = (next: PlanView) => setMoved({ view: next, fit });
  const limits: [number, number] = [frame.scale * 0.5, frame.scale * 8];
  const zoomBy = (by: number, at: Spot = { x: frame.cx, y: frame.cy }) =>
    setView(zoomTo(view, Math.max(limits[0], Math.min(limits[1], view.scale * by)), at));

  const press = useRef<{ from: Spot; view: PlanView; dragging: boolean } | null>(null);
  usePinch(stageRef, {
    view,
    setView,
    limits,
    enabled: !threeD,
    onStart: () => (press.current = null),
  });
  const wheel = useRef(zoomBy);
  useEffect(() => {
    wheel.current = zoomBy;
  });
  useEffect(() => {
    const el = stageRef.current;
    if (!el || threeD) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      wheel.current(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)), {
        x: e.clientX - r.left,
        y: e.clientY - r.top,
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [threeD]);

  const [picked, setPicked] = useState<string | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const items = useMemo(
    () => (onOpenRoom ? [] : rooms.flatMap((r) => r.items)),
    [rooms, onOpenRoom],
  );
  const numbers = useMemo(() => blueprintNumbers(items), [items]);
  const listed = [...items].sort((a, b) => numbers.get(a.id)! - numbers.get(b.id)!);
  const pickedItem = items.find((i) => i.id === picked);
  const pickedRoom = onOpenRoom ? rooms.find((r) => r.id === picked) : undefined;

  const tap = (at: Spot) => {
    const point = { x: (at.x - view.x) / view.scale, y: (at.y - view.y) / view.scale };
    if (!onOpenRoom) {
      setPicked(itemAt(items, point, 12 / view.scale)?.id ?? null);
      return;
    }
    const room = rooms.find(
      (r) =>
        point.x >= r.x &&
        point.x <= r.x + r.width &&
        point.y >= r.y &&
        point.y <= r.y + r.length &&
        insidePolygon(roomPolygon(r), { x: point.x - r.x, y: point.y - r.y }),
    );
    setPicked(room?.id ?? null);
  };
  /** From the list: picked, and moved into sight if it isn't. */
  const pick = (box: { id: string; x: number; y: number; width: number; length: number }) => {
    setPicked(box.id);
    setListOpen(false);
    const x = view.x + (box.x + box.width / 2) * view.scale;
    const y = view.y + (box.y + box.length / 2) * view.scale;
    if (x < 24 || y < 64 || x > stage.w - 24 || y > stage.h - 180) {
      setView({ ...view, x: view.x + frame.cx - x, y: view.y + frame.cy - y });
    }
  };

  const at = (e: React.PointerEvent): Spot => {
    const r = stageRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const onDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || (e.target as Element).closest("[data-covers-plan]")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    press.current = { from: at(e), view, dragging: false };
  };
  const onMove = (e: React.PointerEvent) => {
    const p = press.current;
    if (!p) return;
    const now = at(e);
    const dx = now.x - p.from.x;
    const dy = now.y - p.from.y;
    if (!p.dragging && Math.hypot(dx, dy) < 8) return;
    p.dragging = true;
    setView({ ...p.view, x: p.view.x + dx, y: p.view.y + dy });
  };
  const onUp = () => {
    const p = press.current;
    press.current = null;
    if (p && !p.dragging) tap(p.from);
  };

  // Drawn once; moving and zooming only change the group around it.
  const drawing = useMemo(
    () =>
      rooms.map((room) => (
        <RoomPlanSvg
          key={room.id}
          at={room}
          corners={roomPolygon(room)}
          openings={room.openings}
          items={show.homeFurniture || !onOpenRoom ? room.items : []}
          flooring={
            (onOpenRoom ? show.homeFlooring : show.flooring) && !isPlainFloor(room.flooring)
              ? room.flooring
              : undefined
          }
          wallSlopes={room.wallSlopes}
          ceilingHeight={room.ceilingHeight}
          title={room.name}
        />
      )),
    [rooms, onOpenRoom, show.homeFurniture, show.homeFlooring, show.flooring],
  );
  const instances = useMemo(() => {
    if (!threeD) return [];
    const all = roomInstances(rooms);
    return openWalls ? all.map((r) => ({ ...r, openWalls })) : all;
  }, [rooms, threeD, openWalls]);
  const blocked3d = useMemo(
    () => (onOpenRoom ? whyNo3d(rooms, lang) : null),
    [rooms, onOpenRoom, lang],
  );
  const itemSize = (it: Item) =>
    `${Math.round(it.width)} × ${Math.round(it.length)} × ${Math.round(it.height ?? getDefaultHeight(it.icon, it.kind))} cm`;
  const roomSize = (r: RoomLayout) => `${Math.round(r.width)} × ${Math.round(r.length)} cm`;
  const count = onOpenRoom ? rooms.length : items.length;
  const countLabel = onOpenRoom
    ? `${count} ${de ? (count === 1 ? "Raum" : "Räume") : count === 1 ? "room" : "rooms"}`
    : `${count} ${de ? (count === 1 ? "Objekt" : "Objekte") : count === 1 ? "item" : "items"}`;

  return (
    <div
      ref={stageRef}
      data-viewer=""
      className="relative min-h-0 w-full flex-1 overflow-hidden rounded-lg border bg-stage"
      style={{ touchAction: "none" }}
      onPointerDown={threeD ? undefined : onDown}
      onPointerMove={threeD ? undefined : onMove}
      onPointerUp={threeD ? undefined : onUp}
      onPointerCancel={() => (press.current = null)}
    >
      {threeD ? (
        <Suspense fallback={<ThreeDViewFallback />}>
          <ThreeDView lang={lang} rooms={instances} isDark={isDark} />
        </Suspense>
      ) : (
        stage.w > 0 && (
          <>
            <svg
              width={stage.w}
              height={stage.h}
              className="absolute inset-0 text-[var(--wall)]"
              role="img"
              aria-label={rooms.map((r) => r.name).join(", ")}
            >
              <g transform={`translate(${view.x} ${view.y}) scale(${view.scale})`}>
                {drawing}
                {onOpenRoom &&
                  rooms.map((room) => (
                    <g key={room.id} transform={`translate(${room.x} ${room.y})`}>
                      <RoomCaption
                        room={room}
                        scale={view.scale}
                        middle={largestRect(roomPolygon(room))}
                        name={show.homeLabels}
                        dimensions={show.homeDimensions}
                        polygon={roomPolygon(room).length !== 4}
                      />
                    </g>
                  ))}
                {pickedItem && (
                  <rect
                    x={pickedItem.x}
                    y={pickedItem.y}
                    width={pickedItem.width}
                    height={pickedItem.length}
                    transform={`rotate(${pickedItem.rotation} ${pickedItem.x + pickedItem.width / 2} ${pickedItem.y + pickedItem.length / 2})`}
                    fill="none"
                    className="stroke-primary"
                    strokeWidth={3 / view.scale}
                  />
                )}
                {pickedRoom && (
                  <polygon
                    points={roomPolygon(pickedRoom)
                      .map((c) => `${c.x + pickedRoom.x},${c.y + pickedRoom.y}`)
                      .join(" ")}
                    fill="none"
                    className="stroke-primary"
                    strokeWidth={4 / view.scale}
                  />
                )}
              </g>
            </svg>
            <div className="pointer-events-none absolute inset-0" aria-hidden="true">
              {items.map((it) => (
                <ItemText
                  key={it.id}
                  item={it}
                  others={items}
                  number={numbers.get(it.id)!}
                  sizes={show.sizes}
                  view={view}
                />
              ))}
            </div>
          </>
        )
      )}

      {!threeD && (
        <button
          type="button"
          data-covers-plan=""
          onClick={() => setListOpen(true)}
          className={`${VIEWER_PILL} absolute left-3 top-3 z-20`}
        >
          <List className="h-4 w-4 text-primary" />
          {countLabel}
        </button>
      )}
      {children && (
        <div data-covers-plan="" className="absolute right-3 top-3 z-20 max-w-[60%]">
          {children}
        </div>
      )}

      <div
        data-covers-plan=""
        className="absolute inset-x-3 bottom-3 z-20 flex flex-col gap-2"
        style={{ pointerEvents: "none" }}
      >
        {!threeD && (pickedItem || pickedRoom) && (
          <div
            role="status"
            className="pointer-events-auto flex items-center gap-3 self-center rounded-xl border bg-popover py-2 pl-4 pr-2 shadow-lg"
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{(pickedItem ?? pickedRoom)!.name}</p>
              <p className="text-xs tabular-nums text-muted-foreground">
                {pickedItem ? itemSize(pickedItem) : roomSize(pickedRoom!)}
              </p>
            </div>
            {pickedRoom && (
              <button
                type="button"
                onClick={() => onOpenRoom!(pickedRoom.id)}
                className="h-11 shrink-0 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"
              >
                {de ? "Öffnen" : "Open"}
              </button>
            )}
            <button
              type="button"
              aria-label={de ? "Schließen" : "Close"}
              onClick={() => setPicked(null)}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
        <div className="grid grid-cols-[1fr_auto_1fr] items-end">
          {threeD ? (
            <span />
          ) : (
            <div className={`${VIEWER_PILL} pointer-events-auto justify-self-start !gap-0 !px-1`}>
              <ZoomButton label={de ? "Verkleinern" : "Zoom out"} onClick={() => zoomBy(1 / 1.4)}>
                <Minus className="h-4 w-4" />
              </ZoomButton>
              <ZoomButton label={de ? "Vergrößern" : "Zoom in"} onClick={() => zoomBy(1.4)}>
                <Plus className="h-4 w-4" />
              </ZoomButton>
            </div>
          )}
          <ViewSwitch
            large
            lang={lang}
            threeD={threeD}
            setThreeD={(on) => {
              setPicked(null);
              setThreeD(on);
            }}
            blocked={blocked3d}
            onBlocked={(reason) => toast.info(reason)}
          />
        </div>
      </div>

      <Drawer open={listOpen} onOpenChange={setListOpen} shouldScaleBackground={false}>
        <DrawerContent aria-describedby={undefined} className="max-h-[75dvh]">
          <DrawerHeader>
            <DrawerTitle>{countLabel}</DrawerTitle>
          </DrawerHeader>
          <ul className="overflow-y-auto px-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            {listed.map((it) => (
              <Row
                key={it.id}
                lead={numbers.get(it.id)}
                name={it.name}
                size={itemSize(it)}
                onClick={() => pick(it)}
              />
            ))}
            {onOpenRoom &&
              rooms.map((r) => (
                <Row key={r.id} name={r.name} size={roomSize(r)} onClick={() => pick(r)} />
              ))}
          </ul>
        </DrawerContent>
      </Drawer>
    </div>
  );
}

function ZoomButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="flex h-11 w-11 items-center justify-center"
    >
      {children}
    </button>
  );
}

function Row({
  lead,
  name,
  size,
  onClick,
}: {
  lead?: number;
  name: string;
  size: string;
  onClick: () => void;
}) {
  return (
    <li className="border-b last:border-b-0">
      <button
        type="button"
        onClick={onClick}
        className="flex min-h-11 w-full items-center gap-3 py-2 text-left text-sm"
      >
        {lead !== undefined && (
          <span className="w-6 shrink-0 text-right tabular-nums text-muted-foreground">{lead}</span>
        )}
        <span className="min-w-0 flex-1 truncate font-medium">{name}</span>
        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{size}</span>
      </button>
    </li>
  );
}

/** An item's name and size where they fit, its number in the list where only that does. */
function ItemText({
  item,
  others,
  number,
  sizes,
  view,
}: {
  item: Item;
  others: Item[];
  number: number;
  sizes: boolean;
  view: PlanView;
}) {
  const label = itemLabel(item, view.scale, others, sizes);
  const least = Math.min(item.width, item.length) * view.scale;
  if (!label && (least < 15 || middleCovered(item, others))) return null;
  return (
    <div
      className="absolute flex flex-col items-center text-center text-xs font-medium leading-[15px]"
      style={{
        left: view.x + (item.x + item.width / 2) * view.scale,
        top: view.y + (item.y + item.length / 2) * view.scale,
        width: label?.width,
        height: label?.height,
        justifyContent: label?.low ? "flex-end" : "center",
        transform: "translate(-50%, -50%)",
        color: "var(--item-ink)",
      }}
    >
      <span className="item-name">{label ? item.name : number}</span>
      {label?.size && (
        <span className="item-name text-[11px] font-normal leading-[14px] tabular-nums">
          {Math.round(item.width)} × {Math.round(item.length)}
        </span>
      )}
    </div>
  );
}

function insidePolygon(corners: { x: number; y: number }[], p: { x: number; y: number }): boolean {
  let inside = false;
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % corners.length];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  });
  return inside;
}
