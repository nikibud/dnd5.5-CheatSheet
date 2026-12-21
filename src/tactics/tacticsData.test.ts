// Data tests for the combat tips (#49): the committed files are valid (every named card exists,
// fits the class and level), and every class/subclass with tips has enough of them.
import { describe, expect, it } from 'vitest';
import { data, rules } from '../character/testData.ts';
import { TIP_GROUPS, namedCards, type TacticsFile } from './tacticsSchema.ts';
import { earliestLevel, sentenceCount, tipsPerGroup, validateTacticsFile } from './validateTactics.ts';

const files = Object.values(import.meta.glob<TacticsFile>('../../data/tactics/*.json', { eager: true, import: 'default' }));
const ctx = { rules, cards: data.cards };
const druid = files.find((f) => f.classId === 'druid')!;

/**
 * Classes and subclasses that must have tips. #52 (martial classes) and #53 (casters) add theirs;
 * the end goal is every class and subclass in rules.json.
 */
const REQUIRED: { classId: string; subclass?: string }[] = [{ classId: 'druid' }, { classId: 'druid', subclass: 'circle-of-the-moon' }];
// Martial classes and their subclasses (#52).
REQUIRED.push(
  { classId: 'barbarian' },
  { classId: 'barbarian', subclass: 'path-of-the-berserker' },
  { classId: 'fighter' },
  { classId: 'fighter', subclass: 'champion' },
  { classId: 'monk' },
  { classId: 'monk', subclass: 'warrior-of-the-open-hand' },
  { classId: 'rogue' },
  { classId: 'rogue', subclass: 'thief' },
  { classId: 'paladin' },
  { classId: 'paladin', subclass: 'oath-of-devotion' },
  { classId: 'ranger' },
  { classId: 'ranger', subclass: 'hunter' },
);
// #53: the caster classes and their subclasses, plus Circle of the Land.
REQUIRED.push(
  { classId: 'druid', subclass: 'circle-of-the-land' },
  { classId: 'bard' },
  { classId: 'bard', subclass: 'college-of-lore' },
  { classId: 'cleric' },
  { classId: 'cleric', subclass: 'life-domain' },
  { classId: 'sorcerer' },
  { classId: 'sorcerer', subclass: 'draconic-sorcery' },
  { classId: 'warlock' },
  { classId: 'warlock', subclass: 'fiend-patron' },
  { classId: 'wizard' },
  { classId: 'wizard', subclass: 'evoker' },
);
// #73: the PHB 2024 Druid, Fighter and Monk subclasses (#66).
REQUIRED.push(
  { classId: 'druid', subclass: 'circle-of-the-sea' },
  { classId: 'druid', subclass: 'circle-of-the-stars' },
  { classId: 'fighter', subclass: 'battle-master' },
  { classId: 'fighter', subclass: 'eldritch-knight' },
  { classId: 'fighter', subclass: 'psi-warrior' },
  { classId: 'monk', subclass: 'warrior-of-mercy' },
  { classId: 'monk', subclass: 'warrior-of-shadow' },
  { classId: 'monk', subclass: 'warrior-of-the-elements' },
);
// #74: the PHB 2024 Paladin, Ranger and Rogue subclasses (#67).
REQUIRED.push(
  { classId: 'paladin', subclass: 'oath-of-glory' },
  { classId: 'paladin', subclass: 'oath-of-the-ancients' },
  { classId: 'paladin', subclass: 'oath-of-vengeance' },
  { classId: 'ranger', subclass: 'beast-master' },
  { classId: 'ranger', subclass: 'fey-wanderer' },
  { classId: 'ranger', subclass: 'gloom-stalker' },
  { classId: 'rogue', subclass: 'arcane-trickster' },
  { classId: 'rogue', subclass: 'assassin' },
  { classId: 'rogue', subclass: 'soulknife' },
);

// #72: the PHB 2024 Barbarian, Bard and Cleric subclasses (#65).
REQUIRED.push(
  { classId: 'barbarian', subclass: 'path-of-the-wild-heart' },
  { classId: 'barbarian', subclass: 'path-of-the-world-tree' },
  { classId: 'barbarian', subclass: 'path-of-the-zealot' },
  { classId: 'bard', subclass: 'college-of-dance' },
  { classId: 'bard', subclass: 'college-of-glamour' },
  { classId: 'bard', subclass: 'college-of-valor' },
  { classId: 'cleric', subclass: 'light-domain' },
  { classId: 'cleric', subclass: 'trickery-domain' },
  { classId: 'cleric', subclass: 'war-domain' },
);

// #75: the PHB 2024 Sorcerer, Warlock and Wizard subclasses (#68), and the playtest Psion (#69).
REQUIRED.push(
  { classId: 'sorcerer', subclass: 'aberrant-sorcery' },
  { classId: 'sorcerer', subclass: 'clockwork-sorcery' },
  { classId: 'sorcerer', subclass: 'wild-magic-sorcery' },
  { classId: 'warlock', subclass: 'archfey-patron' },
  { classId: 'warlock', subclass: 'celestial-patron' },
  { classId: 'warlock', subclass: 'great-old-one-patron' },
  { classId: 'wizard', subclass: 'abjurer' },
  { classId: 'wizard', subclass: 'diviner' },
  { classId: 'wizard', subclass: 'illusionist' },
  { classId: 'psion' },
  { classId: 'psion', subclass: 'psykinetic' },
);
const MIN_PER_GROUP = 2;

