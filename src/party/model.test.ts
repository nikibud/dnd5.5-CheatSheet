import { describe, expect, it } from 'vitest';
import {
  DM_SPOT,
  advanceFight,
  cleanNumbers,
  cleanPartyName,
  cleanSummary,
  currentTurnId,
  newFight,
  orderProblem,
  readFight,
  readMember,
  readParty,
  reorderFight,
  rosterFight,
  orderDraft,
  spentFromResources,
  summaryFromRecord,
  withLateJoiners,
} from './model';

describe('numbers sent online', () => {
  it('are clamped to what the rules accept', () => {
    const n = cleanNumbers({
      hp: { current: -4, max: 0, temp: 1.7 },
      deathSaves: { successes: 5, failures: -1 },
      conditions: ['poisoned', 'cursed', 'prone', 'poisoned'],
      exhaustion: 9,
      slotsSpent: { '1': 2, '10': 1, pact: 30, '2': 0 },
      resourcesSpent: { a: 2.4, b: 'x', c: -3 },
    });
    expect(n).toEqual({
      hp: { current: 0, max: 1, temp: 1 },
      deathSaves: { successes: 3, failures: 0 },
      conditions: ['poisoned', 'prone'],
      exhaustion: 6,
      slotsSpent: { '1': 2, pact: 20 },
      resourcesSpent: { a: 2, c: 0 },
    });
  });
  it('keep an unset max HP as null and survive garbage', () => {
    expect(cleanNumbers({ hp: { current: 3, max: null, temp: 0 } }).hp.max).toBeNull();
    expect(cleanNumbers(undefined).hp).toEqual({ current: 0, max: null, temp: 0 });
  });
  it('at most 40 resources', () => {
    const many = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`r${i}`, 1]));
    expect(Object.keys(cleanNumbers({ resourcesSpent: many }).resourcesSpent)).toHaveLength(40);
  });
});

describe('from the character record', () => {
  it('summary: only name, species, class, subclass, level', () => {
    const s = summaryFromRecord({ name: 'Boris', speciesId: 'species-dwarf', classId: 'fighter', subclassId: null, level: 3 });
    expect(s).toEqual({ name: 'Boris', speciesId: 'species-dwarf', classId: 'fighter', subclassId: null, level: 3 });
    expect(cleanSummary({ name: 'x'.repeat(50), level: 30 })).toMatchObject({ level: 20, subclassId: null });
  });
  it('spent slots and uses from resources', () => {
    expect(
      spentFromResources({ 'slots:1': { spent: 2 }, 'slots:3': { spent: 0 }, 'pact-slots': { spent: 1 }, 'feature-wild-shape': { spent: 1, max: 2 } }),
    ).toEqual({ slotsSpent: { '1': 2, pact: 1 }, resourcesSpent: { 'feature-wild-shape': 1 } });
  });
});

describe('reading documents', () => {
  it('member', () => {
    const m = readMember({ ownerUid: 'u', name: 'B', speciesId: 's', classId: 'c', subclassId: null, level: 2, hp: { current: 5, max: 9, temp: 0 }, updatedAt: { toDate: () => new Date(0) }, updatedBy: 'u' });
    expect(m).toMatchObject({ ownerUid: 'u', level: 2, hp: { current: 5, max: 9, temp: 0 }, updatedAt: new Date(0) });
    expect(readMember({ name: 'no owner' })).toBeNull();
  });
  it('party', () => {
    expect(readParty({ name: 'P', joinCode: 'ABCDEF', dmUids: ['a', 3], memberUids: null, fight: null })).toEqual({
      name: 'P',
      joinCode: 'ABCDEF',
      dmUids: ['a'],
      memberUids: [],
      fight: null,
      createdAt: null,
    });
    expect(readParty(null)).toBeNull();
  });
  it('fight', () => {
    expect(readFight({ round: 2, order: [{ id: 'a', position: 1 }, { bad: 1 }], currentIndex: 7, turn: 4 })).toEqual({
      round: 2,
      order: [{ id: 'a', position: 1 }],
      currentIndex: 0,
      turn: 4,
    });
    expect(readFight(null)).toBeNull();
  });
  it('party name', () => {
    expect(cleanPartyName('  The   Red  Hand ')).toBe('The Red Hand');
  });
});

