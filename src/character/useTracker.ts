// State of the use counters on the character page (#9): the pools, spend/give back, Short and
// Long Rest, a toast with Undo for the last change, and saving every change to IndexedDB.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { RulesData } from './rules.ts';
import type { CharacterRecord } from './schema.ts';
import type { RecordChange } from './useLiveRecord.ts';
import { updateResources } from './store.ts';
import * as R from './resources.ts';
import type { Counters, Pool } from './resources.ts';

export interface Toast {
  id: number;
  kind: 'done' | 'hint';
  message: string;
  /** Puts back what the change did (counters, and since #30 also HP). */
  undo?: () => void;
}

/** #30: a Long Rest also restores HP: the page passes this in (useHealth). */
export interface LongRestExtra {
  /** Applies the extra Long Rest effects and returns how to undo them, and whether anything changed. */
  onLongRest?: () => { changed: boolean; undo: () => void };
  /**
   * Runs after a successful Use of a pool (e.g. Wild Shape gives Temporary HP). Returns a line to
   * add to the toast and how to undo it with the Use, or nothing.
   */
  afterSpend?: (key: string) => { message: string; undo: () => void } | undefined;
}

export interface Tracker {
  pools: Pool[];
  spend: (key: string, amount?: number) => boolean;
  /**
   * #48: spend one use of `key` (a spell slot) with the given toast message. Undo gives back
   * exactly that one use, without reverting anything else that changed since (e.g. a party sync).
   */
  cast: (key: string, message: string) => boolean;
  restore: (key: string, amount?: number) => void;
  setMax: (key: string, max: number) => void;
  shortRest: () => void;
  longRest: () => void;
  toast: Toast | null;
  undo: () => void;
  dismiss: () => void;
  saveError: string | null;
  /** #30: show a message in the same toast (HP changes), with an optional Undo. */
  notify: (kind: Toast['kind'], message: string, undo?: () => void) => void;
}

const TOAST_MS = { done: 7000, hint: 6000 };

/**
 * `record` is the live record (useLiveRecord): the counters are its `resources`, and every change
 * goes back through `update`, so the page has one source of truth (Export included).
 */
export function useTracker(record: CharacterRecord, data: RulesData, update: (change: RecordChange) => void, extra: LongRestExtra = {}): Tracker {
  const counters: Counters = record.resources ?? {};
  const [toast, setToast] = useState<Toast | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const saving = useRef<Promise<void>>(Promise.resolve());
  const toastId = useRef(0);
  const current = useRef(counters);
  current.current = counters;

  const pools = useMemo(() => R.derivePools(record, data, counters), [record, data, counters]);
  const poolsRef = useRef(pools);
  poolsRef.current = pools;

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast((x) => (x?.id === toast.id ? null : x)), TOAST_MS[toast.kind]);
    return () => clearTimeout(t);
  }, [toast]);

  // Saved on every change, one write after another so the last tap always wins.
  const commit = (next: Counters) => {
    current.current = next;
    update((r) => ({ ...r, resources: next }));
    saving.current = saving.current
      .then(() => updateResources(record.id, next))
      .then(
        () => setSaveError(null),
        (err: unknown) => setSaveError(`Could not save: ${err instanceof Error ? err.message : String(err)}`),
      );
  };
  const show = (kind: Toast['kind'], message: string, undo?: () => void) => setToast({ id: ++toastId.current, kind, message, undo });
  const undoTo = (before: Counters) => () => commit(before);
  const find = (key: string) => R.findPool(poolsRef.current, key);

  return {
    pools,
    spend(key, amount = 1) {
      const p = find(key);
      if (!p) return false;
      const before = current.current;
      const res = R.spend(before, p, amount);
      if (!res.ok) {
        show('hint', res.hint);
        return false;
      }
      commit(res.counters);
      const more = extra.afterSpend?.(key);
      const undo = undoTo(before);
      show('done', more ? `${res.message} ${more.message}` : res.message, more ? () => (undo(), more.undo()) : undo);
      return true;
    },
    cast(key, message) {
      const p = find(key);
      if (!p) return false;
      const res = R.spend(current.current, p, 1);
      if (!res.ok) {
        show('hint', res.hint);
        return false;
      }
      commit(res.counters);
      show('done', message, () => {
        const q = find(key);
        if (q && q.used > 0) commit(R.restore(current.current, q, 1));
      });
      return true;
    },
    restore(key, amount = 1) {
      const p = find(key);
      if (!p || p.used <= 0) return;
      const before = current.current;
      commit(R.restore(before, p, amount));
      show('done', `Gave back ${amount === 1 ? `1 ${p.unitOne}` : `${amount} ${p.unit}`}. ${Math.min(p.max, p.left + amount)} left.`, undoTo(before));
    },
    setMax(key, max) {
      const p = find(key);
      if (p) commit(R.setMax(current.current, p, max));
    },
    shortRest() {
      const before = current.current;
      const res = R.shortRest(before, poolsRef.current);
      commit(res.counters);
      show('done', res.regained.length ? `Short Rest done. Back: ${res.regained.join(', ')}.` : 'Short Rest done. Nothing to get back.', res.regained.length ? undoTo(before) : undefined);
    },
    longRest() {
      const before = current.current;
      const res = R.longRest(before, poolsRef.current);
      commit(res.counters);
      const more = extra.onLongRest?.();
      const changed = res.regained.length > 0 || !!more?.changed;
      show(
        'done',
        changed ? 'Long Rest done. Everything is back.' : 'Long Rest done. Everything was already full.',
        changed
          ? () => {
              commit(before);
              more?.undo();
            }
          : undefined,
      );
    },
    toast,
    undo() {
      if (!toast?.undo) return;
      toast.undo();
      show('done', 'Undone.');
    },
    dismiss: () => setToast(null),
    saveError,
    notify: show,
  };
}
