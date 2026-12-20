import { describe, expect, it } from 'vitest';
import druidTips from '../../data/tactics/druid.json';
import { characterCards } from '../character/characterTabs.ts';
import { data } from '../character/testData.ts';
import { druid5 } from '../character/testCharacters.ts';
import type { CharacterRecord } from '../character/schema.ts';
import { ownedCards, tacticsFor, type TacticsGroup } from './engine.ts';
import { tipCards, type TacticsFile } from './tacticsSchema.ts';
import { boris, borisWithEntangle } from './testBoris.ts';
import { druid1 } from './testDruid1.ts';

const file = druidTips as TacticsFile;
const groupsFor = (r: CharacterRecord, f: TacticsFile = file) => tacticsFor(f, r, ownedCards(characterCards(r, data)), data.cards);
const shownIds = (groups: TacticsGroup[]) => groups.flatMap((g) => g.tips.map((t) => t.tip.id));
const text = (g: TacticsGroup) => g.tips.map((t) => t.parts.map((p) => (p.kind === 'text' ? p.text : `[${p.label}]`)).join(''));

describe('tactics engine', () => {
  it('Boris with Entangle prepared sees "Open with Entangle, then Wild Shape"', () => {
    const groups = groupsFor(borisWithEntangle());
    const opening = groups.find((g) => g.group === 'opening')!;
    expect(text(opening)[0]).toMatch(/^Open with \[Entangle\], then use \[Wild Shape\] as a Bonus Action/);
    const link = opening.tips[0].parts.find((p) => p.kind === 'card' && p.card.id === 'spell-entangle');
    expect(link).toBeTruthy();
  });

  it('without Entangle that tip is hidden, and so is every other tip naming a card he lacks', () => {
    const groups = groupsFor(boris());
    const ids = shownIds(groups);
    expect(ids).not.toContain('moon-open-entangle-shape');
    expect(ids).not.toContain('druid-open-entangle');
    // Tips built on cards he has still show: the Circle spells and Wild Shape.
    expect(ids).toEqual(expect.arrayContaining(['moon-open-shape-first', 'moon-open-moonbeam', 'moon-trouble-cure-self', 'moon-ooc-short-rest']));
    const owned = new Set(characterCards(boris(), data).map((c) => c.id));
    for (const g of groups) for (const t of g.tips) for (const id of tipCards(t.tip)) expect(owned.has(id), `${t.tip.id} → ${id}`).toBe(true);
  });

  it('shows only tips up to the character’s level', () => {
    const ids = shownIds(groupsFor(borisWithEntangle()));
    expect(ids).not.toContain('moon-open-fount'); // level 7
    expect(ids).not.toContain('moon-turn-concentration'); // level 6
    const all = file.tips.filter((t) => ids.includes(t.id));
    expect(Math.max(...all.map((t) => t.minLevel))).toBeLessThanOrEqual(5);
  });

  it('a level 1 Druid sees no Wild Shape tips and no subclass tips', () => {
    const groups = groupsFor(druid1(data));
    const tips = groups.flatMap((g) => g.tips);
    expect(tips.length).toBeGreaterThan(0);
    for (const t of tips) {
      expect(tipCards(t.tip)).not.toContain('feature-druid-wild-shape');
      expect(t.tip.subclass).toBeUndefined();
      expect(t.tip.minLevel).toBe(1);
    }
  });

  it('a group with no usable tips shows a general tip naming a card type', () => {
    const opening = groupsFor(druid1(data)).find((g) => g.group === 'opening')!;
    expect(opening.tips).toEqual([]);
    expect(opening.fallback).toBe('Open with a spell that makes enemies easier for your party to hit.');
    expect(opening.fallbackSummary).toBe('Make enemies easy to hit');
    // Groups with tips have no fallback.
    const trouble = groupsFor(druid1(data)).find((g) => g.group === 'trouble')!;
    expect(trouble.tips.length).toBeGreaterThan(0);
    expect(trouble.fallback).toBeUndefined();
    expect(trouble.fallbackSummary).toBeUndefined();
  });

  it('the fallback comes from a subclass tip first', () => {
    const noCards: TacticsFile = { ...file, tips: file.tips.map((t) => ({ ...t, requires: ['spell-wish'] })) };
    const opening = groupsFor(boris(), noCards).find((g) => g.group === 'opening')!;
    expect(opening.tips).toEqual([]);
    expect(opening.fallback).toBe('Open with a spell that holds enemies in place, then change shape with your Bonus Action.');
    expect(opening.fallbackSummary).toBe('Hold them, then change shape');
  });

  it('another subclass’s tips never show (Circle of the Land Druid 5)', () => {
    const ids = shownIds(groupsFor(druid5(data)));
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.some((id) => id.startsWith('moon-'))).toBe(false);
    expect(ids).toContain('druid-open-entangle');
  });

  it('a custom card with the same name as a rules card counts as having it', () => {
    const b = boris();
    const entangle = data.cards.get('spell-entangle')!;
    const custom = { ...entangle, id: 'custom-my-entangle', source: 'Custom' as const };
    const groups = groupsFor({ ...b, customCards: [...b.customCards, custom] });
    const tip = groups.flatMap((g) => g.tips).find((t) => t.tip.id === 'moon-open-entangle-shape')!;
    expect(tip).toBeTruthy();
    const link = tip.parts.find((p) => p.kind === 'card' && p.label === 'Entangle');
    expect(link?.kind === 'card' && link.card.id).toBe('custom-my-entangle');
  });

  it('maxLevel hides advice past a level; {id|label} shows other words; other classes get nothing', () => {
    const mini: TacticsFile = {
      schemaVersion: 1,
      classId: 'druid',
      tips: [
        { id: 'a', group: 'opening', minLevel: 1, maxLevel: 4, summary: 'Early', text: 'Early {spell-entangle|vines}.', fallbackSummary: 'x', fallback: 'x' },
        { id: 'b', group: 'opening', minLevel: 1, summary: 'Always', text: 'Always.', fallbackSummary: 'y', fallback: 'y' },
      ],
    };
    const g = groupsFor(borisWithEntangle(), mini)[0];
    expect(g.tips.map((t) => t.tip.id)).toEqual(['b']);
    const low = groupsFor({ ...borisWithEntangle(), level: 4 }, mini)[0];
    expect(text(low)).toEqual(['Early [vines].', 'Always.']);
    expect(groupsFor({ ...boris(), classId: 'monk' })).toEqual([]);
  });
});
