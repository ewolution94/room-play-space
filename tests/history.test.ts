import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { History } from "@/lib/history";

type State = { x: number };

function room(x = 0) {
  let changes = 0;
  const history = new History<State>({ x }, () => changes++);
  let state: State = { x };
  return {
    history,
    get x() {
      return state.x;
    },
    get changes() {
      return changes;
    },
    /** What the editor does: change it, then tell the history. */
    set(next: number) {
      state = { x: next };
      history.sync(state);
    },
    apply(back: State | null) {
      if (!back) return;
      state = back;
      history.sync(state);
    },
  };
}

describe("History", () => {
  test("goes back and forth through steps", () => {
    const r = room();
    for (const x of [1, 2]) {
      r.history.record();
      r.set(x);
    }
    r.apply(r.history.undo());
    assert.equal(r.x, 1);
    r.apply(r.history.undo());
    assert.equal(r.x, 0);
    assert.equal(r.history.undo(), null);
    assert.equal(r.history.canUndo, false);
    r.apply(r.history.redo());
    r.apply(r.history.redo());
    assert.equal(r.x, 2);
    assert.equal(r.history.redo(), null);
  });

  test("a new step empties redo", () => {
    const r = room();
    r.history.record();
    r.set(1);
    r.apply(r.history.undo());
    assert.equal(r.history.canRedo, true);
    r.history.record();
    r.set(5);
    assert.equal(r.history.canRedo, false);
  });

  test("a press that changes nothing is no step and keeps redo", () => {
    const r = room();
    r.history.record();
    r.set(1);
    r.apply(r.history.undo());
    r.history.recordOnChange();
    r.set(0);
    assert.equal(r.history.canUndo, false);
    assert.equal(r.history.canRedo, true);
  });

  test("a whole drag is one step, back to where the press was", () => {
    const r = room();
    r.history.recordOnChange();
    for (let x = 1; x <= 40; x++) r.set(x);
    r.apply(r.history.undo());
    assert.equal(r.x, 0);
    assert.equal(r.history.canUndo, false);
  });

  test("quick changes to one setting are one step, a pause or another setting begins a new one", () => {
    const r = room();
    const change = (key: string, at: number, x: number) => {
      r.history.recordRun(key, at);
      r.set(x);
    };
    change("floor", 0, 1);
    change("floor", 300, 2);
    change("walls", 600, 3);
    change("walls", 5000, 4);
    const back = [];
    while (r.history.canUndo) {
      r.apply(r.history.undo());
      back.push(r.x);
    }
    assert.deepEqual(back, [3, 2, 0]);
  });

  test("steps are copies: later changes to the state don't reach them", () => {
    const state = { list: [1] };
    const history = new History(state);
    history.record();
    state.list.push(2);
    assert.deepEqual(history.undo(), { list: [1] });
  });

  test("keeps the last hundred", () => {
    const r = room();
    for (let x = 1; x <= 130; x++) {
      r.history.record();
      r.set(x);
    }
    let steps = 0;
    while (r.history.canUndo) {
      r.apply(r.history.undo());
      steps++;
    }
    assert.equal(steps, 100);
    assert.equal(r.x, 30);
  });

  test("clear forgets everything, a waiting press too, and only speaks up when there was something", () => {
    const r = room();
    r.history.clear();
    assert.equal(r.changes, 0);
    r.history.record();
    r.set(1);
    r.history.recordOnChange();
    r.history.clear();
    r.set(2);
    assert.equal(r.history.canUndo, false);
  });
});
