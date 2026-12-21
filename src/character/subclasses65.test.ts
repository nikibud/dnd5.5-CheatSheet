// #65: PHB 2024 Barbarian, Bard and Cleric subclasses: features at the right levels, subclass
// resources and the pools they spend from, and always-prepared spells.
import { describe, expect, it } from 'vitest';
import { data } from './testData.ts';
import { derivePools, findPool, cardUse, longRest, shortRest } from './resources.ts';
import { character } from './testLevels.ts';
import { characterCards } from './characterTabs.ts';
import { applyLevelUp, levelUpDraft } from './levelUp.ts';
import { findClass } from '../data/rules.ts';

const NOW = new Date('2026-12-21T10:00:00Z');
const ids = (classId: Parameters<typeof character>[0], level: number, subclassId: string) =>
  characterCards(character(classId, level, { subclassId }), data).map((c) => c.id);
const spendsFrom = (cardId: string, classId: Parameters<typeof character>[0], level: number, subclassId: string) =>
  cardUse(data.cards.get(cardId)!, derivePools(character(classId, level, { subclassId }), data))?.spends[0]?.pool.key;

describe('#65 subclass catalogue', () => {
  it('Barbarian, Bard and Cleric each offer their SRD subclass and the three other PHB 2024 ones', () => {
    expect(findClass(data.rules, 'barbarian').subclasses).toEqual(['path-of-the-berserker', 'path-of-the-wild-heart', 'path-of-the-world-tree', 'path-of-the-zealot']);
    expect(findClass(data.rules, 'bard').subclasses).toEqual(['college-of-lore', 'college-of-dance', 'college-of-glamour', 'college-of-valor']);
    expect(findClass(data.rules, 'cleric').subclasses).toEqual(['life-domain', 'light-domain', 'trickery-domain', 'war-domain']);
  });

  it.each([
    ['barbarian', 'path-of-the-wild-heart', [3, 6, 10, 14]],
    ['barbarian', 'path-of-the-world-tree', [3, 6, 10, 14]],
    ['barbarian', 'path-of-the-zealot', [3, 6, 10, 14]],
    ['bard', 'college-of-dance', [3, 6, 14]],
    ['bard', 'college-of-glamour', [3, 6, 14]],
    ['bard', 'college-of-valor', [3, 6, 14]],
    ['cleric', 'light-domain', [3, 6, 17]],
    ['cleric', 'trickery-domain', [3, 6, 17]],
    ['cleric', 'war-domain', [3, 6, 17]],
  ] as const)('%s %s: features at levels %j, every card exists and is PHB 2024', (classId, id, levels) => {
    const sub = data.rules.subclasses.find((s) => s.id === id)!;
    expect(sub.source).toBe('PHB 2024');
    expect(Object.keys(sub.features).map(Number)).toEqual(levels);
    for (const [lvl, fids] of Object.entries(sub.features))
      for (const fid of fids) expect(data.cards.get(fid), fid).toMatchObject({ level: +lvl, source: 'PHB 2024', classes: [classId] });
    expect(ids(classId, levels[levels.length - 1], id)).toEqual(expect.arrayContaining(Object.values(sub.features).flat()));
    // A level below the subclass has none of its cards.
    expect(ids(classId, 2, id)).not.toContain(sub.features['3'][0]);
  });
});

describe('Barbarian subclasses', () => {
  it('Zealot: Warrior of the Gods d12 pool grows 4/5/6/7 and refills on a Long Rest only', () => {
    const r = (level: number) => character('barbarian', level, { subclassId: 'path-of-the-zealot' });
    const at = (level: number) => findPool(derivePools(r(level), data), 'feature-path-of-the-zealot-warrior-of-the-gods')!;
    expect([3, 6, 12, 17].map((l) => at(l).max)).toEqual([4, 5, 6, 7]);
    expect(at(3).unit).toBe('Healing dice (d12)');
    const spent = { 'feature-path-of-the-zealot-warrior-of-the-gods': { spent: 2 } };
    const pools = derivePools(r(3), data, spent);
    expect(shortRest(spent, pools).counters).toEqual(spent);
    expect(longRest(spent, pools).counters).toEqual({});
  });

  it('Zealot 14: Zealous Presence and Rage of the Gods are once per Long Rest', () => {
    const pools = derivePools(character('barbarian', 14, { subclassId: 'path-of-the-zealot' }), data);
    for (const id of ['feature-path-of-the-zealot-zealous-presence', 'feature-path-of-the-zealot-rage-of-the-gods'])
      expect(findPool(pools, id), id).toMatchObject({ max: 1, shortRest: 0 });
  });

  it('Wild Heart: Beast Sense and Speak with Animals at 3, Commune with Nature from 10, as rituals', () => {
    expect(ids('barbarian', 3, 'path-of-the-wild-heart')).toEqual(expect.arrayContaining(['spell-beast-sense', 'spell-speak-with-animals']));
    expect(ids('barbarian', 9, 'path-of-the-wild-heart')).not.toContain('spell-commune-with-nature');
    expect(ids('barbarian', 10, 'path-of-the-wild-heart')).toContain('spell-commune-with-nature');
    expect(data.cards.get('feature-path-of-the-wild-heart-animal-speaker')!.summary).toMatch(/Ritual/);
  });

  it('World Tree: Branches of the Tree is a Reaction, Travel along the Tree a Bonus Action', () => {
    expect(data.cards.get('feature-path-of-the-world-tree-branches-of-the-tree')!.type).toBe('reaction');
    expect(data.cards.get('feature-path-of-the-world-tree-travel-along-the-tree')!.type).toBe('bonus-action');
  });
});

