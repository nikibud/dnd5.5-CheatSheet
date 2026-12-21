// Hand-made configuration for the rules data build: how the source datasets line up, which
// source errors we know about, which sections become their own cards, and the 2014 fallback.
// Every entry is checked by the build: a fix or exception that no longer applies fails it.

import type { ClassId } from '../../src/data/cardSchema.ts';

/** 5e-bits feature index → Open5e ClassFeature pk, where the slug of the name doesn't match. */
export const O5E_FEATURE_ALIASES: Record<string, string> = {
  'barbarian-improved-brutal-strike-1': 'srd-2024_barbarian_improved-brutal-strike',
  'barbarian-improved-brutal-strike-2': 'srd-2024_barbarian_improved-brutal-strike-enhanced',
  'cleric-subclass': 'srd-2024_cleric_cleric-subclasses',
};

/**
 * Feature levels where Open5e's ClassFeatureItem rows disagree with 5e-bits. We use the 5e-bits
 * levels, which match the SRD 5.2.1 class tables; each entry gives the Open5e levels we ignore.
 * Subclass placeholder features ("Barbarian Subclass") are handled separately.
 */
export const O5E_LEVEL_ERRORS: Record<string, { o5e: number[]; why: string }> = {
  'bard-subclass': { o5e: [], why: 'Open5e has no level rows for the Bard Subclass feature (SRD 5.2.1: level 3)' },
  'bard-expertise': { o5e: [2], why: 'SRD 5.2.1 Bard table: Expertise at 2 and 9' },
  'monk-deflect-attacks': { o5e: [], why: 'SRD 5.2.1 Monk table: Deflect Attacks at 3' },
  'monk-stunning-strike': { o5e: [3, 5], why: 'SRD 5.2.1 Monk table: Stunning Strike at 5 only' },
  'sorcerer-metamagic': { o5e: [2, 10], why: 'SRD 5.2.1 Sorcerer table: Metamagic at 2, 10 and 17' },
  'draconic-sorcery-dragon-companion': { o5e: [19], why: 'SRD 5.2.1 Draconic Sorcery: Dragon Companion is a level 18 feature' },
};

/**
 * Features/feats whose text differs between the sources (checked on the whole text, not just the
 * start). "bits" = Open5e is wrong (truncated or swapped), use the 5e-bits text; "o5e" = the
 * difference is fine, keep the Open5e text.
 */
export const TEXT_SOURCE: Record<string, { use: 'bits' | 'o5e'; why: string }> = {
  'fighter-indomitable': { use: 'bits', why: 'Open5e drops the "twice at 13, three times at 17" paragraph' },
  'champion-remarkable-athlete': { use: 'bits', why: 'Open5e drops the second paragraph (move after a Critical Hit)' },
  'land-natures-ward': { use: 'bits', why: "Open5e has Nature's Sanctuary's text here" },
  'land-natures-sanctuary': { use: 'bits', why: "Open5e repeats Natural Recovery's text here" },
  'feat boon-of-irresistible-offense': { use: 'bits', why: 'Open5e says "one ability score of your choice"; SRD 5.2.1 says Strength or Dexterity' },
  'feat boon-of-spell-recall': { use: 'bits', why: 'Open5e says "one ability score of your choice"; SRD 5.2.1 says Intelligence, Wisdom, or Charisma' },
  'feat magic-initiate': { use: 'bits', why: 'Open5e calls the second benefit "Level One Spell"; SRD 5.2.1 says "Level 1 Spell"' },
  'ranger-subclass': { use: 'o5e', why: 'Open5e keeps the sentence naming the Hunter subclass' },
  'rogue-subclass': { use: 'o5e', why: 'Open5e keeps the sentence naming the Thief subclass' },
  'wizard-spellcasting': { use: 'o5e', why: 'Open5e also has the "Expanding and Replacing a Spellbook" sidebar' },
};

/** Exact text fixes for typos and broken formatting in the Open5e text: [pk, find, replace]. */
export const O5E_TEXT_FIXES: [string, string, string][] = [
  [
    'srd-2024_barbarian_rage',
    'While active, your Rage follows the rules below. *Damage Resistance.* ',
    'While active, your Rage follows the rules below.\n\n**Damage Resistance.** ',
  ],
  ['srd-2024_sorcerer_metamagic-options', '\n Subtle Spell\n', '\n### Subtle Spell\n'],
  // SRD 5.2.1 and both sources' level tables give Rogues an extra Ability Score Improvement at 10.
  ['srd-2024_rogue_ability-score-improvement', 'Rogue levels 8, 12, and 16', 'Rogue levels 8, 10, 12, and 16'],
];

/**
 * Run-in sections that become their own cards (so a Bonus Action like Flurry of Blows shows on
 * the Bonus Actions tab). The parent card keeps the full text.
 */
export const SPLITS: { parent: string; heading: string; id: string }[] = [
  { parent: 'feature-monk-monks-focus', heading: 'Flurry of Blows', id: 'feature-monk-flurry-of-blows' },
  { parent: 'feature-monk-monks-focus', heading: 'Patient Defense', id: 'feature-monk-patient-defense' },
  { parent: 'feature-monk-monks-focus', heading: 'Step of the Wind', id: 'feature-monk-step-of-the-wind' },
  { parent: 'feature-cleric-channel-divinity', heading: 'Divine Spark', id: 'feature-cleric-divine-spark' },
  { parent: 'feature-cleric-channel-divinity', heading: 'Turn Undead', id: 'feature-cleric-turn-undead' },
  { parent: 'feature-paladin-channel-divinity', heading: 'Divine Sense', id: 'feature-paladin-divine-sense' },
];

