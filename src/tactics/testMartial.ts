// Test fixtures (#52): one sample character of each martial class, at any level, with the class's
// SRD subclass from level 3 and a typical set of prepared spells for the half casters (only the
// ones the level allows). Used by martialTips.test.ts and scripts/screenshots-tactics-martial.mjs
// (no JSON imports here, so Node can load it directly).
import { buildRecord, emptyDraft, type Draft, type RulesData } from '../character/rules.ts';
import type { CharacterRecord } from '../character/schema.ts';
import type { ClassId } from '../data/cardSchema.ts';
import { earliestLevel } from './validateTactics.ts';

export const MARTIAL_CLASSES = ['barbarian', 'fighter', 'monk', 'rogue', 'paladin', 'ranger'] as const satisfies readonly ClassId[];
export type MartialClass = (typeof MARTIAL_CLASSES)[number];

interface Sample {
  name: string;
  subclassId: string;
  speciesId: string;
  backgroundId: string;
  boosts: Record<string, number>;
  prepared?: string[];
}

export const MARTIAL_SAMPLES: Record<MartialClass, Sample> = {
  barbarian: { name: 'Brakka', subclassId: 'path-of-the-berserker', speciesId: 'orc', backgroundId: 'soldier', boosts: { str: 2, con: 1 } },
  fighter: { name: 'Sir Aldren', subclassId: 'champion', speciesId: 'human', backgroundId: 'soldier', boosts: { str: 2, con: 1 } },
  monk: { name: 'Lio', subclassId: 'warrior-of-the-open-hand', speciesId: 'halfling', backgroundId: 'acolyte', boosts: { dex: 2, wis: 1 } },
  rogue: { name: 'Nim', subclassId: 'thief', speciesId: 'halfling', backgroundId: 'criminal', boosts: { dex: 2, con: 1 } },
  paladin: {
    name: 'Dame Orsa',
    subclassId: 'oath-of-devotion',
    speciesId: 'dwarf',
    backgroundId: 'soldier',
    boosts: { str: 2, cha: 1 },
    prepared: ['spell-bless', 'spell-searing-smite', 'spell-cure-wounds', 'spell-heroism', 'spell-aid', 'spell-shining-smite', 'spell-lesser-restoration'],
  },
  ranger: {
    name: 'Tamsin',
    subclassId: 'hunter',
    speciesId: 'human',
    backgroundId: 'criminal',
    boosts: { dex: 2, wis: 1 },
    prepared: ['spell-cure-wounds', 'spell-ensnaring-strike', 'spell-goodberry', 'spell-entangle', 'spell-pass-without-trace', 'spell-spike-growth', 'spell-conjure-animals'],
  },
};

export function martialDraft(data: RulesData, classId: MartialClass, level: number): Draft {
  const s = MARTIAL_SAMPLES[classId];
  const base = emptyDraft();
  const ctx = { rules: data.rules, cards: data.cards };
  const subclassId = level >= 3 ? s.subclassId : undefined;
  return {
    ...base,
    name: s.name,
    classId,
    level,
    subclassId,
    speciesId: s.speciesId,
    backgroundId: s.backgroundId,
    choices: { ...base.choices, abilityBoosts: { mode: 'two-one', bonuses: s.boosts } },
    spells: {
      ...base.spells,
      prepared: (s.prepared ?? []).filter((id) => {
        const lvl = earliestLevel(id, classId, subclassId, ctx);
        return typeof lvl === 'number' && lvl <= level;
      }),
    },
  };
}

export const martialSample = (data: RulesData, classId: MartialClass, level = 5, id = `${classId}${level}`): CharacterRecord =>
  buildRecord(data, martialDraft(data, classId, level), { id, now: new Date('2026-12-20T10:00:00.000Z') });