describe('Bard subclasses', () => {
  it('Dance and Glamour features spend Bardic Inspiration', () => {
    expect(spendsFrom('feature-college-of-dance-inspired-movement', 'bard', 6, 'college-of-dance')).toBe('feature-bard-bardic-inspiration');
    expect(spendsFrom('feature-college-of-dance-tandem-footwork', 'bard', 6, 'college-of-dance')).toBe('feature-bard-bardic-inspiration');
    expect(spendsFrom('feature-college-of-glamour-mantle-of-inspiration', 'bard', 3, 'college-of-glamour')).toBe('feature-bard-bardic-inspiration');
  });

  it('Glamour: Charm Person and Mirror Image at 3, Command from 6; Unbreakable Majesty is back on a Short Rest', () => {
    expect(ids('bard', 3, 'college-of-glamour')).toEqual(expect.arrayContaining(['spell-charm-person', 'spell-mirror-image']));
    const r5 = character('bard', 5, { subclassId: 'college-of-glamour' });
    expect(r5.spells.extra[0]).toMatchObject({ source: 'feature-college-of-glamour-beguiling-magic', spells: ['spell-charm-person', 'spell-mirror-image'] });
    const r6 = applyLevelUp(data, r5, levelUpDraft(r5), NOW);
    expect(r6.spells.extra[0].spells).toContain('spell-command');
    const pools = derivePools(character('bard', 14, { subclassId: 'college-of-glamour' }), data);
    expect(findPool(pools, 'feature-college-of-glamour-unbreakable-majesty')).toMatchObject({ max: 1, shortRest: 1 });
    expect(findPool(pools, 'feature-college-of-glamour-mantle-of-majesty')).toMatchObject({ max: 1, shortRest: 0 });
  });

  it('Valor gets Extra Attack at 6', () => {
    expect(ids('bard', 5, 'college-of-valor')).not.toContain('feature-college-of-valor-extra-attack');
    expect(ids('bard', 6, 'college-of-valor')).toContain('feature-college-of-valor-extra-attack');
  });
});

describe('Cleric subclasses', () => {
  it.each([
    ['light-domain', 'feature-light-domain-radiance-of-the-dawn'],
    ['trickery-domain', 'feature-trickery-domain-invoke-duplicity'],
    ['war-domain', 'feature-war-domain-guided-strike'],
    ['war-domain', 'feature-war-domain-war-gods-blessing'],
  ])('%s: %s spends Channel Divinity', (sub, card) => {
    expect(spendsFrom(card, 'cleric', 6, sub)).toBe('feature-cleric-channel-divinity');
  });

  it('domain spells grow at 3/5/7/9, from the "… Spells" card', () => {
    const war = (level: number) => character('cleric', level, { subclassId: 'war-domain' }).spells.extra[0];
    expect(war(3)).toMatchObject({ source: 'feature-war-domain-spells', list: 'cleric' });
    expect(war(3).spells).toHaveLength(4);
    expect(war(9).spells).toEqual(expect.arrayContaining(['spell-crusaders-mantle', 'spell-hold-monster', 'spell-steel-wind-strike']));
    expect(war(9).spells).toHaveLength(10);
    for (const sub of ['light-domain', 'trickery-domain']) expect(character('cleric', 9, { subclassId: sub }).spells.extra[0].spells, sub).toHaveLength(10);
  });

  it('Light: Warding Flare is a Wis-modifier pool, back on a Short Rest from level 6', () => {
    const at = (level: number) => findPool(derivePools(character('cleric', level, { subclassId: 'light-domain' }), data), 'feature-light-domain-warding-flare')!;
    expect(at(3).askMax).toMatchObject({ ability: 'wis', min: 1 });
    expect(at(3).shortRest).toBe(0);
    expect(at(6).shortRest).toBe(at(6).max);
  });

  it('War Priest is a Wis-modifier pool that comes back on a Short Rest', () => {
    const p = findPool(derivePools(character('cleric', 3, { subclassId: 'war-domain' }), data), 'feature-war-domain-war-priest')!;
    expect(p.askMax).toMatchObject({ ability: 'wis' });
    expect(p.shortRest).toBe(p.max);
  });
});
