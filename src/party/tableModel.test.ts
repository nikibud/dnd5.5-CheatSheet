import { describe, expect, it } from 'vitest';
import { cardLabel, cardLook, prettyId, sameSeats, slotRows, turnsFor, useRows, type Seat } from './tableModel';
import { EMPTY_NUMBERS, type MemberDoc } from './model';
import type { RulesData } from '../character/rules';

const member = (over: Partial<MemberDoc> = {}): MemberDoc => ({
  ...EMPTY_NUMBERS,
  hp: { current: 24, max: 31, temp: 0 },
  name: 'Boris',
  speciesId: 'dwarf',
  classId: 'fighter',
  subclassId: null,
  level: 3,
  ownerUid: 'p1',
  updatedAt: null,
  updatedBy: 'p1',
  ...over,
});

describe('cardLook', () => {
  it('healthy, Bloodied, low (8 HP or less, #30) and down at 0 HP', () => {
    expect(cardLook(member())).toMatchObject({ state: 'healthy', down: false, low: false, percent: 77 });
    expect(cardLook(member({ hp: { current: 15, max: 31, temp: 0 } }))).toMatchObject({ state: 'bloodied', low: false });
    expect(cardLook(member({ hp: { current: 8, max: 31, temp: 0 } }))).toMatchObject({ low: true, down: false });
    expect(cardLook(member({ hp: { current: 0, max: 31, temp: 0 } }))).toMatchObject({ state: 'dying', down: true, percent: 0 });
    const stable = member({ hp: { current: 0, max: 31, temp: 0 }, deathSaves: { successes: 3, failures: 0 } });
    expect(cardLook(stable)).toMatchObject({ state: 'stable', down: true });
    const dead = member({ hp: { current: 0, max: 31, temp: 0 }, deathSaves: { successes: 0, failures: 3 } });
    expect(cardLook(dead)).toMatchObject({ state: 'dead', down: true });
  });
  it('no max HP yet: not down, empty bar', () => {
    expect(cardLook(member({ hp: { current: 0, max: null, temp: 0 } }))).toMatchObject({ state: 'unset', down: false, low: false, percent: 0 });
  });
});

describe('cardLabel', () => {
  it('starts with the visible name and says HP, conditions, state and turn in words', () => {
    expect(cardLabel(member({ conditions: ['poisoned'], hp: { current: 24, max: 31, temp: 5 } }))).toBe(
      'Boris, Fighter level 3, 24 of 31 HP, 5 temporary, Poisoned',
    );
    const down = member({ hp: { current: 0, max: 31, temp: 0 }, deathSaves: { successes: 1, failures: 2 }, exhaustion: 2 });
    expect(cardLabel(down, { mine: true })).toBe(
      'Boris (you), Fighter level 3, 0 of 31 HP, Dying, death saves 1 successes, 2 failures, Exhaustion 2',
    );
    expect(cardLabel(member(), { turn: { position: 2, current: true } })).toMatch(/^Boris, Boris’s turn, .*number 2 in the turn order$/);
    expect(cardLabel(member(), { mine: true, turn: { position: 1, current: true } })).toMatch(/^Boris \(you\), Your turn/);
  });
});

describe('turnsFor', () => {
  it('maps each spot to its number, marking whose turn it is', () => {
    const t = turnsFor({ round: 1, order: [{ id: 'c2', position: 1 }, { id: 'dm', position: 2 }, { id: 'c1', position: 3 }], currentIndex: 2, turn: 0 });
    expect(t.get('c1')).toEqual({ position: 3, current: true });
    expect(t.get('c2')).toEqual({ position: 1, current: false });
    expect(turnsFor(null).size).toBe(0);
  });
});

describe('sameSeats', () => {
  it('equal content is the same; any change is not', () => {
    const a: Seat[] = [{ id: 'c1', member: member() }];
    expect(sameSeats(a, [{ id: 'c1', member: member() }])).toBe(true);
    expect(sameSeats(a, [{ id: 'c1', member: member({ exhaustion: 1 }) }])).toBe(false);
    expect(sameSeats(a, [])).toBe(false);
    expect(sameSeats(null, a)).toBe(false);
  });
});

const data = {
  rules: {
    classes: [
      { id: 'wizard', spellcasting: { ability: 'int', kind: 'full' }, levels: [] },
    ],
    subclasses: [],
    species: [{ id: 'dwarf', name: 'Dwarf' }],
  },
  cards: new Map([['feature-druid-wild-shape', { id: 'feature-druid-wild-shape', name: 'Wild Shape' }]]),
  spells: [],
} as unknown as RulesData;

describe('details rows', () => {
  it('names spent uses from the card data, or from the id while it loads', () => {
    const m = member({ resourcesSpent: { 'feature-druid-wild-shape': 1, 'feature-monk-focus': 0 } });
    expect(useRows(m, data)).toEqual([{ id: 'feature-druid-wild-shape', name: 'Wild Shape', used: 1 }]);
    expect(useRows(m, null)[0].name).toBe('Druid Wild Shape');
    expect(prettyId('species-hill-dwarf')).toBe('Hill Dwarf');
  });
  it('lists spent slots even without the class table', () => {
    expect(slotRows(member({ slotsSpent: { '2': 1, pact: 1 } }), null)).toEqual([
      { key: '2', label: 'Level 2', used: 1, total: null },
      { key: 'pact', label: 'Pact slots', used: 1, total: null },
    ]);
  });
});

describe('details rows with the real rules data', async () => {
  const { data: real } = await import('../character/testData');
  it("a level 3 Wizard's slots come from the class table", () => {
    const rows = slotRows(member({ classId: 'wizard', level: 3, slotsSpent: { '1': 3 } }), real);
    expect(rows).toEqual([
      { key: '1', label: 'Level 1', used: 3, total: 4 },
      { key: '2', label: 'Level 2', used: 0, total: 2 },
    ]);
  });
  it("a Warlock's Pact slots, and a Fighter has none", () => {
    expect(slotRows(member({ classId: 'warlock', level: 5, slotsSpent: { pact: 1 } }), real)).toEqual([
      { key: 'pact', label: 'Pact slots (level 3)', used: 1, total: 2 },
    ]);
    expect(slotRows(member(), real)).toEqual([]);
  });
  it('Wild Shape is named from the card data', () => {
    expect(useRows(member({ resourcesSpent: { 'feature-druid-wild-shape': 2 } }), real)[0].name).toBe('Wild Shape');
  });
});
