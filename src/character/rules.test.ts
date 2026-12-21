import { describe, expect, it } from 'vitest';
import { data, rules } from './testData.ts';
import {
  assembleFeatures,
  buildRecord,
  casting,
  emptyDraft,
  extraSpellSources,
  masteryCardIds,
  masteryCount,
  masteryWeapons,
  optionGroups,
  spellOptions,
  stepProblems,
  stepsFor,
  tableNumbers,
  unmetPrerequisite,
  type Draft,
} from './rules.ts';
import { applyLevelUp, levelUpDraft } from './levelUp.ts';
import { usesMax } from '../data/rules.ts';

const draft = (over: Partial<Draft>): Draft => ({ ...emptyDraft(), name: 'Test', ...over });

describe('feature assembly', () => {
  it('level 3 Druid gets Wild Shape, Wild Companion and the subclass cards', () => {
    const ids = assembleFeatures(data, draft({ classId: 'druid', level: 3, subclassId: 'circle-of-the-land' }));
    expect(ids).toContain('feature-druid-wild-shape');
    expect(ids).toContain('feature-druid-wild-companion');
    expect(ids).toContain('feature-druid-subclass');
    expect(ids).toContain('feature-circle-of-the-land-spells');
    expect(ids).toContain('feature-circle-of-the-land-lands-aid');
    expect(ids).not.toContain('feature-circle-of-the-land-natural-recovery'); // level 6
    expect(ids).not.toContain('feature-druid-wild-resurgence'); // level 5
  });

  it('a level 2 Druid does not get subclass cards even if one was picked earlier', () => {
    const ids = assembleFeatures(data, draft({ classId: 'druid', level: 2, subclassId: 'circle-of-the-land' }));
    expect(ids).toContain('feature-druid-wild-shape');
    expect(ids.some((id) => id.startsWith('feature-circle-of-the-land'))).toBe(false);
  });

  it('level 2 Monk gets Focus Points (2) and its Focus features', () => {
    const ids = assembleFeatures(data, draft({ classId: 'monk', level: 2 }));
    for (const id of ['feature-monk-monks-focus', 'feature-monk-flurry-of-blows', 'feature-monk-patient-defense', 'feature-monk-step-of-the-wind'])
      expect(ids).toContain(id);
    const focus = data.cards.get('feature-monk-monks-focus')!;
    expect(usesMax(focus.uses!, { level: 2 })).toBe(2);
    expect(tableNumbers(rules, 'monk', 2)).toContainEqual({ label: 'Focus Points', value: '2' });
  });

  it('adds species traits, background card and origin feat', () => {
    const ids = assembleFeatures(data, draft({ classId: 'fighter', level: 1, speciesId: 'elf', backgroundId: 'soldier' }));
    expect(ids).toContain('species-elf-elven-lineage');
    expect(ids).toContain('background-soldier');
    expect(ids).toContain('feat-savage-attacker');
  });

  it('adds chosen options only while the granting feature applies', () => {
    const d = draft({ classId: 'fighter', level: 1, choices: { ...emptyDraft().choices, classOptions: { 'feature-fighter-fighting-style': ['feat-defense'], 'feature-warlock-eldritch-invocations': ['feature-warlock-invocation-armor-of-shadows'] } } });
    const ids = assembleFeatures(data, d);
    expect(ids).toContain('feat-defense');
    expect(ids).not.toContain('feature-warlock-invocation-armor-of-shadows');
  });
});

