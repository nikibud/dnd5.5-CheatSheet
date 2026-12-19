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
  /** Counters before the change: Undo puts them back. */
  undo?: Counters;
}

export interface Tracker {
  pools: Pool[];
  spend: (key: string, amount?: number) => boolean;
  restore: (key: string, amount?: number) => void;
  setMax: (key: string, max: number) => void;
  shortRest: () => void;
  longRest: () => void;
  toast: Toast | null;
  undo: () => void;
  dismiss: () => void;
  saveError: string | null;
}

const TOAST_MS = { done: 7000, hint: 6000 };

/**
 * `record` is the live record (useLiveRecord): the counters are its `resources`, and every change
 * goes back through `update`, so the page has one source of truth (Export included).
 */
export function useTracker(record: CharacterRecord, data: RulesData, update: (change: RecordChange) => void): Tracker {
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
  const show = (kind: Toast['kind'], message: string, undo?: Counters) => setToast({ id: ++toastId.current, kind, message, undo });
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
      show('done', res.message, before);
      return true;
    },
    restore(key, amount = 1) {
      const p = find(key);
      if (!p || p.used <= 0) return;
      const before = current.current;
      commit(R.restore(before, p, amount));
      show('done', `Gave back ${amount === 1 ? `1 ${p.unitOne}` : `${amount} ${p.unit}`}. ${Math.min(p.max, p.left + amount)} left.`, before);
    },
    setMax(key, max) {
      const p = find(key);
      if (p) commit(R.setMax(current.current, p, max));
    },
    shortRest() {
      const before = current.current;
      const res = R.shortRest(before, poolsRef.current);
      commit(res.counters);
      show('done', res.regained.length ? `Short Rest done. Back: ${res.regained.join(', ')}.` : 'Short Rest done. Nothing to get back.', res.regained.length ? before : undefined);
    },
    longRest() {
      const before = current.current;
      const res = R.longRest(before, poolsRef.current);
      commit(res.counters);
      show('done', res.regained.length ? 'Long Rest done. Everything is back.' : 'Long Rest done. Everything was already full.', res.regained.length ? before : undefined);
    },
    toast,
    undo() {
      if (!toast?.undo) return;
      commit(toast.undo);
      show('done', 'Undone.');
    },
    dismiss: () => setToast(null),
    saveError,
  };
}
