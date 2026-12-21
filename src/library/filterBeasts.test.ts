import { describe, expect, it } from 'vitest';
import type { Beast } from '../data/beastSchema';
import {
  NO_BEAST_FILTERS,
  canWildShape,
  crOptions,
  filterBeasts,
  hasActiveBeastFilters,
  indexBeasts,
  wildShapeLimit,
  wildShapeRuleText,
} from './filterBeasts';

const beast = (name: string, cr: number, fly?: number): Beast => ({
  id: `beast-${name.toLowerCase().replace(/ /g, '-')}`,
  name,
  size: 'Medium',
  creatureType: 'Beast',
  cr,
  ac: 12,
  hp: 10,
  hitDice: '3d8',
  speed: fly ? { walk: 10, fly } : { walk: 30 },
  abilities: { str: 10, dex: 10, con: 10, int: 2, wis: 10, cha: 5 },
  senses: { passivePerception: 10 },
  traits: [],
  actions: [{ name: 'Bite', text: 'Bite.' }],
  source: 'SRD 5.2',
  tags: [],
});

const WOLF = beast('Wolf', 0.25);
const OWL = beast('Owl', 0, 60);
const BEAR = beast('Brown Bear', 1);
const POLAR = beast('Polar Bear', 2);
const APE = beast('Ape', 0.5);
const ALL = [WOLF, OWL, BEAR, POLAR, APE];

describe('wildShapeLimit (2024 rules)', () => {
  it('has no Wild Shape before Druid level 2', () => {
    expect(wildShapeLimit(1, false)).toBeUndefined();
    expect(wildShapeLimit(1, true)).toBeUndefined();
  });

  it('follows the Druid table: CR 1/4 at 2, 1/2 at 4, 1 with flying at 8', () => {
    expect(wildShapeLimit(2, false)).toEqual({ maxCr: 0.25, fly: false });
    expect(wildShapeLimit(3, false)).toEqual({ maxCr: 0.25, fly: false });
    expect(wildShapeLimit(4, false)).toEqual({ maxCr: 0.5, fly: false });
    expect(wildShapeLimit(7, false)).toEqual({ maxCr: 0.5, fly: false });
    expect(wildShapeLimit(8, false)).toEqual({ maxCr: 1, fly: true });
    expect(wildShapeLimit(20, false)).toEqual({ maxCr: 1, fly: true });
  });

  it('Circle Forms: Druid level ÷ 3 rounded down, minimum 1; flying still from 8 (Boris’s table)', () => {
    const table: [number, number, boolean][] = [
      [3, 1, false], [4, 1, false], [5, 1, false], [6, 2, false], [8, 2, true], [9, 3, true],
      [12, 4, true], [15, 5, true], [17, 5, true], [18, 6, true], [20, 6, true],
    ];
    for (const [lvl, maxCr, fly] of table) expect(wildShapeLimit(lvl, true), `level ${lvl}`).toEqual({ maxCr, fly });
  });

  it('ignores the Moon switch at level 2 (no circle yet)', () => {
    expect(wildShapeLimit(2, true)).toEqual({ maxCr: 0.25, fly: false });
  });

  it('describes the limit in words', () => {
    expect(wildShapeRuleText(5, true)).toBe('Druid 5, Circle of the Moon: CR 1 or lower, no Fly Speed.');
    expect(wildShapeRuleText(2, false)).toBe('Druid 2: CR 1/4 or lower, no Fly Speed.');
    expect(wildShapeRuleText(8, false)).toBe('Druid 8: CR 1 or lower, flying allowed.');
  });
});

describe('canWildShape', () => {
  it('checks CR and the Fly Speed rule', () => {
    expect(canWildShape(WOLF, 2, false)).toBe(true);
    expect(canWildShape(OWL, 2, false)).toBe(false);
    expect(canWildShape(OWL, 8, false)).toBe(true);
    expect(canWildShape(BEAR, 5, false)).toBe(false);
    expect(canWildShape(BEAR, 5, true)).toBe(true);
    expect(canWildShape(POLAR, 5, true)).toBe(false);
    expect(canWildShape(POLAR, 6, true)).toBe(true);
    expect(canWildShape(WOLF, 1, true)).toBe(false);
  });
});

describe('filterBeasts', () => {
  const index = indexBeasts(ALL);

  it('lists everything alphabetically without filters', () => {
    expect(filterBeasts(index, NO_BEAST_FILTERS).map((b) => b.name)).toEqual(['Ape', 'Brown Bear', 'Owl', 'Polar Bear', 'Wolf']);
    expect(hasActiveBeastFilters(NO_BEAST_FILTERS)).toBe(false);
  });

  it('searches by name, prefix matches first', () => {
    expect(filterBeasts(index, { ...NO_BEAST_FILTERS, query: 'bear' }).map((b) => b.name)).toEqual(['Brown Bear', 'Polar Bear']);
    expect(filterBeasts(index, { ...NO_BEAST_FILTERS, query: 'po' }).map((b) => b.name)).toEqual(['Polar Bear']);
  });

  it('filters by exact CR', () => {
    expect(filterBeasts(index, { ...NO_BEAST_FILTERS, cr: 0.25 }).map((b) => b.name)).toEqual(['Wolf']);
  });

  it('filters by Wild Shape level, with and without Circle of the Moon', () => {
    const at = (druidLevel: number, moon: boolean) =>
      filterBeasts(index, { ...NO_BEAST_FILTERS, druidLevel, moon }).map((b) => b.name);
    expect(at(5, false)).toEqual(['Ape', 'Wolf']);
    expect(at(5, true)).toEqual(['Ape', 'Brown Bear', 'Wolf']);
    expect(at(8, false)).toEqual(['Ape', 'Brown Bear', 'Owl', 'Wolf']);
  });

  it('lists each CR once, ascending', () => {
    expect(crOptions(ALL)).toEqual([0, 0.25, 0.5, 1, 2]);
  });
});