describe('spell counts (2024 tables)', () => {
  it.each([
    ['wizard', 1, 3, 4, 1],
    ['druid', 3, 2, 6, 2],
    ['sorcerer', 1, 4, 2, 1],
    ['cleric', 5, 4, 9, 3],
    ['paladin', 1, 0, 2, 1],
    ['ranger', 5, 0, 6, 2],
    ['warlock', 1, 2, 2, 1],
    ['warlock', 5, 3, 6, 3],
    ['warlock', 11, 4, 11, 5],
  ] as const)('%s level %i: %i cantrips, %i prepared, up to level %i', (cls, level, c, p, max) => {
    const cast = casting(rules, cls, level)!;
    expect([cast.cantrips, cast.prepared, cast.maxSpellLevel]).toEqual([c, p, max]);
  });

  it('non-casters have no spellcasting', () => {
    expect(casting(rules, 'monk', 5)).toBeUndefined();
  });

  it('Magician / Thaumaturge add a cantrip', () => {
    const choices = { ...emptyDraft().choices, classOrders: { 'feature-druid-primal-order': 'Magician' } };
    expect(casting(rules, 'druid', 1, choices)!.cantrips).toBe(3);
    const cleric = { ...emptyDraft().choices, classOrders: { 'feature-cleric-divine-order': 'Thaumaturge' } };
    expect(casting(rules, 'cleric', 1, cleric)!.cantrips).toBe(4);
  });

  it('spell options are only the class list and castable levels; replaced 2014 spells gone', () => {
    const { cantrips, spells } = spellOptions(data.spells, 'druid', 2, false);
    expect(cantrips.length).toBeGreaterThan(0);
    expect([...cantrips, ...spells].every((s) => s.classes.includes('druid'))).toBe(true);
    expect(spells.every((s) => s.level >= 1 && s.level <= 2)).toBe(true);
    expect(spells.some((s) => s.level === 2)).toBe(true);
    expect(spells.map((s) => s.id)).not.toContain('spell-fireball');
    // #60: Feeblemind (now Befuddlement) is gone even with "show 2014"; Branding Smite is the PHB 2024 card.
    expect(spellOptions(data.spells, 'wizard', 9, true).spells.map((s) => s.id)).not.toContain('spell-feeblemind-2014');
    const paladin = spellOptions(data.spells, 'paladin', 2, false).spells.map((s) => s.id);
    expect(paladin).toContain('spell-branding-smite');
    expect(paladin).not.toContain('spell-branding-smite-2014');
  });

  it('spell step requires exact counts', () => {
    const d = draft({ classId: 'wizard', level: 1 });
    expect(stepProblems('spells', data, d, false)).toEqual(['Pick 3 more cantrips.', 'Pick 4 more spells.']);
    d.spells.cantrips = ['spell-fire-bolt', 'spell-light', 'spell-mage-hand'];
    d.spells.prepared = ['spell-magic-missile', 'spell-shield', 'spell-sleep', 'spell-mage-armor'];
    expect(stepProblems('spells', data, d, false)).toEqual([]);
    d.spells.prepared = [...d.spells.prepared, 'spell-detect-magic'];
    expect(stepProblems('spells', data, d, false)).toEqual(['Remove 1 spell.']);
    d.spells.prepared = ['spell-magic-missile', 'spell-shield', 'spell-sleep', 'spell-fireball'];
    expect(stepProblems('spells', data, d, false)[0]).toMatch(/not on your list/);
  });
});

describe('choices', () => {
  it('Warlock invocations: count from the table and prerequisites', () => {
    const d = draft({ classId: 'warlock', level: 2 });
    const g = optionGroups(data, d, false).find((x) => x.feature === 'feature-warlock-eldritch-invocations')!;
    expect(g.count).toBe(3);
    expect(g.options.map((o) => o.id)).not.toContain('feature-warlock-invocation-book-of-ancient-secrets-2014');
    const thirsting = data.cards.get('feature-warlock-invocation-thirsting-blade')!;
    expect(unmetPrerequisite(thirsting, 2, [])).toBe('Needs level 5');
    expect(unmetPrerequisite(thirsting, 5, [])).toBe('Needs Pact of the Blade');
    expect(unmetPrerequisite(thirsting, 5, [data.cards.get('feature-warlock-invocation-pact-of-the-blade')!])).toBeUndefined();
  });

  it('Metamagic 2 at level 2, 4 at level 10; Fighting Style 1', () => {
    const mm = (level: number) => optionGroups(data, draft({ classId: 'sorcerer', level }), false).find((g) => g.feature === 'feature-sorcerer-metamagic')?.count;
    expect([mm(1), mm(2), mm(10), mm(17)]).toEqual([undefined, 2, 4, 6]);
    expect(optionGroups(data, draft({ classId: 'fighter', level: 1 }), false)[0]).toMatchObject({ feature: 'feature-fighter-fighting-style', count: 1 });
  });

  it('background ability boosts must be +2/+1 or +1/+1/+1 from its three abilities', () => {
    const d = draft({ backgroundId: 'sage' });
    expect(stepProblems('background', data, d, false)).toHaveLength(1);
    d.choices.abilityBoosts = { mode: 'two-one', bonuses: { int: 2, wis: 1 } };
    expect(stepProblems('background', data, d, false)).toEqual([]);
    d.choices.abilityBoosts = { mode: 'two-one', bonuses: { int: 2, str: 1 } };
    expect(stepProblems('background', data, d, false)).toHaveLength(1);
    d.choices.abilityBoosts = { mode: 'one-one-one', bonuses: { con: 1, int: 1, wis: 1 } };
    expect(stepProblems('background', data, d, false)).toEqual([]);
  });

  it('Magic Initiate from Acolyte uses the Cleric list; from Human Versatile the player picks', () => {
    const d = draft({ backgroundId: 'acolyte', speciesId: 'human', choices: { ...emptyDraft().choices, speciesFeats: { 'species-human-versatile': 'feat-magic-initiate' } } });
    const src = extraSpellSources(data, d);
    expect(src.map((s) => s.list)).toEqual(['cleric', undefined]);
    expect(stepsFor(data, d, false)).toContain('spells');
  });

  it('steps: subclass only from level 3, spells only for casters', () => {
    expect(stepsFor(data, draft({ classId: 'monk', level: 2, backgroundId: 'soldier' }), false)).toEqual(['name', 'pin', 'species', 'class', 'background', 'review']);
    expect(stepsFor(data, draft({ classId: 'druid', level: 3, backgroundId: 'soldier' }), false)).toEqual(['name', 'pin', 'species', 'class', 'subclass', 'background', 'choices', 'spells', 'review']);
  });
});

