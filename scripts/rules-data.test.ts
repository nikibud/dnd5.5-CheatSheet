// @vitest-environment node
// Checks the committed rules data (public/data/class-features.json, species.json,
// backgrounds.json, feats.json, rules.json) against the issue #3 acceptance criteria.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Card, CardFile } from '../src/data/cardSchema.ts';
import { CLASS_IDS } from '../src/data/cardSchema.ts';
import type { RulesFile } from '../src/data/rulesSchema.ts';
import { classLevel, featuresAt, featuresUpTo, shortRestRegain, usesMax } from '../src/data/rules.ts';
import { validateCardFile } from '../src/data/validateCards.ts';
import { validateRulesFile } from '../src/data/validateRules.ts';

const read = <T>(name: string) =>
  JSON.parse(readFileSync(new URL(`../public/data/${name}`, import.meta.url), 'utf8')) as T;
const files = {
  classFeatures: read<CardFile>('class-features.json'),
  species: read<CardFile>('species.json'),
  backgrounds: read<CardFile>('backgrounds.json'),
  feats: read<CardFile>('feats.json'),
};
const spells = read<CardFile>('spells.json');
const weaponMastery = read<CardFile>('weapon-mastery.json');
const rules = read<RulesFile>('rules.json');
const all: Card[] = Object.values(files).flatMap((f) => f.cards);
const card = (id: string): Card => {
  const c = all.find((x) => x.id === id);
  if (!c) throw new Error(`no card ${id}`);
  return c;
};
const names = (classId: (typeof CLASS_IDS)[number], level: number, sub?: string) =>
  featuresAt(rules, classId, level, sub).map((id) => card(id).name);

describe('rules data files', () => {
  it('pass schema validation, including links between files', () => {
    const known = new Set([...all, ...spells.cards, ...weaponMastery.cards].map((c) => c.id));
    for (const f of [...Object.values(files), weaponMastery]) expect(validateCardFile(f, known)).toEqual([]);
    expect(validateRulesFile(rules, [...all, ...weaponMastery.cards])).toEqual([]);
  });

  it('give every card a summary that is not copied from the rules text', () => {
    for (const c of all) {
      expect(c.summary.trim().length, c.id).toBeGreaterThan(10);
      expect(c.fullText.includes(c.summary), c.id).toBe(false);
    }
  });
});

