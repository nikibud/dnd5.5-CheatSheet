import { describe, expect, it } from 'vitest';
import { buildBeastFile, convertBeast, isBeast, type BitsMonster } from './beasts.ts';
import { validateBeastFile } from '../../src/data/validateBeasts.ts';

const monster = (over: Partial<BitsMonster> = {}): BitsMonster => ({
  index: 'giant-spider',
  name: 'Giant Spider',
  size: 'Large',
  type: 'beast',
  armor_class: [{ value: 14 }],
  hit_points: 26,
  hit_points_roll: '4d10+4',
  speed: { walk: '30 ft.', climb: '30 ft.' },
  strength: 14,
  dexterity: 16,
  constitution: 12,
  intelligence: 2,
  wisdom: 11,
  charisma: 4,
  damage_resistances: [],
  damage_immunities: [],
  condition_immunities: [],
  senses: { darkvision: '60 ft.', passive_perception: 14 },
  challenge_rating: 1,
  proficiencies: [
    { value: 4, proficiency: { name: 'Skill: Perception' } },
    { value: 2, proficiency: { name: 'Saving Throw: DEX' } },
  ],
  special_abilities: [{ name: 'Spider Climb', desc: 'Climbs ceilings.' }],
  actions: [
    { name: 'Bite', desc: 'Melee Attack Roll: +5, reach 5 ft.' },
    { name: 'Web', desc: 'Dexterity Saving Throw: DC 13.', usage: { type: 'recharge on roll', dice: '1d6', min_value: 5 } },
  ],
  reactions: [{ name: 'Ink Cloud', desc: 'Ink.', usage: { type: 'per day', times: 1 } }],
  ...over,
});

describe('convertBeast', () => {
  it('turns a 5e-bits monster into a beast stat block', () => {
    const { beast, errors } = convertBeast(monster());
    expect(errors).toEqual([]);
    expect(beast).toMatchObject({
      id: 'beast-giant-spider',
      size: 'Large',
      creatureType: 'Beast',
      cr: 1,
      ac: 14,
      hp: 26,
      hitDice: '4d10 + 4',
      speed: { walk: 30, climb: 30 },
      senses: { darkvision: 60, passivePerception: 14 },
      skills: ['Perception +4'],
      savingThrows: ['Dex +2'],
      traits: [{ name: 'Spider Climb', text: 'Climbs ceilings.' }],
      source: 'SRD 5.2',
    });
    expect(beast!.actions.map((a) => a.name)).toEqual(['Bite', 'Web (Recharge 5–6)']);
    expect(beast!.reactions!.map((a) => a.name)).toEqual(['Ink Cloud (1/Day)']);
    expect(Object.keys(beast!.senses)).toEqual(['darkvision', 'passivePerception']);
  });

  it('names swarms "Swarm of Tiny Beasts" and keeps their immunities', () => {
    const { beast } = convertBeast(
      monster({
        index: 'swarm-of-rats',
        name: 'Swarm of Rats',
        type: 'swarm of tiny beasts',
        damage_resistances: ['bludgeoning'],
        condition_immunities: [{ name: 'Prone' }],
      }),
    );
    expect(beast!.creatureType).toBe('Swarm of Tiny Beasts');
    expect(beast!.resistances).toEqual(['Bludgeoning']);
    expect(beast!.conditionImmunities).toEqual(['Prone']);
  });

  it('reports speeds it cannot read', () => {
    expect(convertBeast(monster({ speed: { walk: 'fast' } })).errors).toHaveLength(1);
  });
});

describe('buildBeastFile', () => {
  it('keeps only Beasts, adds extras, sorts by name and validates', () => {
    const dragon = monster({ index: 'red-dragon', name: 'Red Dragon', type: 'dragon' });
    const extra = { ...convertBeast(monster({ index: 'octopus', name: 'Octopus' })).beast!, source: 'MM 2025' as const, tags: ['extra'] };
    const { file, errors } = buildBeastFile([monster(), dragon], [extra]);
    expect(errors).toEqual([]);
    expect(file.beasts.map((b) => b.name)).toEqual(['Giant Spider', 'Octopus']);
    expect(validateBeastFile(file)).toEqual([]);
    expect(isBeast(dragon)).toBe(false);
  });

  it('refuses an extra beast that the SRD already has', () => {
    const { errors } = buildBeastFile([monster()], [convertBeast(monster()).beast!]);
    expect(errors[0]).toContain('already in the SRD');
  });
});