describe('tips data', () => {
  it('every file is valid: format, unique ids, card ids exist and fit the class and level', () => {
    expect(files.length).toBeGreaterThan(0);
    const seen = new Set<string>();
    for (const f of files) expect(validateTacticsFile(f, ctx, seen), f.classId).toEqual([]);
  });

  it('every card id named in the tips exists', () => {
    const missing = files.flatMap((f) => f.tips.flatMap((t) => [...namedCards(t.text), ...(t.requires ?? [])].filter((id) => !data.cards.has(id)).map((id) => `${t.id} → ${id}`)));
    expect(missing).toEqual([]);
  });

  it('one file per class, named after it', () => {
    const paths = Object.keys(import.meta.glob('../../data/tactics/*.json'));
    expect(paths.map((p) => p.split('/').pop())).toEqual(files.map((f) => `${f.classId}.json`));
  });

  it(`Druid and Circle of the Moon have at least ${MIN_PER_GROUP} tips per group from level 1 (and every class/subclass with tips)`, () => {
    const targets = [...REQUIRED];
    for (const f of files) {
      targets.push({ classId: f.classId });
      for (const s of new Set(f.tips.map((t) => t.subclass).filter((s): s is string => !!s))) targets.push({ classId: f.classId, subclass: s });
    }
    for (const t of targets) {
      const f = files.find((x) => x.classId === t.classId);
      expect(f, `${t.classId} has no tips file`).toBeTruthy();
      const cls = rules.classes.find((c) => c.id === t.classId)!;
      // Class tips: already at level 1. Subclass tips: at the level the subclass is chosen.
      const level = t.subclass ? cls.subclassLevel : 1;
      const counts = tipsPerGroup(f!, { subclass: t.subclass, level, subclassOnly: !!t.subclass });
      for (const g of TIP_GROUPS) expect(counts[g], `${t.subclass ?? t.classId} · ${g} at level ${level}`).toBeGreaterThanOrEqual(MIN_PER_GROUP);
    }
  });

  it('Druid tips cover levels 1 to 14 (Lunar Form) at least once each tier', () => {
    const levels = new Set(druid.tips.map((t) => t.minLevel));
    for (const l of [1, 2, 3, 5, 6, 7, 9, 10, 14]) expect(levels.has(l), `a tip unlocking at level ${l}`).toBe(true);
  });
});