describe('class features, levels 1–20', () => {
  it('has a 20-row level table and features for every class', () => {
    expect(rules.classes.map((c) => c.id)).toEqual([...CLASS_IDS]);
    for (const c of rules.classes) {
      expect(c.levels.map((l) => l.level)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
      expect(c.levels[0].features.length, c.id).toBeGreaterThan(0);
      expect(c.levels[19].features.length + (c.levels[19].subclassFeature ? 1 : 0), c.id).toBeGreaterThan(0);
      // One SRD subclass each, then the PHB 2024 subclasses from data/extra/ (#66 and others);
      // #69: the playtest Psion has only its playtest Psykinetic.
      expect(rules.subclasses.find((s) => s.id === c.subclasses[0])?.source, c.id).toBe(c.id === 'psion' ? 'UA 2025' : 'SRD 5.2');
      for (const id of c.subclasses) expect(rules.subclasses.find((s) => s.id === id)?.classId, id).toBe(c.id);
    }
    const extra = (id: string) => rules.classes.find((c) => c.id === id)!.subclasses.slice(1);
    expect(extra('druid')).toEqual(expect.arrayContaining(['circle-of-the-moon', 'circle-of-the-sea', 'circle-of-the-stars']));
    expect(extra('fighter')).toEqual(expect.arrayContaining(['battle-master', 'eldritch-knight', 'psi-warrior']));
    expect(extra('monk')).toEqual(expect.arrayContaining(['warrior-of-mercy', 'warrior-of-shadow', 'warrior-of-the-elements']));
    expect(extra('barbarian')).toEqual(expect.arrayContaining(['path-of-the-wild-heart', 'path-of-the-world-tree', 'path-of-the-zealot']));
    expect(extra('bard')).toEqual(expect.arrayContaining(['college-of-dance', 'college-of-glamour', 'college-of-valor']));
    expect(extra('cleric')).toEqual(expect.arrayContaining(['light-domain', 'trickery-domain', 'war-domain']));
    expect(extra('paladin')).toEqual(expect.arrayContaining(['oath-of-glory', 'oath-of-the-ancients', 'oath-of-vengeance']));
    expect(extra('ranger')).toEqual(expect.arrayContaining(['beast-master', 'fey-wanderer', 'gloom-stalker']));
    expect(extra('rogue')).toEqual(expect.arrayContaining(['arcane-trickster', 'assassin', 'soulknife']));
  });

  it('puts each feature card at the level the table first lists it', () => {
    for (const c of rules.classes)
      for (const row of c.levels)
        for (const id of row.features) {
          const first = c.levels.find((r) => r.features.includes(id))!.level;
          expect(card(id).level, id).toBe(first);
          expect(card(id).classes, id).toEqual([c.id]);
        }
    for (const s of rules.subclasses)
      for (const [lvl, ids] of Object.entries(s.features)) for (const id of ids) expect(card(id).level, id).toBe(+lvl);
  });

  it('lists features gained again (ASI, Epic Boon) at every level', () => {
    const asi = (id: (typeof CLASS_IDS)[number]) =>
      classLevel(rules, id, 1) &&
      rules.classes.find((c) => c.id === id)!.levels.filter((l) => l.features.includes(`feature-${id}-ability-score-improvement`)).map((l) => l.level);
    expect(asi('wizard')).toEqual([4, 8, 12, 16]);
    expect(asi('fighter')).toEqual([4, 6, 8, 12, 14, 16]);
    expect(asi('rogue')).toEqual([4, 8, 10, 12, 16]);
    for (const c of CLASS_IDS) expect(names(c, 19)).toContain('Epic Boon');
  });

  it('has the SRD 5.2.1 core features at the right levels', () => {
    expect(names('barbarian', 1)).toEqual(expect.arrayContaining(['Rage', 'Unarmored Defense', 'Weapon Mastery']));
    expect(names('cleric', 2)).toEqual(expect.arrayContaining(['Channel Divinity', 'Divine Spark', 'Turn Undead']));
    expect(names('paladin', 3)).toEqual(expect.arrayContaining(['Channel Divinity', 'Divine Sense']));
    expect(names('fighter', 2)).toEqual(expect.arrayContaining(['Action Surge', 'Tactical Mind']));
    expect(names('monk', 5)).toEqual(['Extra Attack', 'Stunning Strike']);
    expect(names('sorcerer', 2)).toEqual(expect.arrayContaining(['Font of Magic', 'Metamagic']));
    expect(names('druid', 3, 'circle-of-the-land')).toEqual(
      expect.arrayContaining(['Druid Subclass', 'Circle of the Land Spells', "Land's Aid"]),
    );
  });
});

describe('acceptance examples', () => {
  it('Druid level 2 gets Wild Shape with 2 uses (one back on a Short Rest, all on a Long Rest)', () => {
    expect(names('druid', 2)).toContain('Wild Shape');
    const ws = card('feature-druid-wild-shape');
    expect(ws.type).toBe('bonus-action');
    expect(ws.uses).toEqual({ max: { byLevel: { 2: 2, 6: 3, 17: 4 } }, recharge: 'long-rest', regainOnShortRest: 1, label: 'Wild Shape' });
    expect(usesMax(ws.uses!, { level: 2 })).toBe(2);
    expect(usesMax(ws.uses!, { level: 6 })).toBe(3);
    expect(usesMax(ws.uses!, { level: 20 })).toBe(4);
    expect(shortRestRegain(ws.uses!, { level: 2 })).toBe(1);
    expect(classLevel(rules, 'druid', 2).resources).toEqual({ wildShape: 2 });
  });

  it('Monk level 2 gets Focus Points = 2, all back on a Short Rest, plus the three Focus techniques', () => {
    expect(names('monk', 2)).toEqual(
      expect.arrayContaining(["Monk's Focus", 'Flurry of Blows', 'Patient Defense', 'Step of the Wind', 'Uncanny Metabolism']),
    );
    const focus = card('feature-monk-monks-focus');
    expect(usesMax(focus.uses!, { level: 2 })).toBe(2);
    expect(usesMax(focus.uses!, { level: 1 })).toBeUndefined();
    expect(usesMax(focus.uses!, { level: 20 })).toBe(20);
    expect(focus.uses?.recharge).toBe('short-rest');
    expect(focus.uses?.label).toBe('Focus Points');
    expect(shortRestRegain(focus.uses!, { level: 2 })).toBe(2);
    expect(classLevel(rules, 'monk', 2).resources).toMatchObject({ focusPoints: 2, martialArts: '1d6' });
    expect(card('feature-monk-flurry-of-blows').spends).toEqual([{ card: 'feature-monk-monks-focus', amount: 1 }]);
    expect(card('feature-monk-flurry-of-blows').type).toBe('bonus-action');
  });

  it('gives slots and resource maxima for any class and level', () => {
    for (const c of rules.classes)
      for (let level = 1; level <= 20; level++) {
        const row = classLevel(rules, c.id, level);
        expect(row.proficiencyBonus).toBe(2 + Math.floor((level - 1) / 4));
        if (c.spellcasting?.kind === 'pact') expect(row.pactSlots?.count, `${c.id} ${level}`).toBeGreaterThan(0);
        else if (c.spellcasting) expect(row.spellSlots?.[0], `${c.id} ${level}`).toBeGreaterThan(0);
        else expect(row.spellSlots).toBeUndefined();
      }
    expect(classLevel(rules, 'wizard', 5).spellSlots).toEqual([4, 3, 2, 0, 0, 0, 0, 0, 0]);
    expect(classLevel(rules, 'wizard', 20).spellSlots).toEqual([4, 3, 3, 3, 3, 2, 2, 1, 1]);
    expect(classLevel(rules, 'paladin', 5).spellSlots).toEqual([4, 2, 0, 0, 0, 0, 0, 0, 0]);
    expect(classLevel(rules, 'warlock', 11).pactSlots).toEqual({ count: 3, level: 5 });
    expect(classLevel(rules, 'cleric', 1)).toMatchObject({ cantripsKnown: 3, preparedSpells: 4 });
    expect(classLevel(rules, 'paladin', 1).cantripsKnown).toBeUndefined();
    expect(classLevel(rules, 'barbarian', 9).resources).toEqual({ rages: 4, rageDamage: 3, weaponMastery: 3 });
    expect(classLevel(rules, 'rogue', 11).resources).toEqual({ sneakAttack: '6d6' });
    expect(classLevel(rules, 'sorcerer', 10).resources).toEqual({ sorceryPoints: 10 });
    expect(classLevel(rules, 'warlock', 5).resources).toEqual({ invocations: 5 });
    expect(() => classLevel(rules, 'wizard', 21)).toThrow();
  });

  it('encodes the other limited-use features', () => {
    const at = (id: string, level: number, mods = {}) => usesMax(card(id).uses!, { level, abilityModifiers: mods });
    expect(at('feature-barbarian-rage', 1)).toBe(2);
    expect(card('feature-barbarian-rage').uses?.regainOnShortRest).toBe(1);
    expect(at('feature-cleric-channel-divinity', 18)).toBe(4);
    expect(at('feature-paladin-channel-divinity', 11)).toBe(3);
    expect(at('feature-fighter-second-wind', 4)).toBe(3);
    expect(at('feature-fighter-action-surge', 17)).toBe(2);
    expect(card('feature-fighter-action-surge').uses?.recharge).toBe('short-rest');
    expect(at('feature-paladin-lay-on-hands', 7)).toBe(35);
    expect(at('feature-bard-bardic-inspiration', 1, { cha: 3 })).toBe(3);
    expect(at('feature-bard-bardic-inspiration', 1, { cha: -1 })).toBe(1);
    expect(shortRestRegain(card('feature-bard-bardic-inspiration').uses!, { level: 4, abilityModifiers: { cha: 3 } })).toBe(0);
    expect(shortRestRegain(card('feature-bard-bardic-inspiration').uses!, { level: 5, abilityModifiers: { cha: 3 } })).toBe(3);
    expect(at('feature-sorcerer-font-of-magic', 2)).toBe(2);
    expect(card('feature-sorcerer-metamagic-quickened-spell').spends).toEqual([{ card: 'feature-sorcerer-font-of-magic', amount: 2 }]);
    expect(at('species-dragonborn-breath-weapon', 5)).toBe(3);
  });

  it('builds a full character card list for creation and Level Up', () => {
    const druid3 = featuresUpTo(rules, 'druid', 3, 'circle-of-the-land');
    expect(druid3).toEqual(expect.arrayContaining(['feature-druid-wild-shape', 'feature-druid-wild-companion', 'feature-circle-of-the-land-lands-aid']));
    expect(new Set(druid3).size).toBe(druid3.length);
    expect(featuresAt(rules, 'fighter', 6)).toEqual(['feature-fighter-ability-score-improvement']);
  });
});

describe('subclasses, species, backgrounds, feats', () => {
  it('has the 12 SRD 5.2.1 subclasses, all chosen at level 3', () => {
    expect(rules.subclasses.filter((s) => s.source === 'SRD 5.2').map((s) => s.name).sort()).toEqual([
      'Champion', 'Circle of the Land', 'College of Lore', 'Draconic Sorcery', 'Evoker', 'Fiend Patron',
      'Hunter', 'Life Domain', 'Oath of Devotion', 'Path of the Berserker', 'Thief', 'Warrior of the Open Hand',
    ]);
    for (const c of rules.classes) expect(c.subclassLevel).toBe(3);
  });

  it('has the 9 SRD 5.2.1 species with traits, sizes, speeds and choices', () => {
    const s2024 = rules.species.filter((s) => s.source === 'SRD 5.2');
    expect(s2024.map((s) => s.id)).toEqual(['dragonborn', 'dwarf', 'elf', 'gnome', 'goliath', 'halfling', 'human', 'orc', 'tiefling']);
    const elf = rules.species.find((s) => s.id === 'elf')!;
    expect(elf.choices).toEqual([{ card: 'species-elf-elven-lineage', name: 'Elven Lineage', options: ['Drow', 'High Elf', 'Wood Elf'] }]);
    expect(rules.species.find((s) => s.id === 'goliath')?.speed).toBe(35);
    expect(card('species-dragonborn-draconic-flight').level).toBe(5);
  });

  it('has the 4 SRD 5.2.1 and 12 PHB 2024 backgrounds with their origin feats, sorted by name (#62)', () => {
    expect(rules.backgrounds.filter((b) => b.source === 'SRD 5.2').map((b) => `${b.name}: ${b.feat.card}`)).toEqual([
      'Acolyte: feat-magic-initiate', 'Criminal: feat-alert', 'Sage: feat-magic-initiate', 'Soldier: feat-savage-attacker',
    ]);
    expect(rules.backgrounds.map((b) => b.name)).toEqual([
      'Acolyte', 'Artisan', 'Charlatan', 'Criminal', 'Entertainer', 'Farmer', 'Guard', 'Guide',
      'Hermit', 'Merchant', 'Noble', 'Sage', 'Sailor', 'Scribe', 'Soldier', 'Wayfarer',
    ]);
    const farmer = rules.backgrounds.find((b) => b.id === 'farmer')!;
    expect(farmer).toMatchObject({ source: 'PHB 2024', card: 'background-farmer', abilityScores: ['str', 'con', 'wis'], feat: { card: 'feat-tough' } });
    expect(card('background-farmer').source).toBe('PHB 2024');
    expect(card('feat-tough').grantedBy).toEqual([{ kind: 'background', id: 'farmer' }]);
    expect(rules.backgrounds.find((b) => b.id === 'guide')?.feat).toEqual({ card: 'feat-magic-initiate', note: 'Druid' });
    for (const b of rules.backgrounds) expect(card(b.card).category).toBe('background');
    expect(rules.backgrounds[0]).toMatchObject({ abilityScores: ['int', 'wis', 'cha'], skills: ['Insight', 'Religion'], feat: { note: 'Cleric' } });
    expect(card('feat-magic-initiate').grantedBy).toEqual([{ kind: 'background', id: 'acolyte' }, { kind: 'background', id: 'sage' }, { kind: 'background', id: 'guide' }]);
  });

  it('links option cards to the feature that offers them', () => {
    const invocations = files.classFeatures.cards.filter((c) => c.optionOf?.includes('feature-warlock-eldritch-invocations'));
    expect(invocations.filter((c) => c.source === 'SRD 5.2')).toHaveLength(28);
    expect(files.classFeatures.cards.filter((c) => c.optionOf?.includes('feature-sorcerer-metamagic'))).toHaveLength(10);
    expect(card('feat-archery').optionOf).toContain('feature-fighter-fighting-style');
    expect(card('feature-warlock-invocation-eldritch-smite').prerequisite).toBe('Level 5+ Warlock, Pact of the Blade Invocation');
  });
});

describe('2014 fallback', () => {
  const s51 = all.filter((c) => c.source === 'SRD 5.1 (2014)');

  it('tags every SRD 5.1 card "2014" and gives it a -2014 id', () => {
    expect(s51.length).toBeGreaterThan(0);
    for (const c of s51) {
      expect(c.tags).toContain('2014');
      expect(c.id).toMatch(/-2014$/);
    }
    for (const c of all.filter((x) => x.source !== 'SRD 5.1 (2014)')) expect(c.tags).not.toContain('2014');
  });

  it('adds only things the 2024 rules lack: Half-Elf, Half-Orc, dropped invocations', () => {
    expect(rules.species.filter((s) => s.source === 'SRD 5.1 (2014)').map((s) => s.name)).toEqual(['Half-Elf', 'Half-Orc']);
    // User decision on #3: 2014-only species are hidden unless "show 2014" is on.
    for (const s of rules.species) expect(s.hiddenByDefault === true).toBe(s.source === 'SRD 5.1 (2014)');
    for (const c of files.species.cards)
      expect(c.tags.includes('hidden-by-default')).toBe(c.source === 'SRD 5.1 (2014)');
    // #60: PHB 2024 has Dueling and Protection, so their 2024 versions (data/extra/) replace the 2014 cards.
    expect(files.feats.cards.filter((c) => c.source === 'SRD 5.1 (2014)')).toEqual([]);
    expect(card('feat-dueling')).toMatchObject({ source: 'PHB 2024', tags: ['fighting-style'], prerequisite: 'Fighting Style Feature' });
    expect(card('feat-protection')).toMatchObject({ source: 'PHB 2024', type: 'reaction', actionCost: 'reaction' });
    const inv = files.classFeatures.cards.filter((c) => c.source === 'SRD 5.1 (2014)');
    expect(inv.every((c) => c.optionOf?.[0] === 'feature-warlock-eldritch-invocations')).toBe(true);
    const names2024 = new Set(files.classFeatures.cards.filter((c) => c.source === 'SRD 5.2').map((c) => c.name));
    for (const c of inv) expect(names2024.has(c.name), c.name).toBe(false);
    // #60: 2014 invocations renamed in 2024 are left out (saved ids migrate, see idMigrations.ts).
    expect(inv.map((c) => c.id)).not.toContain('feature-warlock-invocation-voice-of-the-chain-master-2014');
    expect(inv.map((c) => c.id)).not.toContain('feature-warlock-invocation-book-of-ancient-secrets-2014');
    expect(inv).toHaveLength(12);
    for (const c of all) expect(c.replacedBy, c.id).toBeUndefined();
    expect(rules.subclasses.filter((s) => s.source !== 'PHB 2024' && s.source !== 'UA 2025').every((s) => s.source === 'SRD 5.2')).toBe(true);
    expect(rules.subclasses.filter((s) => s.source === 'UA 2025').map((s) => s.id)).toEqual(['psykinetic']);
  });
});

describe('Circle of the Moon (non-SRD, our own summaries in data/extra/)', () => {
  const moon = rules.subclasses.find((s) => s.id === 'circle-of-the-moon')!;

  it('is a Druid subclass with features at 3, 6, 10 and 14', () => {
    expect(moon).toMatchObject({ classId: 'druid', name: 'Circle of the Moon', source: 'PHB 2024' });
    expect(names('druid', 3, 'circle-of-the-moon')).toEqual(expect.arrayContaining(['Circle Forms', 'Circle of the Moon Spells']));
    expect(featuresUpTo(rules, 'druid', 14, 'circle-of-the-moon').map((id) => card(id).name)).toEqual(
      expect.arrayContaining(['Circle Forms', 'Improved Circle Forms', 'Moonlight Step', 'Lunar Form']),
    );
    for (const ids of Object.values(moon.features))
      for (const id of ids) expect(card(id)).toMatchObject({ source: 'PHB 2024', category: 'subclass-feature', tags: ['circle-of-the-moon'] });
  });

  it('always prepares spells that exist, Fount of Moonlight included', () => {
    const spellIds = new Set(spells.cards.map((c) => c.id));
    for (const ids of Object.values(moon.alwaysPrepared!)) for (const id of ids) expect(spellIds.has(id), id).toBe(true);
    expect(spells.cards.find((c) => c.id === 'spell-fount-of-moonlight')).toMatchObject({ level: 4, source: 'PHB 2024', concentration: true });
  });

  it('gives Moonlight Step Wisdom-modifier uses per Long Rest', () => {
    expect(card('feature-circle-of-the-moon-moonlight-step').uses).toEqual({ max: { abilityModifier: 'wis', min: 1 }, recharge: 'long-rest' });
  });
});
