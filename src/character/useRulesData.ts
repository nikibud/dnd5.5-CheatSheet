import { useEffect, useState } from 'preact/hooks';
import { DATA_FILES, loadCards, loadRules, type DataSet } from '../data/loadCards.ts';
import { makeRulesData, type RulesData } from './rules.ts';

let cached: Promise<RulesData> | undefined;

/** Rules catalogue + every card file, combined once per page load. */
export function loadRulesData(): Promise<RulesData> {
  if (!cached) {
    const sets = Object.keys(DATA_FILES) as DataSet[];
    cached = Promise.all([loadRules(), ...sets.map((s) => loadCards(s))]).then(([rules, ...lists]) => makeRulesData(rules, lists));
    cached.catch(() => (cached = undefined));
  }
  return cached;
}

/** For tests. */
export function clearRulesDataCache() {
  cached = undefined;
}

export type Loaded<T> = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; value: T };

export function useRulesData(): Loaded<RulesData> {
  const [state, setState] = useState<Loaded<RulesData>>({ status: 'loading' });
  useEffect(() => {
    let alive = true;
    loadRulesData().then(
      (value) => alive && setState({ status: 'ready', value }),
      (err: unknown) => alive && setState({ status: 'error', message: err instanceof Error ? err.message : String(err) }),
    );
    return () => {
      alive = false;
    };
  }, []);
  return state;
}