/** Option lists split by "### Name" into one card per option. */
export const OPTION_LISTS: {
  o5e: string;
  parent: string;
  idPrefix: string;
  tag: string;
  expected: number;
  /** Pool card that pays the "Cost: N Sorcery Points" line of each option. */
  costFrom?: string;
}[] = [
  {
    o5e: 'srd-2024_sorcerer_metamagic-options',
    parent: 'feature-sorcerer-metamagic',
    idPrefix: 'feature-sorcerer-metamagic-',
    tag: 'metamagic',
    expected: 10,
    costFrom: 'feature-sorcerer-font-of-magic',
  },
  {
    o5e: 'srd-2024_warlock_eldritch-invocation-options',
    parent: 'feature-warlock-eldritch-invocations',
    idPrefix: 'feature-warlock-invocation-',
    tag: 'eldritch-invocation',
    expected: 28,
  },
];

/**
 * Table columns other than spell slots: 5e-bits class_specific key → resource id/label, and the
 * Open5e column (ClassFeature pk suffix) used to cross-check it. #69: not the Psion, whose table
 * is in data/extra/psion.json.
 */
export const COLUMNS: Record<Exclude<ClassId, 'psion'>, { key: string; id: string; label: string; o5e: string; format?: 'die' | 'dice' }[]> = {
  barbarian: [
    { key: 'rage_count', id: 'rages', label: 'Rages', o5e: 'rages' },
    { key: 'rage_damage_bonus', id: 'rageDamage', label: 'Rage Damage', o5e: 'rage-damage' },
    { key: 'weapon_mastery', id: 'weaponMastery', label: 'Weapon Mastery', o5e: 'weapon-mastery-count' },
  ],
  bard: [{ key: 'bardic_inspiration_die', id: 'bardicDie', label: 'Bardic Die', o5e: 'bardic-die', format: 'die' }],
  cleric: [{ key: 'channel_divinity_charges', id: 'channelDivinity', label: 'Channel Divinity', o5e: 'channel-divinity-uses' }],
  druid: [{ key: 'wild_shape_uses', id: 'wildShape', label: 'Wild Shape', o5e: 'wild-shape-uses' }],
  fighter: [
    { key: 'second_wind_uses', id: 'secondWind', label: 'Second Wind', o5e: 'second-wind-uses' },
    { key: 'weapon_mastery', id: 'weaponMastery', label: 'Weapon Mastery', o5e: 'weapon-mastery-count' },
  ],
  monk: [
    { key: 'martial_arts_die', id: 'martialArts', label: 'Martial Arts', o5e: 'martial-arts-dice', format: 'dice' },
    { key: 'focus_points', id: 'focusPoints', label: 'Focus Points', o5e: 'focus-points' },
    { key: 'unarmored_movement_bonus', id: 'unarmoredMovement', label: 'Unarmored Movement (feet)', o5e: 'unarmored-movement' },
  ],
  paladin: [{ key: 'channel_divinity_charges', id: 'channelDivinity', label: 'Channel Divinity', o5e: 'channel-divinity-uses' }],
  ranger: [{ key: 'favored_enemies', id: 'favoredEnemy', label: 'Favored Enemy', o5e: 'favored-enemy-uses' }],
  rogue: [{ key: 'sneak_attack', id: 'sneakAttack', label: 'Sneak Attack', o5e: 'sneak-attack-column-data' }],
  sorcerer: [{ key: 'sorcery_points', id: 'sorceryPoints', label: 'Sorcery Points', o5e: 'sorcery-points' }],
  warlock: [{ key: 'eldritch_invocations', id: 'invocations', label: 'Invocations', o5e: 'eldritch-invocation-count' }],
  wizard: [],
};

/** Species trait that holds each species' choice (lineage, ancestry, legacy). */
export const SPECIES_CHOICE_TRAIT: Record<string, string> = {
  dragonborn: 'draconic-ancestry',
  elf: 'elven-lineage',
  gnome: 'gnomish-lineage',
  goliath: 'giant-ancestry',
  tiefling: 'fiendish-legacy',
};

/** Features that let a character pick a Fighting Style feat. */
export const FIGHTING_STYLE_FEATURES = [
  'feature-fighter-fighting-style',
  'feature-paladin-fighting-style',
  'feature-ranger-fighting-style',
  'feature-champion-additional-fighting-style',
];

// ---- SRD 5.1 (2014) fallback: only what SRD 5.2.1 has no entry for at all ----

/** 2014 races with no 2024 species. Traits listed are turned into cards. */
export const SPECIES_2014 = ['half-elf', 'half-orc'];

// The 2014 Fighting Styles Dueling and Protection were dropped in #60: PHB 2024 has them, so
// their 2024 versions are our own summaries in data/extra/phb-2024-fighting-styles-and-smites.json.

/** 2014 invocations replaced in 2024 under a different name (left out): 2014 name → 2024 invocation name. */
export const INVOCATIONS_REPLACED: Record<string, string> = {
  'Book of Ancient Secrets': 'Pact of the Tome',
  'Voice of the Chain Master': 'Investment of the Chain Master',
};

/** 2014 Pact Boon features named in invocation prerequisites → 2024 invocation names. */
export const PACT_BOONS_2014: Record<string, string> = {
  'pact-of-the-chain': 'Pact of the Chain',
  'pact-of-the-blade': 'Pact of the Blade',
  'pact-of-the-tome': 'Pact of the Tome',
};
