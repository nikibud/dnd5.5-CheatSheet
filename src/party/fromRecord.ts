// What a local character puts online when it joins a party (#33), and what live sync (#34)
// writes after each change: the public summary and the live numbers, nothing else (no PIN,
// spells, inventory or notes). No Firebase import here: cheap to import from the character page.
import type { CharacterRecord } from '../character/schema.ts';
import { readHealth } from '../character/hp.ts';
import { cleanNumbers, spentFromResources, summaryFromRecord, type MemberNumbers, type MemberSummary } from './model.ts';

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
