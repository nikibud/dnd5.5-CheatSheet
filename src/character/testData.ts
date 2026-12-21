// Test helper: the real bundled rules data, loaded straight from public/data/.
import rulesJson from '../../public/data/rules.json';
import spells from '../../public/data/spells.json';
import classFeatures from '../../public/data/class-features.json';
import species from '../../public/data/species.json';
import backgrounds from '../../public/data/backgrounds.json';
import feats from '../../public/data/feats.json';
import weaponMastery from '../../public/data/weapon-mastery.json';
import type { Card } from '../data/cardSchema.ts';
import type { RulesFile } from '../data/rulesSchema.ts';
import { makeRulesData } from './rules.ts';

export const rules = rulesJson as unknown as RulesFile;
const files = { spells, classFeatures, species, backgrounds, feats, weaponMastery };
export const cardLists = Object.values(files).map((f) => (f as unknown as { cards: Card[] }).cards);
export const data = makeRulesData(rules, cardLists);

/** A fetch stub that serves public/data/*.json (for components that call loadRules/loadCards). */
export function dataFetch(): typeof fetch {
  const byFile: Record<string, unknown> = {
    'rules.json': rulesJson,
    'spells.json': spells,
    'class-features.json': classFeatures,
    'species.json': species,
    'backgrounds.json': backgrounds,
    'feats.json': feats,
    'weapon-mastery.json': weaponMastery,
  };
  return (async (input: RequestInfo | URL) => {
    const name = String(input).split('/').pop()!;
    const body = byFile[name];
    return body ? new Response(JSON.stringify(body)) : new Response('not found', { status: 404 });
  }) as typeof fetch;
}
