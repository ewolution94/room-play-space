import { startsNewStep, type CoalesceRun } from "@/lib/history-coalesce";

const KEPT_STEPS = 100;

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Undo and redo for anything that can be written as JSON: a room's contents, a floor's rooms. It holds
 * copies of what was there before each step; `present` is told what's there now (`sync`).
 */
export class History<T> {
  private past: T[] = [];
  private future: T[] = [];
  /** What was there at a press that may become a change (recordOnChange). */
  private pending: T | null = null;
  /** The run of changes to one setting the last step stands for (lib/history-coalesce.ts). */
  private run: CoalesceRun | null = null;

  private present: T;
  /** The steps changed: the undo and redo buttons may look different now. */
  private readonly onChange: () => void;

  constructor(present: T, onChange: () => void = () => {}) {
    this.present = present;
    this.onChange = onChange;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }
  get canRedo(): boolean {
    return this.future.length > 0;
  }

  /** What's there now. The first real change since a press makes that press a step. */
  sync(present: T): void {
    this.present = present;
    if (this.pending !== null && !same(this.pending, present)) {
      const before = this.pending;
      this.pending = null;
      this.add(before);
    }
  }

  /** Call before a change that happens at once. */
  record(): void {
    this.settle();
    const top = this.past.at(-1);
    if (top !== undefined && same(top, this.present)) return;
    this.add(copy(this.present));
  }

  /**
   * Call on a press that may become a drag: it's only a step once something changes. Recorded right
   * away, a plain click would be a step that does nothing and would empty Redo.
   */
  recordOnChange(): void {
    this.run = null;
    this.pending = copy(this.present);
  }

  /** `record` for a setting that can change many times a second: one step per run. */
  recordRun(key: string, now = Date.now()): void {
    if (startsNewStep(this.run, key, now)) this.record();
    this.run = { key, at: now };
  }

  /** What to go back to, or null at the beginning. */
  undo(): T | null {
    const before = this.past.at(-1);
    if (before === undefined) return null;
    this.settle();
    this.past = this.past.slice(0, -1);
    this.future = [...this.future, copy(this.present)];
    this.onChange();
    return before;
  }

  redo(): T | null {
    const next = this.future.at(-1);
    if (next === undefined) return null;
    this.settle();
    this.future = this.future.slice(0, -1);
    this.past = [...this.past, copy(this.present)];
    this.onChange();
    return next;
  }

  clear(): void {
    this.settle();
    if (!this.canUndo && !this.canRedo) return;
    this.past = [];
    this.future = [];
    this.onChange();
  }

  private settle(): void {
    this.pending = null;
    this.run = null;
  }

  private add(step: T): void {
    this.past = [...this.past.slice(1 - KEPT_STEPS), step];
    this.future = [];
    this.onChange();
  }
}
