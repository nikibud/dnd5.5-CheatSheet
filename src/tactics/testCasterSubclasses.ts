// Test fixtures (#75): one sample character of each PHB 2024 Sorcerer, Warlock and Wizard
// subclass (#68) and of the playtest Psion with its Psykinetic subclass (#69), at any level, with
// typical cantrips and prepared spells (only the ones the level allows) and picked options
// (Metamagic, Eldritch Invocations, Psionic Disciplines; only as many as the level allows). Elie
// (Wild Magic) and Barbengal (Githzerai Psykinetic) are the party's characters. Used by
// casterSubclassTips.test.ts and scripts/screenshots-tactics-subclasses-75.mjs (no JSON imports
// here, so Node can load it directly).
import { buildRecord, emptyDraft, type RulesData } from '../character/rules.ts';
import type { CharacterRecord } from '../character/schema.ts';
import type { ClassId } from '../data/cardSchema.ts';
import { earliestLevel } from './validateTactics.ts';

export interface CasterSubclassSample {
  name: string;
  classId: ClassId;
  subclassId: string;
  speciesId: string;
  backgroundId: string;
  boosts: Record<string, number>;
  cantrips: string[];
  prepared: string[];
  /** Picked options of a class feature, best first; cut to the number the level allows. */
  options?: { feature: string; ids: string[]; count: (level: number) => number };
  species?: Record<string, string>;
}

const spells = (...ids: string[]) => ids.map((s) => `spell-${s}`);
const metamagic = (...ids: string[]) => ({
  feature: 'feature-sorcerer-metamagic',
  ids: ids.map((m) => `feature-sorcerer-metamagic-${m}`),
  count: (l: number) => (l >= 17 ? 6 : l >= 10 ? 4 : l >= 2 ? 2 : 0),
});
const invocations = (...ids: string[]) => ({
  feature: 'feature-warlock-eldritch-invocations',
  ids: ids.map((m) => `feature-warlock-invocation-${m}`),
  count: (l: number) => (l >= 18 ? 10 : l >= 15 ? 9 : l >= 12 ? 8 : l >= 9 ? 7 : l >= 7 ? 6 : l >= 5 ? 5 : l >= 2 ? 3 : 1),
});
const disciplines = (...ids: string[]) => ({
  feature: 'feature-psion-psionic-discipline',
  ids: ids.map((m) => `feature-psion-discipline-${m}`),
  count: (l: number) => (l >= 17 ? 6 : l >= 13 ? 5 : l >= 10 ? 4 : l >= 5 ? 3 : l >= 2 ? 2 : 0),
});

const SORCERER_SPELLS = spells('shield', 'mage-armor', 'chromatic-orb', 'sleep', 'hold-person', 'misty-step', 'web', 'fireball', 'counterspell', 'haste', 'banishment');
const WARLOCK_SPELLS = spells('hex', 'hellish-rebuke', 'hold-person', 'misty-step', 'counterspell', 'hypnotic-pattern', 'dimension-door', 'banishment');
const WIZARD_SPELLS = spells('shield', 'mage-armor', 'magic-missile', 'thunderwave', 'detect-magic', 'protection-from-evil-and-good', 'hold-person', 'mind-spike', 'detect-thoughts', 'locate-object', 'phantasmal-force', 'mirror-image', 'disguise-self', 'misty-step', 'fireball', 'counterspell', 'hypnotic-pattern', 'dimension-door');

