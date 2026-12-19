// Loads the bundled rules data. The JSON files live in public/data/, so they are not inlined
// into the JS bundle: they are fetched on demand and precached by the service worker
// (vite.config.ts globPatterns includes *.json), which makes them available offline.

import type { Card, CardFile } from './cardSchema.ts';
import { SCHEMA_VERSION } from './cardSchema.ts';

export const DATA_FILES = { spells: 'data/spells.json' } as const;
export type DataSet = keyof typeof DATA_FILES;

const cache = new Map<DataSet, Promise<Card[]>>();

/** URL of a data file, respecting Vite's base path (e.g. /dnd5.5-CheatSheet/). */
export function dataUrl(set: DataSet, base: string = import.meta.env.BASE_URL): string {
  return `${base.endsWith('/') ? base : `${base}/`}${DATA_FILES[set]}`;
}

async function fetchCards(set: DataSet, fetchFn: typeof fetch): Promise<Card[]> {
  const res = await fetchFn(dataUrl(set));
  if (!res.ok) throw new Error(`Could not load ${DATA_FILES[set]} (HTTP ${res.status})`);
  const file = (await res.json()) as CardFile;
  if (file.schemaVersion !== SCHEMA_VERSION || !Array.isArray(file.cards))
    throw new Error(`${DATA_FILES[set]} has an unsupported format`);
  return file.cards;
}

/** Returns the cards of a data set; fetched once per page load and then shared. */
export function loadCards(set: DataSet, fetchFn: typeof fetch = fetch): Promise<Card[]> {
  let pending = cache.get(set);
  if (!pending) {
    pending = fetchCards(set, fetchFn);
    // Let a failed load (e.g. first visit while offline) be retried later.
    pending.catch(() => cache.delete(set));
    cache.set(set, pending);
  }
  return pending;
}

/** For tests. */
export function clearCardCache() {
  cache.clear();
}
