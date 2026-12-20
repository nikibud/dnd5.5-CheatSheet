// Loads the tips file of one class (#49). Every data/tactics/<classId>.json is found by Vite at
// build time and becomes its own small chunk (precached by the service worker like the rest of
// the build), so adding a class (#52, #53) is just adding a file: no list to edit here.
import { useEffect, useState } from 'preact/hooks';
import type { ClassId } from '../data/cardSchema.ts';
import type { TacticsFile } from './tacticsSchema.ts';

const FILES = import.meta.glob<TacticsFile>('../../data/tactics/*.json', { import: 'default' });

const byClass = new Map<string, () => Promise<TacticsFile>>(
  Object.entries(FILES).map(([path, load]) => [path.split('/').pop()!.replace(/\.json$/, ''), load]),
);

/** True when the class has tips (the Tactics tab is shown only then). */
export const hasTactics = (classId: ClassId): boolean => byClass.has(classId);

const cache = new Map<string, Promise<TacticsFile>>();

export function loadTactics(classId: ClassId): Promise<TacticsFile> {
  const load = byClass.get(classId);
  if (!load) return Promise.reject(new Error(`No tactics for ${classId}.`));
  let p = cache.get(classId);
  if (!p) {
    p = load();
    cache.set(classId, p);
    p.catch(() => cache.delete(classId));
  }
  return p;
}

export type TacticsState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; file: TacticsFile };

export function useTactics(classId: ClassId): TacticsState {
  const [state, setState] = useState<TacticsState>({ status: 'loading' });
  useEffect(() => {
    let alive = true;
    setState({ status: 'loading' });
    loadTactics(classId).then(
      (file) => alive && setState({ status: 'ready', file }),
      (e: unknown) => alive && setState({ status: 'error', message: e instanceof Error ? e.message : String(e) }),
    );
    return () => {
      alive = false;
    };
  }, [classId]);
  return state;
}
