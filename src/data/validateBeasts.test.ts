import { describe, expect, it } from 'vitest';
import beastsRaw from '../../public/data/beasts.json?raw';
import type { BeastFile } from './beastSchema';
import { crLabel } from './beastSchema';
import { isBeastFile, validateBeast, validateBeastFile } from './validateBeasts';

const file = JSON.parse(beastsRaw) as BeastFile;
const wolf = file.beasts.find((b) => b.id === 'beast-wolf')!;

describe('validateBeasts', () => {
  it('accepts the committed file', () => {
    expect(isBeastFile(file)).toBe(true);
    expect(validateBeastFile(file)).toEqual([]);
  });

  it('rejects broken beasts', () => {
    expect(validateBeast({ ...wolf, id: 'wolf' })[0]).toContain('"id"');
    expect(validateBeast({ ...wolf, cr: 0.3 })[0]).toContain('"cr"');
    expect(validateBeast({ ...wolf, creatureType: 'Celestial' })[0]).toContain('Beast');
    expect(validateBeast({ ...wolf, speed: { walk: 40, teleport: 30 } })[0]).toContain('speed.teleport');
    expect(validateBeast({ ...wolf, actions: [] })[0]).toContain('"actions"');
    expect(validateBeast({ ...wolf, source: 'MM 2025' })[0]).toContain('"extra"');
    expect(validateBeast({ ...wolf, abilities: { ...wolf.abilities, str: 0 } })[0]).toContain('abilities.str');
  });

  it('rejects duplicate ids', () => {
    expect(validateBeastFile({ ...file, beasts: [wolf, wolf] })).toEqual(['beast-wolf: duplicate id']);
  });

  it('writes fractional CRs as fractions', () => {
    expect([0, 0.125, 0.25, 0.5, 1, 6].map(crLabel)).toEqual(['0', '1/8', '1/4', '1/2', '1', '6']);
  });
});
