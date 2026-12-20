// Test fixture: a level 1 Druid (no Wild Shape yet) with no "opening" spells prepared, so the
// Opening move group falls back to its general tip.
import { buildRecord, emptyDraft, type Draft, type RulesData } from '../character/rules.ts';
import type { CharacterRecord } from '../character/schema.ts';

export function druid1Draft(name = 'Fern'): Draft {
  const base = emptyDraft();
  return {
    ...base,
    name,
    classId: 'druid',
    level: 1,
    speciesId: 'human',
    backgroundId: 'sage',
    choices: {
      ...base.choices,
      abilityBoosts: { mode: 'two-one', bonuses: { wis: 2, con: 1 } },
      speciesFeats: { 'species-human-versatile': 'feat-alert' },
      classOrders: { 'feature-druid-primal-order': 'Magician' },
    },
    spells: {
      cantrips: ['spell-produce-flame', 'spell-guidance', 'spell-shillelagh'],
      prepared: ['spell-cure-wounds', 'spell-healing-word', 'spell-goodberry', 'spell-thunderwave'],
      extra: [],
    },
  };
}

export const druid1 = (data: RulesData, id = 'druid1'): CharacterRecord =>
  buildRecord(data, druid1Draft(), { id, now: new Date('2026-12-20T10:00:00.000Z') });
