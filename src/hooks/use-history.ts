import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { History } from "@/lib/history";

export interface HistoryControls {
  /** Before a change that happens at once. */
  record: () => void;
  /** On a press that may become a drag. */
  recordOnChange: () => void;
  /** Before one of many quick changes to the same setting. */
  recordRun: (key: string) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
}

/**
 * Undo and redo (lib/history.ts) for a piece of state. `apply` puts an earlier one back. The steps are
 * forgotten when `scope` changes: another floor's rooms can't be put back here. The functions stay the
 * same ones, so listeners can hold on to them.
 */
export function useHistory<T>(present: T, apply: (state: T) => void, scope = ""): HistoryControls {
  const [, redraw] = useState(0);
  const [history] = useState(() => new History(present, () => redraw((n) => n + 1)));
  const applyRef = useRef(apply);
  useLayoutEffect(() => {
    applyRef.current = apply;
  });
  useEffect(() => history.sync(present), [history, present]);
  useEffect(() => history.clear(), [history, scope]);

  const actions = useMemo(() => {
    const put = (state: T | null) => {
      if (state !== null) applyRef.current(state);
    };
    return {
      record: () => history.record(),
      recordOnChange: () => history.recordOnChange(),
      recordRun: (key: string) => history.recordRun(key),
      undo: () => put(history.undo()),
      redo: () => put(history.redo()),
    };
  }, [history]);
  return { ...actions, canUndo: history.canUndo, canRedo: history.canRedo };
}
