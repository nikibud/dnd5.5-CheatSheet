import { describe, expect, it } from 'vitest';
import spells from '../../public/data/spells.json';
import classFeatures from '../../public/data/class-features.json';
import species from '../../public/data/species.json';
import backgrounds from '../../public/data/backgrounds.json';
import feats from '../../public/data/feats.json';
import weaponMastery from '../../public/data/weapon-mastery.json';
import type { Card } from '../data/cardSchema';
import { NO_FILTERS, cardContext, cardMatches, filterCards, indexCards, normalize, titleFromId, type LibraryFilters } from './filterCards';

const all = [spells, classFeatures, species, backgrounds, feats, weaponMastery].flatMap((f) => f.cards as Card[]);
const index = indexCards(all);
const names = new Map(all.map((c) => [c.id, c.name]));
const run = (f: Partial<LibraryFilters>) => filterCards(index, { ...NO_FILTERS, show2014: false, ...f });
const ids = (cards: Card[]) => cards.map((c) => c.id);

describe('Library filtering', () => {
  it('lists every card except the hidden 2014 ones by default, alphabetically', () => {
    const cards = run({});
    expect(all.length).toBeGreaterThan(650);
    expect(cards.length).toBe(all.length - 7); // the 7 Half-Elf/Half-Orc traits
    const keys = cards.map((c) => normalize(c.name));
    expect([...keys].sort((a, b) => a.localeCompare(b))).toEqual(keys);
    // Other 2014 cards are always there (with their tag on the card).
    expect(ids(cards)).toContain('feature-warlock-invocation-beast-speech-2014');
  });

  it('hides hidden-by-default 2014 cards unless show2014 is on; replaced 2014 cards are gone (#60)', () => {
    expect(ids(run({ query: 'feeblemind', show2014: true }))).toEqual([]);
    expect(ids(run({ query: 'branding', show2014: true }))).toEqual(['spell-branding-smite']);
    expect(ids(run({ query: 'dueling', show2014: true }))).toEqual(['feat-dueling']);
    expect(ids(run({ query: 'fey ancestry' }))).not.toContain('species-half-elf-fey-ancestry-2014');
    expect(ids(run({ query: 'fey ancestry', show2014: true }))).toContain('species-half-elf-fey-ancestry-2014');
    expect(run({ show2014: true }).length).toBe(all.length);
  });

  it('#60: finds spells by their PHB name too ("Bigby" finds Arcane Hand)', () => {
    expect(ids(run({ query: 'Bigby' }))).toEqual(['spell-arcane-hand']);
    expect(ids(run({ query: "bigby's hand" }))).toEqual(['spell-arcane-hand']);
    expect(ids(run({ query: 'leomund' }))).toEqual(['spell-secret-chest', 'spell-tiny-hut']);
    expect(ids(run({ query: 'Tasha’s' }))).toEqual(['spell-hideous-laughter', 'spell-tashas-bubbling-cauldron', 'spell-tashas-mind-whip']);
    // An alias that starts with the search ranks with names that start with it.
    expect(ids(run({ query: 'otiluke' }))).toEqual(['spell-freezing-sphere', 'spell-resilient-sphere']);
    expect(cardMatches({ name: 'Arcane Hand', aliases: ["Bigby's Hand"] }, 'bigby')).toBe(true);
    expect(cardMatches({ name: 'Arcane Hand' }, 'bigby')).toBe(false);
    expect(cardMatches({ name: 'Arcane Hand' }, '')).toBe(true);
  });

  it('searches by name, ignoring case, punctuation and curly quotes; prefix matches first', () => {
    const fire = run({ query: 'FIRE' }).map((c) => c.name);
    expect(fire.slice(0, 3)).toEqual(['Fire Bolt', 'Fire Shield', 'Fire Storm']);
    expect(fire).toContain('Delayed Blast Fireball');
    expect(fire.indexOf('Fireball')).toBeLessThan(fire.indexOf('Delayed Blast Fireball'));
    expect(run({ query: 'enlarge reduce' }).map((c) => c.name)).toEqual(['Enlarge/Reduce']);
    expect(run({ query: '  misty   step ' }).map((c) => c.name)).toEqual(['Misty Step']);
    expect(run({ query: 'zzzz' })).toEqual([]);
  });

  it('combines class, spell level and type with AND', () => {
    const druid1 = run({ classId: 'druid', spellLevel: 1 });
    expect(druid1.length).toBe(18);
    expect(druid1.every((c) => c.category === 'spell' && c.level === 1 && c.classes.includes('druid'))).toBe(true);
    expect(ids(druid1)).toContain('spell-goodberry');
    expect(ids(druid1)).not.toContain('spell-magic-missile'); // Wizard/Sorcerer only

    const cantrips = run({ spellLevel: 0 });
    expect(cantrips.every((c) => c.level === 0 && c.category === 'spell')).toBe(true);

    const monkBonus = run({ classId: 'monk', type: 'bonus-action' });
    expect(monkBonus.length).toBeGreaterThan(0);
    expect(monkBonus.every((c) => c.type === 'bonus-action' && c.classes.includes('monk'))).toBe(true);
    expect(monkBonus.map((c) => c.name)).toContain('Flurry of Blows');

    expect(run({ classId: 'druid', spellLevel: 1, query: 'good' }).map((c) => c.name)).toEqual(['Goodberry', 'Protection from Evil and Good']);
    // Spell level only matches spells.
    expect(run({ spellLevel: 1, type: 'passive' })).toEqual([]);
    expect(run({ type: 'reaction' }).every((c) => c.type === 'reaction')).toBe(true);
  });
});

describe('cardContext', () => {
  const byId = (id: string) => all.find((c) => c.id === id)!;
  it('says where a non-spell card comes from', () => {
    expect(cardContext(byId('spell-fireball'), names)).toBeUndefined();
    expect(cardContext(byId('feature-druid-wild-shape'), names)).toBe('Druid · level 2');
    expect(cardContext(byId('species-elf-darkvision'), names)).toBe('Elf trait');
    expect(cardContext(byId('weapon-mastery-graze'), names)).toBe('Weapon Mastery property');
    expect(cardContext(byId('species-half-orc-darkvision-2014'), names)).toBe('Half-Orc trait');
    const careful = all.find((c) => c.name === 'Careful Spell')!;
    expect(cardContext(careful, names)).toBe('Metamagic option · Sorcerer');
    const land = all.find((c) => c.category === 'subclass-feature' && c.grantedBy?.[0].id === 'circle-of-the-land')!;
    expect(cardContext(land, names)).toMatch(/^Circle of the Land \(Druid\) · level \d+$/);
    expect(cardContext(all.find((c) => c.name === 'Alert')!, names)).toBe('Origin feat');
  });

  it('titles ids', () => {
    expect(titleFromId('half-elf-2014')).toBe('Half-Elf');
    expect(titleFromId('warrior-of-the-open-hand')).toBe('Warrior of the Open Hand');
  });
});
