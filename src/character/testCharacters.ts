// Level 5 Druid and level 5 Monk drafts: the visual check characters of #8. Used by the tests
// and by scripts/screenshots-tabs.ts (no JSON imports here, so Node can load it directly).
import { buildRecord, emptyDraft, type Draft, type RulesData } from './rules.ts';
import type { CharacterRecord } from './schema.ts';

export function druid5Draft(name = 'Mira Thornbloom'): Draft {
  const base = emptyDraft();
  return {
    ...base,
    name,
    classId: 'druid',
    level: 5,
    subclassId: 'circle-of-the-land',
    speciesId: 'elf',
    backgroundId: 'sage',
    choices: {
      ...base.choices,
      species: { 'species-elf-elven-lineage': 'Wood Elf' },
      abilityBoosts: { mode: 'two-one', bonuses: { wis: 2, con: 1 } },
      classOrders: { 'feature-druid-primal-order': 'Magician' },
      // #10: the level 4 Ability Score Improvement pick.
      classOptions: { 'feature-druid-ability-score-improvement@4': ['feat-ability-score-improvement'] },
    },
    spells: {
      // 3 + 1 (Magician) cantrips, 9 prepared spells of level 1–3.
      cantrips: ['spell-druidcraft', 'spell-guidance', 'spell-produce-flame', 'spell-shillelagh'],
      prepared: [
        'spell-cure-wounds',
        'spell-entangle',
        'spell-healing-word',
        'spell-thunderwave',
        'spell-moonbeam',
        'spell-barkskin',
        'spell-spike-growth',
        'spell-call-lightning',
        'spell-dispel-magic',
      ],
      // Sage → Magic Initiate (Wizard): Shield shows a Reaction spell.
      extra: [{ source: 'feat-magic-initiate', list: 'wizard', cantrips: ['spell-fire-bolt', 'spell-mage-hand'], spells: ['spell-shield'] }],
    },
  };
}

export function monk5Draft(name = 'Kestrel'): Draft {
  const base = emptyDraft();
  return {
    ...base,
    name,
    classId: 'monk',
    level: 5,
    subclassId: 'warrior-of-the-open-hand',
    speciesId: 'human',
    backgroundId: 'soldier',
    choices: {
      ...base.choices,
      abilityBoosts: { mode: 'two-one', bonuses: { dex: 2, con: 1 } },
      speciesFeats: { 'species-human-versatile': 'feat-alert' },
      classOptions: { 'feature-monk-ability-score-improvement@4': ['feat-ability-score-improvement'] },
    },
  };
}

export const druid5 = (data: RulesData, id = 'druid5'): CharacterRecord =>
  buildRecord(data, druid5Draft(), { id, now: new Date('2026-12-19T10:00:00.000Z') });
export const monk5 = (data: RulesData, id = 'monk5'): CharacterRecord =>
  buildRecord(data, monk5Draft(), { id, now: new Date('2026-12-19T10:00:00.000Z') });