describe('tips validation', () => {
  const base = { schemaVersion: 1, classId: 'druid' } as const;
  const one = (tip: Record<string, unknown>) =>
    validateTacticsFile({ ...base, tips: [{ id: 't', group: 'opening', minLevel: 5, summary: 'Do a thing', text: 'Ok.', fallbackSummary: 'Do a thing', fallback: 'A spell that does things.', ...tip }] }, ctx);

  it('accepts a good tip', () => {
    expect(one({ text: 'Open with {spell-entangle}.' })).toEqual([]);
  });

  it('rejects unknown cards, 2014 cards, cards of another class and missing fields', () => {
    expect(one({ text: 'Use {spell-nope}.' })).toEqual(['t: unknown card "spell-nope"']);
    expect(one({ text: 'Use {species-half-elf-darkvision-2014}.' })).toEqual(['t: "species-half-elf-darkvision-2014" is a 2014 card; name the 2024 one']);
    expect(one({ text: 'Cast {spell-fireball}.' })).toEqual(['t: "spell-fireball" is not on the Druid spell list']);
    expect(one({ text: 'Rage {feature-barbarian-rage}.' })).toEqual(['t: "feature-barbarian-rage" is not a Druid feature']);
    expect(one({ fallback: undefined })).toEqual(['t: missing "fallback"']);
    expect(one({ group: 'later' })[0]).toMatch(/"group" must be one of/);
  });

  it('rejects a tip that unlocks before its cards can be had', () => {
    expect(one({ minLevel: 1, text: 'Use {feature-druid-wild-shape}.' })).toEqual(['t: "minLevel" 1 is too low: "feature-druid-wild-shape" needs level 2']);
    expect(one({ minLevel: 4, text: 'Cast {spell-call-lightning}.' })).toEqual(['t: "minLevel" 4 is too low: "spell-call-lightning" needs level 5']);
    expect(one({ text: 'Use {feature-circle-of-the-moon-circle-forms}.' })).toEqual([
      't: "feature-circle-of-the-moon-circle-forms" is a Circle of the Moon feature; give the tip "subclass": "circle-of-the-moon"',
    ]);
    expect(one({ subclass: 'circle-of-the-moon', minLevel: 2, text: 'Hi.' })).toEqual(['t: "minLevel" 2 is below the subclass level 3']);
    expect(one({ subclass: 'path-of-the-berserker' })[0]).toMatch(/is not a druid subclass/);
  });

  it('Circle spells count from the subclass level, before the class could prepare them', () => {
    // Conjure Animals is a level 3 spell (Druid level 5) and always prepared by Moon from level 5.
    expect(earliestLevel('spell-moonbeam', 'druid', 'circle-of-the-moon', ctx)).toBe(3);
    expect(earliestLevel('spell-fount-of-moonlight', 'druid', 'circle-of-the-moon', ctx)).toBe(7);
    expect(earliestLevel('spell-fount-of-moonlight', 'druid', undefined, ctx)).toBe(7);
  });

  it('picked options (Invocations, Metamagic) count from the later of their feature and their own level', () => {
    expect(earliestLevel('feature-warlock-invocation-pact-of-the-blade', 'warlock', undefined, ctx)).toBe(1);
    expect(earliestLevel('feature-warlock-invocation-agonizing-blast', 'warlock', undefined, ctx)).toBe(2);
    expect(earliestLevel('feature-warlock-invocation-thirsting-blade', 'warlock', undefined, ctx)).toBe(5);
    expect(earliestLevel('feature-sorcerer-metamagic-quickened-spell', 'sorcerer', undefined, ctx)).toBe(2);
    expect(earliestLevel('feature-sorcerer-metamagic-quickened-spell', 'wizard', undefined, ctx)).toMatch(/not a Wizard feature/);
  });

  it('maneuvers count from the Battle Master feature that offers them (#73)', () => {
    expect(earliestLevel('feature-battle-master-maneuver-trip-attack', 'fighter', 'battle-master', ctx)).toBe(3);
    expect(earliestLevel('feature-battle-master-maneuver-trip-attack', 'fighter', 'champion', ctx)).toMatch(/not a Fighter feature/);
  });

  it('Eldritch Knight spells count from the subclass spell table (#73)', () => {
    expect(earliestLevel('spell-shield', 'fighter', 'eldritch-knight', ctx)).toBe(3);
    expect(earliestLevel('spell-shocking-grasp', 'fighter', 'eldritch-knight', ctx)).toBe(3);
    expect(earliestLevel('spell-misty-step', 'fighter', 'eldritch-knight', ctx)).toBe(7);
    expect(earliestLevel('spell-haste', 'fighter', 'eldritch-knight', ctx)).toBe(13);
    expect(earliestLevel('spell-cure-wounds', 'fighter', 'eldritch-knight', ctx)).toMatch(/not on the Fighter spell list/);
    expect(earliestLevel('spell-shield', 'fighter', 'champion', ctx)).toMatch(/not on the Fighter spell list/);
  });

  it('keeps tips short: at most two sentences and no cards in the fallback', () => {
    expect(sentenceCount('One. Two! Three?')).toBe(3);
    expect(sentenceCount('CR 1 at level 3 (and so on). Swap it.')).toBe(2);
    expect(one({ text: 'One. Two. Three.' })).toEqual(['t: "text" has 3 sentences; keep it to 2']);
    expect(one({ fallback: 'Use {spell-entangle}.' })).toEqual(['t: "fallback" must not name cards: name a type of card instead']);
    expect(one({ text: 'Broken {spell-entangle.' })).toEqual(['t: "text" has a broken {card-id} token']);
  });

  it('needs a short summary phrase for the tip and for its fallback', () => {
    expect(one({ summary: undefined })).toEqual(['t: missing "summary"']);
    expect(one({ fallbackSummary: '  ' })).toEqual(['t: missing "fallbackSummary"']);
    expect(one({ summary: 'Entangle the whole group, then Wild Shape' })).toEqual([
      't: "summary" is 41 characters; keep it to 40',
      't: "summary" is 7 words; keep it to 6',
    ]);
    expect(one({ summary: 'Use {spell-entangle}' })[0]).toMatch(/"summary" must not use \{card-id\} tokens/);
    expect(one({ summary: 'Hold them.' })).toEqual(['t: "summary" is a short phrase: drop the final full stop']);
    // Plain card names are fine in the tip's summary (the tip only shows when the character has them)…
    expect(one({ summary: 'Entangle, then Wild Shape', text: 'Open with {spell-entangle}.' })).toEqual([]);
    // …but not in the fallback's, which is shown to characters without those cards.
    expect(one({ text: 'Open with {spell-entangle}.', fallbackSummary: 'Something like entangle' })).toEqual([
      't: "fallbackSummary" names "Entangle": name a type of card instead',
    ]);
  });

  it('rejects duplicate ids across files and unknown fields', () => {
    const seen = new Set(['t']);
    expect(validateTacticsFile({ ...base, tips: [{ id: 't', group: 'opening', minLevel: 1, summary: 'a', text: 'a', fallbackSummary: 'b', fallback: 'b' }] }, ctx, seen)).toEqual(['t: duplicate id']);
    expect(one({ cards: ['spell-entangle'] })).toEqual(['t: unknown field "cards"']);
  });
});
