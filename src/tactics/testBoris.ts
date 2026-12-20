// Test fixture: Boris, the user's Orc Druid 5 (Circle of the Moon), as exported from the app
// (features, always-prepared Circle spells and his two custom cards). He has no spells of his own
// chosen yet; `withEntangle` prepares Entangle for the "Open with Entangle, then Wild Shape" tip.
import type { CharacterRecord } from '../character/schema.ts';

export function boris(): CharacterRecord {
  return {
    schemaVersion: 1,
    id: 'e5789d88-3f89-4024-9205-7ecceed8e478',
    name: 'Boris',
    nameKey: 'boris',
    createdAt: '2026-12-19T18:46:12.933Z',
    updatedAt: '2026-12-19T18:52:48.423Z',
    rulesVersion: 1,
    classId: 'druid',
    subclassId: 'circle-of-the-moon',
    speciesId: 'orc',
    backgroundId: 'soldier',
    level: 5,
    choices: {
      species: {},
      abilityBoosts: { mode: 'two-one', bonuses: { con: 2, dex: 1 } },
      classOrders: { 'feature-druid-primal-order': 'Warden' },
      classOptions: {},
      speciesFeats: {},
    },
    spells: {
      cantrips: [],
      prepared: [],
      extra: [
        {
          source: 'feature-circle-of-the-moon-spells',
          list: 'druid',
          cantrips: ['spell-starry-wisp'],
          spells: ['spell-cure-wounds', 'spell-moonbeam', 'spell-conjure-animals'],
        },
      ],
    },
    features: [
      'feature-druid-druidic',
      'feature-druid-primal-order',
      'feature-druid-spellcasting',
      'feature-druid-wild-shape',
      'feature-druid-wild-companion',
      'feature-druid-subclass',
      'feature-circle-of-the-moon-circle-forms',
      'feature-circle-of-the-moon-spells',
      'feature-druid-ability-score-improvement',
      'feature-druid-wild-resurgence',
      'species-orc-adrenaline-rush',
      'species-orc-darkvision',
      'species-orc-relentless-endurance',
      'background-soldier',
      'feat-savage-attacker',
    ],
    pin: null,
    resources: {},
    levelHistory: [{ level: 5, at: '2026-12-19T18:52:48.423Z', gained: [] }],
    inventory: [],
    customCards: [
      {
        id: 'custom-boris-wild-shape-forms',
        category: 'other',
        name: 'Known Wild Shape forms',
        type: 'passive',
        actionCost: 'none',
        concentration: false,
        classes: [],
        level: 2,
        summary: 'Brown Bear (CR 1), Giant Spider (CR 1), Giant Toad (CR 1), Spider (CR 0). You know 6 forms at level 5: 2 more to pick.',
        fullText: 'Known forms: Brown Bear, Giant Spider, Giant Toad, Spider.',
        source: 'Custom',
        tags: [],
      },
      {
        id: 'custom-feat-war-caster',
        category: 'feat',
        name: 'War Caster',
        type: 'passive',
        actionCost: 'none',
        concentration: false,
        classes: [],
        level: 4,
        summary: 'Advantage on Con saves to keep Concentration. Cast a one-target spell instead of an Opportunity Attack.',
        fullText: 'General feat (level 4+, needs Spellcasting).',
        source: 'Custom',
        tags: [],
      },
    ],
  };
}

/** Boris with Entangle prepared (one of his 9 prepared Druid spells at level 5). */
export function borisWithEntangle(): CharacterRecord {
  const b = boris();
  return { ...b, spells: { ...b.spells, prepared: ['spell-entangle'] } };
}
