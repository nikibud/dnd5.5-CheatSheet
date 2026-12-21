// @vitest-environment node
// Checks the committed beast data (public/data/beasts.json) against the issue #71 criteria.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { BeastFile } from '../src/data/beastSchema.ts';
import { validateBeastFile } from '../src/data/validateBeasts.ts';
import { canWildShape, filterBeasts, indexBeasts, NO_BEAST_FILTERS } from '../src/library/filterBeasts.ts';

const data = JSON.parse(readFileSync(new URL('../public/data/beasts.json', import.meta.url), 'utf8')) as BeastFile;
const byName = new Map(data.beasts.map((b) => [b.name, b]));

/**
 * Every beast named on the Wild Shape and Wild Companion pages of Boris's field guide
 * (Boris_Moonbound_Field_Guide.pdf, pages 8–12), with the CR the guide gives.
 */
const BORIS: [string, number][] = [
  // CR 0–1/4 · Druid level 2
  ['Rat', 0], ['Spider', 0], ['Cat', 0], ['Octopus', 0], ['Riding Horse', 0.25], ['Wolf', 0.25],
  ['Panther', 0.25], ['Giant Wolf Spider', 0.25], ['Giant Venomous Snake', 0.25], ['Giant Lizard', 0.25],
  ['Owl', 0], ['Bat', 0], ['Giant Bat', 0.25], ['Pteranodon', 0.25],
  // CR 1/2–1 · Moon Druid level 3
  ['Black Bear', 0.5], ['Crocodile', 0.5], ['Reef Shark', 0.5], ['Warhorse', 0.5], ['Brown Bear', 1],
  ['Dire Wolf', 1], ['Lion', 1], ['Tiger', 1], ['Giant Spider', 1], ['Giant Octopus', 1], ['Giant Toad', 1],
  ['Giant Hyena', 1],
  // CR 2–3 · Moon Druid levels 6 and 9
  ['Allosaurus', 2], ['Giant Boar', 2], ['Giant Constrictor Snake', 2], ['Hunter Shark', 2], ['Plesiosaurus', 2],
  ['Polar Bear', 2], ['Rhinoceros', 2], ['Saber-Toothed Tiger', 2], ['Ankylosaurus', 3], ['Giant Scorpion', 3],
  ['Killer Whale', 3],
  // CR 4–6 · Moon Druid levels 12, 15 and 18
  ['Elephant', 4], ['Giant Crocodile', 5], ['Giant Shark', 5], ['Triceratops', 5], ['Giant Squid', 6], ['Mammoth', 6],
  // Wild Companion (Find Familiar) forms
  ['Frog', 0], ['Hawk', 0], ['Lizard', 0], ['Raven', 0], ['Weasel', 0],
];

describe('public/data/beasts.json', () => {
  it('passes schema validation', () => {
    expect(validateBeastFile(data)).toEqual([]);
  });

  it('has every beast from Boris’s guide, at the CR the guide gives', () => {
    for (const [name, cr] of BORIS) expect(byName.get(name)?.cr, name).toBe(cr);
  });

  it('takes every SRD 5.2 Beast; only Octopus and Giant Squid are our own summaries', () => {
    expect(data.beasts.filter((b) => b.source === 'SRD 5.2')).toHaveLength(89);
    const extra = data.beasts.filter((b) => b.source !== 'SRD 5.2');
    expect(extra.map((b) => b.name).sort()).toEqual(['Giant Squid', 'Octopus']);
    for (const b of extra) expect(b.tags).toContain('extra');
  });

  it('has no Celestial Giant Eagle or Giant Elk (not Beasts in 2024)', () => {
    expect(byName.has('Giant Eagle')).toBe(false);
    expect(byName.has('Giant Elk')).toBe(false);
  });

  it('flags flying forms the guide says need Druid 8', () => {
    for (const name of ['Owl', 'Bat', 'Giant Bat', 'Pteranodon']) {
      expect(byName.get(name)!.speed.fly, name).toBeGreaterThan(0);
      expect(canWildShape(byName.get(name)!, 7, true), name).toBe(false);
      expect(canWildShape(byName.get(name)!, 8, false), name).toBe(true);
    }
  });

  it('Wild Shape at Druid 5 with Circle of the Moon: CR 1 or lower and no Fly Speed', () => {
    const shown = filterBeasts(indexBeasts(data.beasts), { ...NO_BEAST_FILTERS, druidLevel: 5, moon: true });
    for (const b of shown) {
      expect(b.cr, b.name).toBeLessThanOrEqual(1);
      expect(b.speed.fly ?? 0, b.name).toBe(0);
    }
    const names = shown.map((b) => b.name);
    for (const n of ['Brown Bear', 'Dire Wolf', 'Giant Spider', 'Wolf', 'Black Bear']) expect(names).toContain(n);
    for (const n of ['Owl', 'Giant Bat', 'Polar Bear', 'Giant Scorpion']) expect(names).not.toContain(n);
    // Everything the rules allow is shown.
    const allowed = data.beasts.filter((b) => b.cr <= 1 && !b.speed.fly);
    expect(shown).toHaveLength(allowed.length);
  });
});