export const CASTER_SUBCLASS_SAMPLES: CasterSubclassSample[] = [
  {
    name: 'Elie',
    classId: 'sorcerer',
    subclassId: 'wild-magic-sorcery',
    speciesId: 'dragonborn',
    backgroundId: 'farmer',
    boosts: { con: 2, wis: 1 },
    cantrips: spells('fire-bolt', 'sorcerous-burst', 'mind-sliver', 'mage-hand', 'minor-illusion'),
    prepared: SORCERER_SPELLS,
    options: metamagic('careful-spell', 'quickened-spell', 'heightened-spell', 'subtle-spell'),
  },
  {
    name: 'Ysolde',
    classId: 'sorcerer',
    subclassId: 'aberrant-sorcery',
    speciesId: 'tiefling',
    backgroundId: 'sage',
    boosts: { int: 1, con: 2 },
    cantrips: spells('fire-bolt', 'sorcerous-burst', 'mage-hand', 'minor-illusion'),
    prepared: SORCERER_SPELLS,
    options: metamagic('quickened-spell', 'twinned-spell'),
  },
  {
    name: 'Cogsworth',
    classId: 'sorcerer',
    subclassId: 'clockwork-sorcery',
    speciesId: 'gnome',
    backgroundId: 'artisan',
    boosts: { int: 1, con: 2 },
    cantrips: spells('fire-bolt', 'sorcerous-burst', 'mage-hand', 'mending'),
    prepared: SORCERER_SPELLS,
    options: metamagic('careful-spell', 'twinned-spell'),
  },
  {
    name: 'Briar',
    classId: 'warlock',
    subclassId: 'archfey-patron',
    speciesId: 'elf',
    backgroundId: 'entertainer',
    boosts: { cha: 2, dex: 1 },
    cantrips: spells('eldritch-blast', 'minor-illusion'),
    prepared: WARLOCK_SPELLS,
    options: invocations('agonizing-blast', 'pact-of-the-blade', 'repelling-blast', 'devils-sight'),
  },
  {
    name: 'Seraphine',
    classId: 'warlock',
    subclassId: 'celestial-patron',
    speciesId: 'human',
    backgroundId: 'acolyte',
    boosts: { cha: 2, wis: 1 },
    cantrips: spells('eldritch-blast', 'prestidigitation'),
    prepared: WARLOCK_SPELLS,
    options: invocations('agonizing-blast', 'pact-of-the-tome', 'repelling-blast'),
  },
  {
    name: 'Vorn',
    classId: 'warlock',
    subclassId: 'great-old-one-patron',
    speciesId: 'human',
    backgroundId: 'sage',
    boosts: { int: 1, wis: 2 },
    cantrips: spells('eldritch-blast', 'minor-illusion'),
    prepared: WARLOCK_SPELLS,
    options: invocations('agonizing-blast', 'pact-of-the-tome', 'eldritch-mind'),
  },
  { name: 'Aldwin', classId: 'wizard', subclassId: 'abjurer', speciesId: 'dwarf', backgroundId: 'sage', boosts: { int: 2, con: 1 }, cantrips: spells('fire-bolt', 'ray-of-frost', 'shocking-grasp'), prepared: WIZARD_SPELLS },
  { name: 'Cassia', classId: 'wizard', subclassId: 'diviner', speciesId: 'human', backgroundId: 'sage', boosts: { int: 2, wis: 1 }, cantrips: spells('fire-bolt', 'ray-of-frost', 'mage-hand'), prepared: WIZARD_SPELLS },
  { name: 'Mirelle', classId: 'wizard', subclassId: 'illusionist', speciesId: 'gnome', backgroundId: 'sage', boosts: { int: 2, con: 1 }, cantrips: spells('fire-bolt', 'ray-of-frost', 'mage-hand'), prepared: WIZARD_SPELLS },
  {
    name: 'Barbengal',
    classId: 'psion',
    subclassId: 'psykinetic',
    speciesId: 'githzerai',
    backgroundId: 'sage',
    boosts: { int: 2, con: 1 },
    species: { 'species-githzerai-githzerai-psionics': 'int' },
    cantrips: spells('telekinetic-fling', 'mind-sliver', 'message', 'minor-illusion'),
    prepared: spells('sleep', 'command', 'mage-armor', 'detect-magic', 'hold-person', 'tashas-mind-whip', 'hypnotic-pattern', 'intellect-fortress', 'dimension-door', 'raulothims-psychic-lance'),
    options: disciplines('id-insinuation', 'inerrant-aim', 'psionic-backlash', 'destructive-thoughts', 'observant-mind', 'sharpened-mind'),
  },
];

/** Cantrips known by class level (only the count matters here). */
const cantripCount = (classId: ClassId, level: number) =>
  classId === 'warlock' ? (level >= 10 ? 4 : level >= 4 ? 3 : 2) : classId === 'psion' ? (level >= 10 ? 4 : level >= 4 ? 3 : 2) : level >= 10 ? 5 : level >= 4 ? 4 : 3;

export function casterSubclassSample(data: RulesData, s: CasterSubclassSample, level: number, override: Partial<CasterSubclassSample> = {}, id?: string): CharacterRecord {
  const x = { ...s, ...override };
  const ctx = { rules: data.rules, cards: data.cards };
  const allowed = (ids: string[]) =>
    ids.filter((c) => {
      const lvl = earliestLevel(c, x.classId, x.subclassId, ctx);
      return typeof lvl === 'number' && lvl <= level;
    });
  const base = emptyDraft();
  const picked = x.options ? allowed(x.options.ids).slice(0, x.options.count(level)) : [];
  return buildRecord(
    data,
    {
      ...base,
      name: x.name,
      classId: x.classId,
      level,
      subclassId: level >= 3 ? x.subclassId : undefined,
      speciesId: x.speciesId,
      backgroundId: x.backgroundId,
      choices: {
        ...base.choices,
        abilityBoosts: { mode: 'two-one', bonuses: x.boosts },
        species: x.species ?? {},
        classOptions: picked.length ? { [x.options!.feature]: picked } : {},
      },
      spells: { ...base.spells, cantrips: allowed(x.cantrips).slice(0, cantripCount(x.classId, level)), prepared: allowed(x.prepared) },
    },
    { id: id ?? `${x.subclassId}${level}`, now: new Date('2026-12-21T10:00:00.000Z') },
  );
}