describe('buildRecord', () => {
  it('builds a versioned record with reserved fields and drops stale picks', () => {
    const d = draft({ name: '  Elara   Moon ', classId: 'monk', level: 2, speciesId: 'elf', backgroundId: 'soldier', subclassId: 'warrior-of-the-open-hand' });
    d.choices.species = { 'species-elf-elven-lineage': 'Wood Elf' };
    d.spells.cantrips = ['spell-light'];
    const r = buildRecord(data, d, { id: 'abc', now: new Date('2026-12-19T10:00:00Z') });
    expect(r).toMatchObject({ schemaVersion: 1, name: 'Elara Moon', nameKey: 'elara moon', subclassId: null, pin: null, inventory: [], customCards: [], resources: {} });
    expect(r.spells.cantrips).toEqual([]);
    expect(r.features).toContain('feature-monk-monks-focus');
    expect(r.levelHistory).toEqual([{ level: 2, at: '2026-12-19T10:00:00.000Z', gained: r.features }]);
  });
});

describe('Circle of the Moon always-prepared spells', () => {
  const moon = (level: number) =>
    buildRecord(data, draft({ name: 'Boris', classId: 'druid', level, subclassId: 'circle-of-the-moon', speciesId: 'orc', backgroundId: 'soldier' }), {
      id: 'moon',
      now: new Date('2026-12-19T10:00:00Z'),
    });

  it('adds the level 3 and 5 Moon spells as their own group at level 5, apart from prepared spells', () => {
    const r = moon(5);
    expect(r.subclassId).toBe('circle-of-the-moon');
    expect(r.features).toEqual(expect.arrayContaining(['feature-circle-of-the-moon-circle-forms', 'feature-circle-of-the-moon-spells']));
    expect(r.spells.prepared).toEqual([]);
    expect(r.spells.extra).toEqual([
      {
        source: 'feature-circle-of-the-moon-spells',
        list: 'druid',
        cantrips: ['spell-starry-wisp'],
        spells: ['spell-cure-wounds', 'spell-moonbeam', 'spell-conjure-animals'],
      },
    ]);
  });

  it('has none before level 3, and a Level Up to 7 adds Fount of Moonlight without duplicating the group', () => {
    expect(moon(2).spells.extra).toEqual([]);
    const r = moon(6);
    const next = applyLevelUp(data, r, levelUpDraft(r), new Date('2026-12-20T10:00:00Z'));
    expect(next.spells.extra).toHaveLength(1);
    expect(next.spells.extra[0].spells).toContain('spell-fount-of-moonlight');
    expect(next.levelHistory.at(-1)!.gained).toContain('spell-fount-of-moonlight');
  });
});

