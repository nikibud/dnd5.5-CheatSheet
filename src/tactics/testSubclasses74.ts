// Test fixtures (#74): one sample character of each PHB 2024 Paladin, Ranger and Rogue subclass
// (#67), at any level from 3, with typical prepared spells (only the ones the level allows) and,
// for the Beast Master, the picked Primal Companion. Used by newSubclassTips74.test.ts and
// scripts/screenshots-tactics-subclasses-74.mjs (no JSON imports here, so Node can load it directly).
import { buildRecord, emptyDraft, type RulesData } from '../character/rules.ts';
import type { CharacterRecord } from '../character/schema.ts';
import type { ClassId } from '../data/cardSchema.ts';
import { earliestLevel } from './validateTactics.ts';

export interface SubclassSample74 {
  name: string;
  classId: ClassId;
  subclassId: string;
  speciesId: string;
  backgroundId: string;
  boosts: Record<string, number>;
  prepared?: string[];
  cantrips?: string[];
  /** Picked options by the feature that offers them (Primal Companion). */
  options?: Record<string, string[]>;
}

export const COMPANION = 'feature-beast-master-primal-companion';
export const beastOf = (kind: 'land' | 'sea' | 'sky') => `feature-beast-master-beast-of-the-${kind}`;

const paladinSpells = ['spell-bless', 'spell-shield-of-faith', 'spell-cure-wounds', 'spell-aid'];
const rangerSpells = ['spell-cure-wounds', 'spell-goodberry', 'spell-ensnaring-strike', 'spell-pass-without-trace', 'spell-spike-growth'];

export const SUBCLASS_SAMPLES_74: SubclassSample74[] = [
  { name: 'Aurelia', classId: 'paladin', subclassId: 'oath-of-glory', speciesId: 'human', backgroundId: 'soldier', boosts: { str: 2, cha: 1 }, prepared: paladinSpells },
  { name: 'Thorn', classId: 'paladin', subclassId: 'oath-of-the-ancients', speciesId: 'halfling', backgroundId: 'acolyte', boosts: { str: 2, cha: 1 }, prepared: paladinSpells },
  { name: 'Kael', classId: 'paladin', subclassId: 'oath-of-vengeance', speciesId: 'dwarf', backgroundId: 'soldier', boosts: { str: 2, cha: 1 }, prepared: paladinSpells },
  {
    name: 'Bryn',
    classId: 'ranger',
    subclassId: 'beast-master',
    speciesId: 'halfling',
    backgroundId: 'guide',
    boosts: { dex: 2, wis: 1 },
    prepared: rangerSpells,
    options: { [COMPANION]: [beastOf('land')] },
  },
  { name: 'Lirien', classId: 'ranger', subclassId: 'fey-wanderer', speciesId: 'halfling', backgroundId: 'guide', boosts: { dex: 2, wis: 1 }, prepared: rangerSpells },
  { name: 'Dusk', classId: 'ranger', subclassId: 'gloom-stalker', speciesId: 'human', backgroundId: 'guide', boosts: { dex: 2, wis: 1 }, prepared: rangerSpells },
  {
    name: 'Quill',
    classId: 'rogue',
    subclassId: 'arcane-trickster',
    speciesId: 'halfling',
    backgroundId: 'criminal',
    boosts: { dex: 2, int: 1 },
    cantrips: ['spell-minor-illusion', 'spell-mind-sliver'],
    prepared: ['spell-shield', 'spell-sleep', 'spell-find-familiar', 'spell-invisibility', 'spell-mirror-image', 'spell-hypnotic-pattern'],
  },
  { name: 'Vesper', classId: 'rogue', subclassId: 'assassin', speciesId: 'human', backgroundId: 'criminal', boosts: { dex: 2, con: 1 } },
  { name: 'Sable', classId: 'rogue', subclassId: 'soulknife', speciesId: 'human', backgroundId: 'criminal', boosts: { dex: 2, wis: 1 } },
];

export function subclassSample74(data: RulesData, s: SubclassSample74, level: number, override: Partial<SubclassSample74> = {}, id?: string): CharacterRecord {
  const x = { ...s, ...override };
  const ctx = { rules: data.rules, cards: data.cards };
  const allowed = (ids?: string[]) =>
    (ids ?? []).filter((c) => {
      const lvl = earliestLevel(c, x.classId, x.subclassId, ctx);
      return typeof lvl === 'number' && lvl <= level;
    });
  const base = emptyDraft();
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
        classOptions: x.options ?? {},
      },
      spells: { ...base.spells, cantrips: allowed(x.cantrips), prepared: allowed(x.prepared) },
    },
    { id: id ?? `${x.subclassId}${level}`, now: new Date('2026-12-21T10:00:00.000Z') },
  );
}
