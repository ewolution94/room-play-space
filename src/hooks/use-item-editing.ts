import { useRef, useState, type Dispatch, type SetStateAction } from "react";
import { toast } from "sonner";
import type { HistoryControls } from "@/hooks/use-history";
import type { Rect } from "@/lib/canvas-layout";
import { snapMode, snapTo, withoutItems } from "@/lib/item-drag";
import { itemFromForm, itemFromPreset, type CustomItem } from "@/lib/new-item";
import {
  clampPos,
  collidesWithOthers,
  computeOnTopElevation,
  findFreeSpot,
  nearestFreeSpot,
} from "@/lib/planner-math";
import { getDefaultHeight } from "@/lib/planner-presets";
import type { TranslationStrings } from "@/lib/planner-translations";
import type { Item, Lang, Point, Preset, SnapGuide } from "@/types/planner";

interface ItemEditingOptions {
  t: TranslationStrings;
  lang: Lang;
  history: HistoryControls;
  items: Item[];
  setItems: Dispatch<SetStateAction<Item[]>>;
  selectedIds: Set<string>;
  select: (ids: Set<string>) => void;
  corners: Point[];
  collision: boolean;
  snap: boolean;
  setGuides: (guides: SnapGuide[]) => void;
  /** px per cm */
  scale: number;
  toCm: (e: { clientX: number; clientY: number }) => Point;
  /** Whether a spot is on the visible plan and under no panel. */
  isInView: (box: Rect) => boolean;
}

/** Putting furniture in, changing it and taking it out; moving it is use-item-moving.ts. */
export function useItemEditing({
  t,
  lang,
  history,
  items,
  setItems,
  selectedIds,
  select,
  corners,
  collision,
  snap,
  setGuides,
  scale,
  toCm,
  isInView,
}: ItemEditingOptions) {
  const put = (item: Item) => {
    history.record();
    setItems((prev) => [...prev, item]);
    select(new Set([item.id]));
  };
  /** Puts it where there's room, in sight if possible. Says whether there was any. */
  const add = (draft: Item): boolean => {
    const spot = findFreeSpot(draft, items, corners, collision, isInView);
    if (spot) put({ ...draft, ...spot });
    else toast.error(t.noFreeSpace);
    return !!spot;
  };

  // What's being dragged in from the catalogue, shown where it would land. Not one of the room's items
  // until it's let go, so a drag that's dropped elsewhere saves and undoes nothing.
  const [incoming, setIncoming] = useState<Item | null>(null);
  const incomingRef = useRef<Item | null>(null);
  const bringIn = (item: Item | null) => {
    incomingRef.current = item;
    setIncoming(item);
  };
  const previewPreset = (
    preset: Preset,
    e: { clientX: number; clientY: number; shiftKey: boolean; altKey: boolean },
  ): boolean => {
    const draft = incomingRef.current ?? itemFromPreset(preset, lang);
    const p = toCm(e);
    const middle = { x: p.x - draft.width / 2, y: p.y - draft.length / 2 };
    // The same pull as moving something that's already in the room.
    const want = snapTo(draft, middle, items, corners, snapMode(e, snap), scale);
    const spot = nearestFreeSpot(draft, want, items, corners, collision);
    const asWanted = spot && Math.hypot(spot.x - want.x, spot.y - want.y) <= 0.5;
    bringIn(spot && { ...draft, x: spot.x, y: spot.y });
    setGuides(asWanted ? want.guides : []);
    return !!spot;
  };
  const finishPreset = (dropped: boolean) => {
    const item = incomingRef.current;
    if (!item) return;
    bringIn(null);
    setGuides([]);
    if (!dropped) return;
    const height = (it: Item) => it.height ?? getDefaultHeight(it.icon, it.kind);
    put(
      item.layer === "on-top"
        ? { ...item, elevation: computeOnTopElevation(item, items, height) }
        : item,
    );
  };

  const remove = (ids: ReadonlySet<string>) => {
    if (ids.size === 0) return;
    history.record();
    setItems((prev) => withoutItems(prev, ids));
    if ([...ids].some((id) => selectedIds.has(id))) {
      select(new Set([...selectedIds].filter((id) => !ids.has(id))));
    }
  };

  const duplicateSelected = () => {
    if (selectedIds.size === 0) return;
    const next = [...items];
    const copies = new Set<string>();
    for (const source of items) {
      if (!selectedIds.has(source.id)) continue;
      const copy = { ...source, id: crypto.randomUUID(), x: source.x + 20, y: source.y + 20 };
      const spot = findFreeSpot(copy, next, corners, collision, isInView);
      if (!spot) continue;
      next.push({ ...copy, ...spot });
      copies.add(copy.id);
    }
    if (copies.size === 0) {
      toast.error(t.noFreeSpace);
      return;
    }
    history.record();
    setItems(next);
    select(copies);
  };

  /** One item's fields, unless that would push it into another: then it says so. */
  const updateItem = (id: string, patch: Partial<Item>, options?: { history?: boolean }) => {
    const current = items.find((i) => i.id === id);
    if (!current) return;
    const merged = { ...current, ...patch };
    const candidate = { ...merged, ...clampPos(merged, corners, merged.x, merged.y) };
    if (collidesWithOthers(candidate, items, undefined, collision)) {
      toast.error(t.itemOverlap);
      return;
    }
    if (options?.history !== false) history.record();
    setItems((prev) => prev.map((i) => (i.id === id ? candidate : i)));
  };

  return {
    incoming,
    previewPreset,
    finishPreset,
    addPreset: (preset: Preset) => void add(itemFromPreset(preset, lang)),
    addCustomItem: (form: CustomItem) => !!form.name.trim() && add(itemFromForm(form)),
    removeItem: (id: string) => remove(new Set([id])),
    removeSelected: () => remove(selectedIds),
    duplicateSelected,
    updateItem,
  };
}