describe('fight (F9)', () => {
  const entries = [
    { id: 'c1', position: 3 },
    { id: DM_SPOT, position: 2 },
    { id: 'c2', position: 1 },
  ];
  it('orderProblem: everyone needs a different whole number', () => {
    expect(orderProblem(entries)).toBeNull();
    expect(orderProblem([])).toMatch(/Nobody/);
    expect(orderProblem([{ id: 'a', position: null }])).toMatch(/Give everyone a number/);
    expect(orderProblem([{ id: 'a', position: 0 }])).toMatch(/Give everyone/);
    expect(orderProblem([{ id: 'a', position: 1.5 }])).toMatch(/Give everyone/);
    expect(orderProblem([{ id: 'a', position: 2 }, { id: 'b', position: 2 }])).toMatch(/Two have number 2/);
  });
  it('starts sorted by number, round 1', () => {
    const f = newFight(entries);
    expect(f.order.map((e) => e.id)).toEqual(['c2', 'dm', 'c1']);
    expect(f).toMatchObject({ round: 1, currentIndex: 0, turn: 0 });
    expect(currentTurnId(f)).toBe('c2');
    expect(() => newFight([{ id: 'a', position: null }])).toThrow();
  });
  it('after the last it goes back to 1 and the round goes up', () => {
    let f = newFight(entries);
    f = advanceFight(advanceFight(f));
    expect(f).toMatchObject({ currentIndex: 2, round: 1, turn: 2 });
    f = advanceFight(f);
    expect(f).toMatchObject({ currentIndex: 0, round: 2, turn: 3 });
  });
  it('reorder keeps whose turn it is', () => {
    const f = advanceFight(newFight(entries)); // dm's turn
    const r = reorderFight(f, [...entries, { id: 'c3', position: 4 }]);
    expect(currentTurnId(r)).toBe(DM_SPOT);
    expect(r.turn).toBe(f.turn + 1);
    const gone = reorderFight(advanceFight(f), entries.filter((e) => e.id !== 'c1'));
    expect(gone.currentIndex).toBe(1);
  });
  it('late joiners go at the end; removed players drop out', () => {
    const f = newFight(entries);
    expect(withLateJoiners(f, ['c2', 'c3'])).toEqual([
      { id: 'c2', position: 1 },
      { id: DM_SPOT, position: 2 },
      { id: 'c3', position: 4 },
    ]);
  });
});

describe('fight roster (#38)', () => {
  const f0 = newFight([
    { id: 'c1', position: 1 },
    { id: DM_SPOT, position: 5 },
    { id: 'c2', position: 9 },
  ]);
  it('stores places 1..n whatever numbers were typed', () => {
    expect(f0.order).toEqual([
      { id: 'c1', position: 1 },
      { id: DM_SPOT, position: 2 },
      { id: 'c2', position: 3 },
    ]);
  });
  it('nothing to change: null', () => {
    expect(rosterFight(f0, ['c2', 'c1'])).toBeNull();
  });
  it('a joiner goes at the end; whose turn it is stays', () => {
    const f = advanceFight(f0); // DM's turn
    const r = rosterFight(f, ['c1', 'c2', 'c3'])!;
    expect(r.order.map((e) => [e.id, e.position])).toEqual([['c1', 1], [DM_SPOT, 2], ['c2', 3], ['c3', 4]]);
    expect(currentTurnId(r)).toBe(DM_SPOT);
    expect(r).toMatchObject({ round: 1, turn: f.turn + 1 });
  });
  it('a removed player drops out; if it was their turn, the next one plays', () => {
    const r = rosterFight(f0, ['c2'])!; // c1's turn, c1 removed
    expect(r.order.map((e) => [e.id, e.position])).toEqual([[DM_SPOT, 1], ['c2', 2]]);
    expect(currentTurnId(r)).toBe(DM_SPOT);
    expect(r.round).toBe(1);
    const before = rosterFight(advanceFight(f0), ['c2'])!; // DM's turn, c1 (before it) removed
    expect(currentTurnId(before)).toBe(DM_SPOT);
  });
  it('the last one removed on their turn: back to 1 and a new round', () => {
    const last = advanceFight(advanceFight(f0)); // c2's turn
    const r = rosterFight(last, ['c1'])!;
    expect(currentTurnId(r)).toBe('c1');
    expect(r).toMatchObject({ currentIndex: 0, round: 2 });
  });
  it('orderDraft: blanks before a fight, the order (with joiners) during one', () => {
    expect(orderDraft(null, ['c1', DM_SPOT])).toEqual({ c1: null, [DM_SPOT]: null });
    expect(orderDraft(f0, ['c1', 'c2', 'c3', DM_SPOT])).toEqual({ c1: 1, c2: 3, c3: 4, [DM_SPOT]: 2 });
  });
});
