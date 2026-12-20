// #36 (F7): the DM's changes at the party table.
import { describe, expect, it } from 'vitest';
import { data } from '../character/testData';
import { EMPTY_NUMBERS, type MemberDoc } from './model';
import { dmSlotRows, dmUseRows, removeDeviceFor, withCondition, withExhaustion, withSlotSpent, withUseSpent } from './dmActions';
import { changedUnits, patchFor, toUnits } from './sync';

const member = (over: Partial<MemberDoc> = {}): MemberDoc => ({
  ...EMPTY_NUMBERS,
  hp: { current: 24, max: 31, temp: 0 },
  name: 'Mira',
  speciesId: 'elf',
  classId: 'druid',
  subclassId: null,
  level: 5,
  ownerUid: 'u1',
  updatedAt: null,
  updatedBy: 'u1',
  ...over,
});

describe('conditions and Exhaustion', () => {
  it('adds and removes a condition, in the rules order, and writes only that one (arrayUnion)', () => {
    const m = member({ conditions: ['prone'] });
    const next = withCondition(m, 'blinded', true);
    expect(next.conditions).toEqual(['blinded', 'prone']);
    const keys = changedUnits(toUnits(m), toUnits(next));
    expect(patchFor(keys, toUnits(next))).toEqual([{ path: ['conditions'], add: ['blinded'] }]);
    expect(withCondition(next, 'prone', false).conditions).toEqual(['blinded']);
  });
  it('Exhaustion stays 0–6', () => {
    expect(withExhaustion(member(), 3).exhaustion).toBe(3);
    expect(withExhaustion(member(), 9).exhaustion).toBe(6);
    expect(withExhaustion(member(), -1).exhaustion).toBe(0);
  });
  it('keeps HP and everything else', () => {
    const m = member({ hp: { current: 5, max: 31, temp: 4 }, slotsSpent: { '1': 2 }, resourcesSpent: { x: 1 } });
    const next = withExhaustion(withCondition(m, 'poisoned', true), 2);
    expect(next).toMatchObject({ hp: m.hp, slotsSpent: m.slotsSpent, resourcesSpent: m.resourcesSpent });
  });
});

describe('slots and uses', () => {
  it('slots: from 0 to the class table count; 0 removes the key', () => {
    const m = member({ slotsSpent: { '1': 3 } });
    expect(withSlotSpent(m, '1', 4, 4).slotsSpent).toEqual({ '1': 4 });
    expect(withSlotSpent(m, '1', 5, 4).slotsSpent).toEqual({ '1': 4 });
    expect(withSlotSpent(m, '1', 0, 4).slotsSpent).toEqual({});
    expect(withSlotSpent(m, 'pact', 30, null).slotsSpent.pact).toBe(20);
  });
  it('uses: capped at a known max, otherwise only at 0 and the rules limit', () => {
    expect(withUseSpent(member(), 'feature-druid-wild-shape', 3, 2).resourcesSpent).toEqual({ 'feature-druid-wild-shape': 2 });
    expect(withUseSpent(member(), 'feat-lucky', 7, null).resourcesSpent).toEqual({ 'feat-lucky': 7 });
    expect(withUseSpent(member({ resourcesSpent: { a: 1 } }), 'a', -1, null).resourcesSpent).toEqual({});
  });
  it('the DM sees the class pools with their max (from class, subclass, level), then other spent pools as "used"', () => {
    const rows = dmUseRows(member({ resourcesSpent: { 'feature-druid-wild-shape': 1, 'species-trait-x': 2 } }), data);
    expect(rows[0]).toMatchObject({ id: 'feature-druid-wild-shape', name: 'Wild Shape', used: 1, max: 2 });
    expect(rows.at(-1)).toMatchObject({ id: 'species-trait-x', used: 2, max: null });
    // Bardic Inspiration's size is a Charisma modifier: not known online.
    expect(dmUseRows(member({ classId: 'bard' }), data).find((r) => r.id === 'feature-bard-bardic-inspiration')?.max).toBeNull();
    // Without rules data: the spent ones only.
    expect(dmUseRows(member({ resourcesSpent: { 'feature-druid-wild-shape': 1 } }), null)).toEqual([
      { id: 'feature-druid-wild-shape', name: 'Druid Wild Shape', used: 1, max: null, unit: 'uses' },
    ]);
  });
  it('slot rows: every level of the class table, Pact Magic for Warlocks', () => {
    expect(dmSlotRows(member(), data).map((s) => [s.key, s.total])).toEqual([['1', 4], ['2', 3], ['3', 2]]);
    expect(dmSlotRows(member({ classId: 'warlock' }), data).map((s) => s.key)).toEqual(['pact']);
    expect(dmSlotRows(member({ classId: 'fighter' }), data)).toEqual([]);
  });
});

describe('removeDeviceFor', () => {
  const seat = (id: string, ownerUid: string) => ({ id, member: member({ ownerUid }) });
  it("the owner's phone leaves too, unless it has another character at the table", () => {
    expect(removeDeviceFor([seat('c1', 'u1'), seat('c2', 'u2')], 'c1')).toBe('u1');
    expect(removeDeviceFor([seat('c1', 'u1'), seat('c2', 'u1')], 'c1')).toBeUndefined();
    expect(removeDeviceFor([], 'c1')).toBeUndefined();
  });
});