describe('#68 Sorcerer, Warlock and Wizard subclasses', () => {
  const build = (classId: Draft['classId'], subclassId: string, level: number) =>
    buildRecord(data, draft({ classId, level, subclassId, speciesId: 'human', backgroundId: 'sage' }), { id: subclassId, now: new Date('2026-12-21T10:00:00Z') });

  it('each class offers its SRD subclass and the three PHB 2024 ones', () => {
    const subs = (id: string) => rules.classes.find((c) => c.id === id)!.subclasses;
    expect(subs('sorcerer')).toEqual(['draconic-sorcery', 'aberrant-sorcery', 'clockwork-sorcery', 'wild-magic-sorcery']);
    expect(subs('warlock')).toEqual(['fiend-patron', 'archfey-patron', 'celestial-patron', 'great-old-one-patron']);
    expect(subs('wizard')).toEqual(['evoker', 'abjurer', 'diviner', 'illusionist']);
  });

  it('Great Old One 10: patron spells up to level 9 plus Hex, from Great Old One Spells', () => {
    const r = build('warlock', 'great-old-one-patron', 10);
    expect(r.features).toEqual(expect.arrayContaining(['feature-great-old-one-patron-eldritch-hex', 'feature-great-old-one-patron-thought-shield']));
    expect(r.spells.extra).toHaveLength(1);
    expect(r.spells.extra[0].source).toBe('feature-great-old-one-patron-great-old-one-spells');
    expect(r.spells.extra[0].spells).toEqual(expect.arrayContaining(['spell-hideous-laughter', 'spell-telekinesis', 'spell-hex']));
  });

  it('Aberrant 3: Mind Sliver is a cantrip of the group; level 5 spells wait for level 5', () => {
    const r = build('sorcerer', 'aberrant-sorcery', 3);
    expect(r.spells.extra[0]).toMatchObject({ source: 'feature-aberrant-sorcery-psionic-spells', cantrips: ['spell-mind-sliver'] });
    expect(r.spells.extra[0].spells).not.toContain('spell-sending');
  });

  it('Abjurer: Counterspell and Dispel Magic from Spell Breaker at 10, nothing before', () => {
    expect(build('wizard', 'abjurer', 9).spells.extra).toEqual([]);
    expect(build('wizard', 'abjurer', 10).spells.extra).toEqual([
      { source: 'feature-abjurer-spell-breaker', list: 'wizard', cantrips: [], spells: ['spell-counterspell', 'spell-dispel-magic'] },
    ]);
  });

  it('Illusionist 6: Minor Illusion, Summon Beast and Summon Fey', () => {
    expect(build('wizard', 'illusionist', 6).spells.extra[0]).toMatchObject({
      cantrips: ['spell-minor-illusion'],
      spells: ['spell-summon-beast', 'spell-summon-fey'],
    });
  });

  it('Wild Magic: features at 3, 6, 14 and 18; the surge card holds the whole 2024 table', () => {
    const r = build('sorcerer', 'wild-magic-sorcery', 18);
    for (const f of ['wild-magic-surge', 'tides-of-chaos', 'bend-luck', 'controlled-chaos', 'tamed-surge']) expect(r.features).toContain(`feature-wild-magic-sorcery-${f}`);
    const text = data.cards.get('feature-wild-magic-sorcery-wild-magic-surge')!.fullText;
    const rows = text.split('\n').filter((l) => /^\| \d\d–\d\d \|/.test(l));
    expect(rows).toHaveLength(25);
    expect(rows[0]).toMatch(/^\| 01–04 /);
    expect(rows.at(-1)).toMatch(/^\| 97–00 /);
    for (const sub of ['(d4)', '(d8)', '(d10)', '(d6)']) expect(text).toContain(sub);
  });
});

