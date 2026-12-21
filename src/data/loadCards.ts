// Loads the bundled rules data. The JSON files live in public/data/, so they are not inlined
// into the JS bundle: they are fetched on demand and precached by the service worker
// (vite.config.ts globPatterns includes *.json), which makes them available offline.

import type { Card, CardFile } from './cardSchema.ts';
import { SCHEMA_VERSION } from './cardSchema.ts';
import type { RulesFile } from './rulesSchema.ts';
import type { Beast, BeastFile } from './beastSchema.ts';

/** Card files (public/data/). rules.json is not a card file; load it with loadRules(). */
export const DATA_FILES = {
  spells: 'data/spells.json',
  classFeatures: 'data/class-features.json',
  species: 'data/species.json',
  backgrounds: 'data/backgrounds.json',
  feats: 'data/feats.json',
  /** #70: the eight weapon mastery property cards. */
  weaponMastery: 'data/weapon-mastery.json',
} as const;
export type DataSet = keyof typeof DATA_FILES;
export const RULES_FILE = 'data/rules.json';
/** Beast stat blocks (#71): not a card file, load it with loadBeasts(). */
export const BEASTS_FILE = 'data/beasts.json';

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

let rulesCache: Promise<RulesFile> | undefined;

/** The rules catalogue (classes with level tables, subclasses, species, backgrounds); cached. */
export function loadRules(fetchFn: typeof fetch = fetch, base: string = import.meta.env.BASE_URL): Promise<RulesFile> {
  if (!rulesCache) {
    const url = `${base.endsWith('/') ? base : `${base}/`}${RULES_FILE}`;
    const pending = fetchFn(url).then(async (res) => {
      if (!res.ok) throw new Error(`Could not load ${RULES_FILE} (HTTP ${res.status})`);
      const file = (await res.json()) as RulesFile;
      if (file.schemaVersion !== SCHEMA_VERSION || !Array.isArray(file.classes))
        throw new Error(`${RULES_FILE} has an unsupported format`);
      return file;
    });
    pending.catch(() => (rulesCache = undefined));
    rulesCache = pending;
  }
  return rulesCache;
}

let beastsCache: Promise<Beast[]> | undefined;

/** Beast stat blocks for the Library's Beasts section; fetched once, only when that section opens. */
export function loadBeasts(fetchFn: typeof fetch = fetch, base: string = import.meta.env.BASE_URL): Promise<Beast[]> {
  if (!beastsCache) {
    const url = `${base.endsWith('/') ? base : `${base}/`}${BEASTS_FILE}`;
    const pending = fetchFn(url).then(async (res) => {
      if (!res.ok) throw new Error(`Could not load ${BEASTS_FILE} (HTTP ${res.status})`);
      const file = (await res.json()) as BeastFile;
      if (file.schemaVersion !== SCHEMA_VERSION || !Array.isArray(file.beasts))
        throw new Error(`${BEASTS_FILE} has an unsupported format`);
      return file.beasts;
    });
    pending.catch(() => (beastsCache = undefined));
    beastsCache = pending;
  }
  return beastsCache;
}

/** For tests. */
export function clearCardCache() {
  cache.clear();
  rulesCache = undefined;
  beastsCache = undefined;
}
