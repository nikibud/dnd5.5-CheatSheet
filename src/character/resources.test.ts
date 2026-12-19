import { describe, expect, it } from 'vitest';
import { featuresUpTo } from '../data/rules.ts';
import { data } from './testData.ts';
import { druid5, monk5 } from './testCharacters.ts';
import type { CharacterRecord } from './schema.ts';
import { cardUse, derivePools, findPool, longRest, poolLabel, restore, setMax, shortRest, singular, spend, type Counters } from './resources.ts';

const pools = (r: CharacterRecord, c: Counters = r.resources) => derivePools(r, data, c);
const get = (r: CharacterRecord, key: string, c?: Counters) => {
  const p = findPool(pools(r, c), key);
  if (!p) throw new Error(`no pool ${key}`);
  return p;
};
const card = (id: string) => data.cards.get(id)!;

function asClass(classId: CharacterRecord['classId'], level: number, subclassId: string | null = null): CharacterRecord {
  const base = druid5(data);
  return {
    ...base,
    classId,
    level,
    subclassId,
    features: featuresUpTo(data.rules, classId, level, subclassId ?? undefined),
    spells: { cantrips: [], prepared: [], extra: [] },
    resources: {},
  };
}

describe('derivePools', () => {
  it('Druid 5: spell slots by level, then Wild Shape and other card pools', () => {
    const p = pools(druid5(data));
    expect(p.filter((x) => x.kind === 'slots').map((x) => [x.key, x.max])).toEqual([
      ['slots:1', 4],
      ['slots:2', 3],
      ['slots:3', 2],
    ]);
    const ws = findPool(p, 'feature-druid-wild-shape')!;
    expect(ws).toMatchObject({ max: 2, used: 0, left: 2, unit: 'Wild Shape', shortRest: 1 });
  });

  it('Monk 5: Focus Points 5, all back on a Short Rest', () => {
    const fp = get(monk5(data), 'feature-monk-monks-focus');
    expect(fp).toMatchObject({ max: 5, unit: 'Focus Points', unitOne: 'Focus Point', shortRest: 5 });
  });

  it('Warlock: Pact Magic slots, all back on a Short Rest', () => {
    const p = get(asClass('warlock', 5), 'pact-slots');
    expect(p).toMatchObject({ kind: 'pact', max: 2, slotLevel: 3, shortRest: 2 });
  });

  it('only stores spent counts: max follows the level, spent is clamped when max shrinks', () => {
    const r = { ...monk5(data), resources: { 'feature-monk-monks-focus': { spent: 9 } } };
    expect(get(r, 'feature-monk-monks-focus')).toMatchObject({ max: 5, used: 5, left: 0 });
    expect(get({ ...r, level: 10, features: featuresUpTo(data.rules, 'monk', 10) }, 'feature-monk-monks-focus')).toMatchObject({ max: 10, used: 9, left: 1 });
  });

  it('ability-modifier pools: minimum until the player sets it, then the stored max', () => {
    const bard = asClass('bard', 3);
    const bi = get(bard, 'feature-bard-bardic-inspiration');
    expect(bi).toMatchObject({ max: 1, askMax: { ability: 'cha', min: 1 }, shortRest: 0 });
    const c = setMax({}, bi, 4);
    expect(c['feature-bard-bardic-inspiration']).toEqual({ spent: 0, max: 4 });
    expect(get(bard, 'feature-bard-bardic-inspiration', c).max).toBe(4);
    // Font of Inspiration: from Bard 5 a Short Rest gives all of them back.
    expect(get(asClass('bard', 5), 'feature-bard-bardic-inspiration', c).shortRest).toBe(4);
  });

  it('labels for screen readers', () => {
    expect(poolLabel(get(monk5(data), 'feature-monk-monks-focus'))).toBe("Monk's Focus, Focus Points: 5 of 5 left");
    expect(poolLabel(get(druid5(data), 'slots:2'))).toBe('Level 2 slots: 3 of 3 left');
    expect(singular('Rages')).toBe('Rage');
    expect(singular('Wild Shape')).toBe('Wild Shape');
  });
});

describe('spend / restore', () => {
  it('spends and gives back', () => {
    const r = monk5(data);
    const res = spend({}, get(r, 'feature-monk-monks-focus'), 2);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.counters).toEqual({ 'feature-monk-monks-focus': { spent: 2 } });
    expect(res.message).toBe("Used 2 Focus Points (Monk's Focus). 3 left.");
    const back = restore(res.counters, get(r, 'feature-monk-monks-focus', res.counters));
    expect(back).toEqual({ 'feature-monk-monks-focus': { spent: 1 } });
    expect(restore(back, get(r, 'feature-monk-monks-focus', back))).toEqual({});
  });

  it('is blocked at 0 with a hint', () => {
    const r = monk5(data);
    const empty = { 'feature-monk-monks-focus': { spent: 5 } };
    const res = spend(empty, get(r, 'feature-monk-monks-focus', empty));
    expect(res).toEqual({ ok: false, hint: 'No Focus Points left. They come back on a Short or Long Rest.' });
    const slots = { 'slots:3': { spent: 2 } };
    expect(spend(slots, get(druid5(data), 'slots:3', slots))).toEqual({ ok: false, hint: 'No level 3 slots left. They come back on a Long Rest.' });
    const ws = { 'feature-druid-wild-shape': { spent: 2 } };
    expect(spend(ws, get(druid5(data), 'feature-druid-wild-shape', ws))).toMatchObject({
      ok: false,
      hint: 'No Wild Shape left. A Short Rest gives back 1; a Long Rest gives back all.',
    });
  });

  it('is blocked when a cost is more than what is left', () => {
    const c = { 'feature-monk-monks-focus': { spent: 3 } };
    expect(spend(c, get(monk5(data), 'feature-monk-monks-focus', c), 3)).toMatchObject({ ok: false, hint: expect.stringMatching(/^Not enough Focus Points: this needs 3, you have 2\./) });
  });
});