describe('#70 Weapon Mastery', () => {
  const counts = (classId: Parameters<typeof masteryCount>[1]) =>
    Array.from({ length: 20 }, (_, i) => masteryCount(rules, classId, i + 1));

  it('counts per class and level follow the SRD class tables', () => {
    expect(counts('fighter')).toEqual([3, 3, 3, 4, 4, 4, 4, 4, 4, 5, 5, 5, 5, 5, 5, 6, 6, 6, 6, 6]);
    expect(counts('barbarian')).toEqual([2, 2, 2, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4]);
    for (const c of ['paladin', 'ranger', 'rogue'] as const) expect(counts(c), c).toEqual(Array(20).fill(2));
    for (const c of ['bard', 'cleric', 'druid', 'monk', 'sorcerer', 'warlock', 'wizard'] as const) expect(counts(c), c).toEqual(Array(20).fill(0));
  });

  it('has the 38 SRD weapons, each with a mastery card', () => {
    expect(rules.weapons).toHaveLength(38);
    const greatsword = rules.weapons!.find((w) => w.id === 'greatsword')!;
    expect(greatsword).toMatchObject({ category: 'martial', kind: 'melee', damage: '2d6', damageType: 'Slashing', mastery: 'graze' });
    for (const w of rules.weapons!) expect(data.cards.has(`weapon-mastery-${w.mastery}`), w.id).toBe(true);
  });

  it('limits the weapons a Barbarian (melee) and a Rogue (Simple, Finesse or Light) can pick', () => {
    const ids = (c: Parameters<typeof masteryWeapons>[1]) => masteryWeapons(rules, c).map((w) => w.id);
    expect(ids('fighter')).toHaveLength(38);
    expect(ids('barbarian')).toContain('greataxe');
    expect(ids('barbarian')).not.toContain('longbow');
    expect(ids('rogue')).toEqual(expect.arrayContaining(['rapier', 'shortsword', 'hand-crossbow', 'shortbow', 'dagger']));
    expect(ids('rogue')).not.toContain('greatsword');
    expect(ids('rogue')).not.toContain('longbow');
  });

  it('two weapons with the same property give one card; picks outside the list are dropped', () => {
    const d: Draft = {
      ...emptyDraft(),
      classId: 'fighter',
      level: 1,
      choices: { ...emptyDraft().choices, weaponMasteries: ['greatsword', 'glaive', 'handaxe'] },
    };
    expect(masteryCardIds(data, d)).toEqual(['weapon-mastery-graze', 'weapon-mastery-vex']);
    expect(stepProblems('weapons', data, d, false)).toEqual([]);
    expect(stepProblems('weapons', data, { ...d, choices: { ...d.choices, weaponMasteries: ['greatsword'] } }, false)).toEqual(['Pick 2 more weapons.']);
    const barb: Draft = { ...d, classId: 'barbarian', choices: { ...d.choices, weaponMasteries: ['greataxe', 'longbow'] } };
    expect(stepProblems('weapons', data, barb, false)).toContain('Some picked weapons can’t be mastered by a Barbarian. Remove them.');
    expect(masteryCardIds(data, barb)).toEqual(['weapon-mastery-cleave']);
  });

  it('Tactical Master adds Push, Sap and Slow from Fighter level 9', () => {
    const d: Draft = { ...emptyDraft(), classId: 'fighter', level: 9, choices: { ...emptyDraft().choices, weaponMasteries: ['greatsword'] } };
    expect(masteryCardIds(data, d)).toEqual(['weapon-mastery-graze', 'weapon-mastery-push', 'weapon-mastery-sap', 'weapon-mastery-slow']);
    expect(masteryCardIds(data, { ...d, level: 8 })).toEqual(['weapon-mastery-graze']);
  });

  it('the step shows only for classes with Weapon Mastery; the record keeps the picks only for them', () => {
    const base: Draft = { ...emptyDraft(), name: 'W', speciesId: 'human', backgroundId: 'soldier', level: 1 };
    expect(stepsFor(data, { ...base, classId: 'fighter' }, false)).toContain('weapons');
    expect(stepsFor(data, { ...base, classId: 'wizard' }, false)).not.toContain('weapons');
    const wiz = buildRecord(data, { ...base, classId: 'wizard', choices: { ...base.choices, weaponMasteries: ['dagger'] } }, { id: 'w', now: new Date() });
    expect(wiz.choices.weaponMasteries).toBeUndefined();
    const rogue = buildRecord(data, { ...base, classId: 'rogue', choices: { ...base.choices, weaponMasteries: ['rapier', 'dagger'] } }, { id: 'r', now: new Date() });
    expect(rogue.choices.weaponMasteries).toEqual(['rapier', 'dagger']);
    expect(rogue.features).toEqual(expect.arrayContaining(['weapon-mastery-vex', 'weapon-mastery-nick']));
  });
});
