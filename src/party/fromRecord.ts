// What a local character puts online when it joins a party (#33), and what live sync (#34)
// writes after each change: the public summary and the live numbers, nothing else (no PIN,
// spells, inventory or notes). No Firebase import here: cheap to import from the character page.
import type { CharacterRecord } from '../character/schema.ts';
import { normalizeHealth, readHealth, type ConditionId, type Health } from '../character/hp.ts';
import { cleanNumbers, spentFromResources, summaryFromRecord, type MemberNumbers, type MemberSummary } from './model.ts';
import { unitValue, type Units } from './sync.ts';

/** The live numbers of a saved character (#30 health + #9 spent uses), clamped to what the rules accept. */
export function numbersFromRecord(r: Pick<CharacterRecord, 'health' | 'resources'>): MemberNumbers {
  const h = readHealth(r);
  return cleanNumbers({
    hp: { current: h.hp, max: h.maxHp, temp: h.tempHp },
    deathSaves: h.deathSaves,
    conditions: h.conditions,
    exhaustion: h.exhaustion,
    ...spentFromResources(r.resources),
  });
}

/** Summary + numbers for joinWithCode(). */
export function memberFromRecord(r: CharacterRecord): { summary: MemberSummary; numbers: MemberNumbers } {
  return { summary: summaryFromRecord(r), numbers: numbersFromRecord(r) };
}

/**
 * #34: the units someone else changed at the table (sync.ts), put into a local record: HP,
 * temp HP, death saves, conditions and Exhaustion into `health`, spent slots and uses into
 * `resources` (each counter keeps its own max). Nothing else in the record changes.
 */
export function applyUnitsToRecord<R extends Pick<CharacterRecord, 'health' | 'resources'>>(record: R, units: Units, keys: string[]): R {
  if (!keys.length) return record;
  const h = readHealth(record);
  const health: Health = { ...h, deathSaves: { ...h.deathSaves }, conditions: [...h.conditions] };
  let healthChanged = false;
  const resources = { ...(record.resources ?? {}) };
  let resourcesChanged = false;
  for (const key of keys) {
    const v = unitValue(units, key);
    if (key === 'hp' && v && typeof v === 'object') {
      health.maxHp = v.max ?? null;
      health.hp = v.current ?? 0;
      health.tempHp = v.temp ?? 0;
      healthChanged = true;
    } else if (key === 'deathSaves' && v && typeof v === 'object') {
      health.deathSaves = { successes: v.successes ?? 0, failures: v.failures ?? 0 };
      healthChanged = true;
    } else if (key === 'exhaustion' && typeof v === 'number') {
      health.exhaustion = v;
      healthChanged = true;
    } else if (key.startsWith('condition:')) {
      const id = key.slice('condition:'.length) as ConditionId;
      health.conditions = v === true ? [...health.conditions.filter((c) => c !== id), id] : health.conditions.filter((c) => c !== id);
      healthChanged = true;
    } else if ((key.startsWith('slot:') || key.startsWith('res:')) && typeof v === 'number') {
      const id = key.startsWith('slot:') ? key.slice(5) : key.slice(4);
      const counter = key.startsWith('slot:') ? (id === 'pact' ? 'pact-slots' : `slots:${id}`) : id;
      const old = resources[counter];
      if (old) resources[counter] = { ...old, spent: v };
      else if (v > 0) resources[counter] = { spent: v };
      else continue;
      resourcesChanged = true;
    }
  }
  const next = { ...record };
  if (healthChanged) next.health = normalizeHealth(health);
  if (resourcesChanged) next.resources = resources;
  return next;
}