describe('rests (2024 rules)', () => {
  it('Short Rest: Focus Points all back, Wild Shape one back, spell slots stay spent', () => {
    const monk = monk5(data);
    const fp = { 'feature-monk-monks-focus': { spent: 4 } };
    const m = shortRest(fp, pools(monk, fp));
    expect(m).toEqual({ counters: {}, regained: ['4 Focus Points'] });

    const druid = druid5(data);
    const spent: Counters = { 'feature-druid-wild-shape': { spent: 2 }, 'slots:1': { spent: 3 }, 'feature-druid-wild-resurgence': { spent: 1 } };
    const d = shortRest(spent, pools(druid, spent));
    expect(d.counters).toEqual({ 'feature-druid-wild-shape': { spent: 1 }, 'slots:1': { spent: 3 }, 'feature-druid-wild-resurgence': { spent: 1 } });
    expect(d.regained).toEqual(['1 Wild Shape']);
  });

  it('Short Rest: Rage, Channel Divinity and Second Wind regain one; Action Surge all; Pact slots all', () => {
    const barb = asClass('barbarian', 5);
    expect(shortRest({ 'feature-barbarian-rage': { spent: 3 } }, pools(barb, { 'feature-barbarian-rage': { spent: 3 } })).counters).toEqual({ 'feature-barbarian-rage': { spent: 2 } });
    const cleric = asClass('cleric', 6);
    const cd = { 'feature-cleric-channel-divinity': { spent: 3 } };
    expect(shortRest(cd, pools(cleric, cd)).counters).toEqual({ 'feature-cleric-channel-divinity': { spent: 2 } });
    const fighter = asClass('fighter', 2);
    const f = { 'feature-fighter-second-wind': { spent: 2 }, 'feature-fighter-action-surge': { spent: 1 } };
    expect(shortRest(f, pools(fighter, f)).counters).toEqual({ 'feature-fighter-second-wind': { spent: 1 } });
    const warlock = asClass('warlock', 5);
    const w = { 'pact-slots': { spent: 2 }, 'feature-warlock-magical-cunning': { spent: 1 } };
    expect(shortRest(w, pools(warlock, w))).toEqual({ counters: { 'feature-warlock-magical-cunning': { spent: 1 } }, regained: ['2 Pact Magic slots'] });
  });

  it('Short Rest: Sorcery Points stay spent (2024: Long Rest only)', () => {
    const sorc = asClass('sorcerer', 5);
    const c = { 'feature-sorcerer-font-of-magic': { spent: 3 } };
    expect(shortRest(c, pools(sorc, c)).counters).toEqual(c);
  });

  it('Long Rest: everything back, the player-set max kept', () => {
    const druid = druid5(data);
    const spent: Counters = { 'feature-druid-wild-shape': { spent: 2 }, 'slots:1': { spent: 3 }, 'slots:3': { spent: 2 } };
    expect(longRest(spent, pools(druid, spent))).toEqual({ counters: {}, regained: ['3 level 1 slots', '2 level 3 slots', '2 Wild Shape'] });
    const bard = asClass('bard', 3);
    const b = { 'feature-bard-bardic-inspiration': { spent: 3, max: 4 } };
    expect(longRest(b, pools(bard, b)).counters).toEqual({ 'feature-bard-bardic-inspiration': { spent: 0, max: 4 } });
  });

  it('a rest drops counters of pools the character no longer has', () => {
    const druid = druid5(data);
    const c = { 'feature-gone-2014': { spent: 1 } };
    expect(longRest(c, pools(druid, c)).counters).toEqual({});
  });
});

describe('cardUse', () => {
  it('Flurry of Blows spends 1 Focus Point; Monk\u2019s Focus spends its own pool', () => {
    const p = pools(monk5(data));
    expect(cardUse(card('feature-monk-flurry-of-blows'), p)?.spends.map((s) => [s.pool.key, s.amount])).toEqual([['feature-monk-monks-focus', 1]]);
    expect(cardUse(card('feature-monk-monks-focus'), p)?.spends.map((s) => [s.pool.key, s.amount])).toEqual([['feature-monk-monks-focus', 1]]);
    expect(cardUse(card('feature-monk-martial-arts'), p)).toBeUndefined();
  });

  it('a spell offers every slot of its level or higher; cantrips need none', () => {
    const p = pools(druid5(data));
    const use = cardUse(card('spell-moonbeam'), p)!;
    expect(use.slots.map((s) => s.level)).toEqual([2, 3]);
    expect(cardUse(card('spell-druidcraft'), p)).toBeUndefined();
    const warlock = pools(asClass('warlock', 5));
    expect(cardUse(card('spell-hex'), warlock)!.slots.map((s) => [s.pool.key, s.level])).toEqual([['pact-slots', 3]]);
  });
});
