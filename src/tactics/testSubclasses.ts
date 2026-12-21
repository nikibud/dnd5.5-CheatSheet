// Test fixtures (#73): one sample character of each PHB 2024 Druid, Fighter and Monk subclass
// (#66), at any level from 3, with typical prepared spells (only the ones the level allows) and,
// for the Battle Master, picked maneuvers. Used by newSubclassTips.test.ts and
// scripts/screenshots-tactics-subclasses.mjs (no JSON imports here, so Node can load it directly).
import { buildRecord, emptyDraft, type RulesData } from '../character/rules.ts';
import type { CharacterRecord } from '../character/schema.ts';
import type { ClassId } from '../data/cardSchema.ts';
import { earliestLevel } from './validateTactics.ts';

export interface SubclassSample {
  name: string;
  classId: ClassId;
  subclassId: string;
  speciesId: string;
  backgroundId: string;
  boosts: Record<string, number>;
  prepared?: string[];
  cantrips?: string[];
  maneuvers?: string[];
}

const maneuver = (m: string) => `feature-battle-master-maneuver-${m}`;

export const SUBCLASS_SAMPLES: SubclassSample[] = [
  { name: 'Marisa', classId: 'druid', subclassId: 'circle-of-the-sea', speciesId: 'human', backgroundId: 'sailor', boosts: { wis: 2, con: 1 }, prepared: ['spell-healing-word', 'spell-entangle', 'spell-spike-growth', 'spell-call-lightning'] },
  { name: 'Astra', classId: 'druid', subclassId: 'circle-of-the-stars', speciesId: 'halfling', backgroundId: 'sage', boosts: { wis: 2, con: 1 }, prepared: ['spell-healing-word', 'spell-cure-wounds', 'spell-faerie-fire', 'spell-moonbeam'] },
  {
    name: 'Captain Vey',
    classId: 'fighter',
    subclassId: 'battle-master',
    speciesId: 'human',
    backgroundId: 'soldier',
    boosts: { str: 2, con: 1 },
    maneuvers: ['trip-attack', 'riposte', 'precision-attack', 'goading-attack', 'rally', 'commanders-strike', 'parry', 'tactical-assessment', 'ambush'].map(maneuver),
  },
  {
    name: 'Sir Corwin',
    classId: 'fighter',
    subclassId: 'eldritch-knight',
    speciesId: 'human',
    backgroundId: 'soldier',
    boosts: { str: 2, int: 1 },
    cantrips: ['spell-shocking-grasp', 'spell-fire-bolt'],
    prepared: ['spell-shield', 'spell-sleep', 'spell-detect-magic', 'spell-misty-step', 'spell-hold-person', 'spell-haste'],
  },
  { name: 'Kestrel', classId: 'fighter', subclassId: 'psi-warrior', speciesId: 'human', backgroundId: 'soldier', boosts: { str: 2, int: 1 } },
  { name: 'Umbra', classId: 'monk', subclassId: 'warrior-of-shadow', speciesId: 'human', backgroundId: 'criminal', boosts: { dex: 2, con: 1 } },
  { name: 'Sister Hale', classId: 'monk', subclassId: 'warrior-of-mercy', speciesId: 'human', backgroundId: 'acolyte', boosts: { dex: 2, wis: 1 } },
  { name: 'Tor', classId: 'monk', subclassId: 'warrior-of-the-elements', speciesId: 'dwarf', backgroundId: 'acolyte', boosts: { dex: 2, wis: 1 } },
];

/** Maneuvers known at a Fighter level (Combat Superiority). */
const maneuverCount = (level: number) => (level >= 15 ? 9 : level >= 10 ? 7 : level >= 7 ? 5 : 3);

export function subclassSample(data: RulesData, s: SubclassSample, level: number, override: Partial<SubclassSample> = {}, id?: string): CharacterRecord {
  const x = { ...s, ...override };
  const ctx = { rules: data.rules, cards: data.cards };
  const allowed = (ids?: string[]) =>
    (ids ?? []).filter((c) => {
      const lvl = earliestLevel(c, x.classId, x.subclassId, ctx);
      return typeof lvl === 'number' && lvl <= level;
    });
  const base = emptyDraft();
  const maneuvers = (x.maneuvers ?? []).slice(0, maneuverCount(level));
  return buildRecord(
    data,
    {
      ...base,
      name: x.name,
      classId: x.classId,
      level,
      subclassId: x.subclassId,
      speciesId: x.speciesId,
      backgroundId: x.backgroundId,
      choices: {
        ...base.choices,
        abilityBoosts: { mode: 'two-one', bonuses: x.boosts },
        classOptions: maneuvers.length ? { 'feature-battle-master-combat-superiority': maneuvers } : {},
      },
      spells: { ...base.spells, cantrips: allowed(x.cantrips), prepared: allowed(x.prepared) },
    },
    { id: id ?? `${x.subclassId}${level}`, now: new Date('2026-12-21T10:00:00.000Z') },
  );
}
