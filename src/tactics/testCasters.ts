// Test fixtures (#53): one level 5 sample character of each caster class with its SRD subclass,
// picking the spells and options a typical player would. Used by casterTips.test.ts and by
// scripts/screenshots-tactics-casters.mjs (no JSON imports here, so Node can load it directly).
// The Circle of the Land sample is druid5Draft in src/character/testCharacters.ts.
import { buildRecord, emptyDraft, type Draft, type RulesData } from '../character/rules.ts';
import type { CharacterRecord } from '../character/schema.ts';

type Over = Pick<Draft, 'name' | 'classId' | 'subclassId' | 'speciesId' | 'backgroundId' | 'spells'> & {
  boosts: Record<string, number>;
  choices?: Partial<Draft['choices']>;
};

function draft(o: Over, level = 5): Draft {
  const base = emptyDraft();
  return {
    ...base,
    name: o.name,
    classId: o.classId,
    subclassId: level >= 3 ? o.subclassId : undefined,
    level,
    speciesId: o.speciesId,
    backgroundId: o.backgroundId,
    choices: { ...base.choices, abilityBoosts: { mode: 'two-one', bonuses: o.boosts }, ...o.choices },
    spells: o.spells,
  };
}

const asi = (cls: string) => ({ [`feature-${cls}-ability-score-improvement@4`]: ['feat-ability-score-improvement'] });

export const CASTER_DRAFTS: Record<string, (level?: number) => Draft> = {
  bard: (level) =>
    draft(
      {
        name: 'Lyra Quill',
        classId: 'bard',
        subclassId: 'college-of-lore',
        speciesId: 'halfling',
        backgroundId: 'criminal',
        boosts: { cha: 2, dex: 1 },
        choices: { classOptions: asi('bard') },
        spells: {
          cantrips: ['spell-vicious-mockery', 'spell-minor-illusion', 'spell-starry-wisp'],
          prepared: [
            'spell-healing-word',
            'spell-faerie-fire',
            'spell-dissonant-whispers',
            'spell-charm-person',
            'spell-detect-magic',
            'spell-hold-person',
            'spell-heat-metal',
            'spell-silence',
            'spell-hypnotic-pattern',
          ],
          extra: [],
        },
      },
      level,
    ),
  cleric: (level) =>
    draft(
      {
        name: 'Brother Aldric',
        classId: 'cleric',
        subclassId: 'life-domain',
        speciesId: 'dwarf',
        backgroundId: 'acolyte',
        boosts: { wis: 2, con: 1 },
        choices: { classOrders: { 'feature-cleric-divine-order': 'Protector' }, classOptions: asi('cleric') },
        spells: {
          cantrips: ['spell-sacred-flame', 'spell-guidance', 'spell-spare-the-dying', 'spell-light'],
          prepared: [
            'spell-bless',
            'spell-cure-wounds',
            'spell-healing-word',
            'spell-guiding-bolt',
            'spell-sanctuary',
            'spell-aid',
            'spell-spiritual-weapon',
            'spell-spirit-guardians',
            'spell-revivify',
          ],
          extra: [],
        },
      },
      level,
    ),
  sorcerer: (level) =>
    draft(
      {
        name: 'Ember Vane',
        classId: 'sorcerer',
        subclassId: 'draconic-sorcery',
        speciesId: 'dragonborn',
        backgroundId: 'sage',
        boosts: { cha: 2, con: 1 },
        choices: {
          classOptions: {
            ...asi('sorcerer'),
            'feature-sorcerer-metamagic': ['feature-sorcerer-metamagic-quickened-spell', 'feature-sorcerer-metamagic-twinned-spell'],
          },
        },
        spells: {
          cantrips: ['spell-fire-bolt', 'spell-sorcerous-burst', 'spell-shocking-grasp', 'spell-mage-hand', 'spell-prestidigitation'],
          prepared: [
            'spell-shield',
            'spell-burning-hands',
            'spell-chromatic-orb',
            'spell-sleep',
            'spell-misty-step',
            'spell-dragons-breath',
            'spell-hold-person',
            'spell-fireball',
            'spell-counterspell',
          ],
          extra: [],
        },
      },
      level,
    ),
  warlock: (level) =>
    draft(
      {
        name: 'Vex Morrow',
        classId: 'warlock',
        subclassId: 'fiend-patron',
        speciesId: 'tiefling',
        backgroundId: 'criminal',
        boosts: { cha: 2, con: 1 },
        choices: {
          classOptions: {
            ...asi('warlock'),
            'feature-warlock-eldritch-invocations': [
              'feature-warlock-invocation-pact-of-the-tome',
              'feature-warlock-invocation-agonizing-blast',
              'feature-warlock-invocation-repelling-blast',
              'feature-warlock-invocation-devils-sight',
              'feature-warlock-invocation-eldritch-mind',
            ],
          },
        },
        spells: {
          cantrips: ['spell-eldritch-blast', 'spell-prestidigitation', 'spell-minor-illusion'],
          prepared: ['spell-hex', 'spell-hellish-rebuke', 'spell-darkness', 'spell-misty-step', 'spell-hold-person', 'spell-counterspell'],
          extra: [],
        },
      },
      level,
    ),
  wizard: (level) =>
    draft(
      {
        name: 'Ostrin Vale',
        classId: 'wizard',
        subclassId: 'evoker',
        speciesId: 'gnome',
        backgroundId: 'sage',
        boosts: { int: 2, con: 1 },
        choices: { classOptions: asi('wizard') },
        spells: {
          cantrips: ['spell-fire-bolt', 'spell-ray-of-frost', 'spell-shocking-grasp', 'spell-mage-hand'],
          prepared: [
            'spell-shield',
            'spell-magic-missile',
            'spell-mage-armor',
            'spell-sleep',
            'spell-misty-step',
            'spell-shatter',
            'spell-web',
            'spell-fireball',
            'spell-counterspell',
          ],
          extra: [],
        },
      },
      level,
    ),
};

export const casterRecord = (data: RulesData, classId: string, level = 5, id = `${classId}${level}`): CharacterRecord =>
  buildRecord(data, CASTER_DRAFTS[classId](level), { id, now: new Date('2026-12-20T10:00:00.000Z') });
