// Converts the SRD 5.2 monster list (5e-bits/5e-srd-api, src/2024/en/5e-SRD-Monsters.json) into
// beast stat blocks (src/data/beastSchema.ts) for public/data/beasts.json (#71). Used by
// scripts/build-beasts.ts; pure so it can be unit-tested.
import type { Ability } from '../../src/data/cardSchema.ts';
import { SCHEMA_VERSION } from '../../src/data/cardSchema.ts';
import type { Beast, BeastFile, SenseKind, Size, SpeedMode, StatEntry } from '../../src/data/beastSchema.ts';
import { SENSE_KINDS, SIZES, SPEED_MODES } from '../../src/data/beastSchema.ts';

interface BitsUsage {
  type: string;
  times?: number;
  dice?: string;
  min_value?: number;
}

interface BitsEntry {
  name: string;
  desc: string;
  usage?: BitsUsage;
}

/** The fields of a 5e-bits 2024 monster that we read. */
export interface BitsMonster {
  index: string;
  name: string;
  size: string;
  type: string;
  armor_class: { value: number }[];
  hit_points: number;
  hit_points_roll: string;
  speed: Record<string, string | boolean>;
  strength: number;
  dexterity: number;
  constitution: number;
  intelligence: number;
  wisdom: number;
  charisma: number;
  damage_resistances: string[];
  damage_immunities: string[];
  condition_immunities: { name: string }[];
  senses: Record<string, string | number>;
  challenge_rating: number;
  proficiencies: { value: number; proficiency: { name: string } }[];
  special_abilities?: BitsEntry[];
  actions?: BitsEntry[];
  bonus_actions?: BitsEntry[];
  reactions?: BitsEntry[];
}

export const BEAST_ATTRIBUTION = [
  'This work includes material from the System Reference Document 5.2.1 ("SRD 5.2.1") by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.',
  'Changes: stat blocks reformatted into cards. Beasts tagged "extra" are not in the SRD: their text is our own short summary, not a book\'s wording.',
  'Beast data prepared from 5e-bits/5e-srd-api (MIT License, Copyright (c) 2018-2020 Adrian Padua, Christopher Ward).',
];

const feet = (v: string | number | boolean | undefined): number | undefined => {
  if (typeof v === 'number') return v;
  if (typeof v !== 'string') return undefined;
  const m = /^(\d+)\s*ft/.exec(v);
  return m ? Number(m[1]) : undefined;
};

const cap = (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase());

/** "Web" + recharge 5 → "Web (Recharge 5–6)"; per day 1 → "Ink Cloud (1/Day)". */
function entryName(e: BitsEntry): string {
  const u = e.usage;
  if (!u) return e.name;
  if (u.type === 'recharge on roll' && u.min_value)
    return `${e.name} (Recharge ${u.min_value === 6 ? '6' : `${u.min_value}–6`})`;
  if (u.type === 'per day' && u.times) return `${e.name} (${u.times}/Day)`;
  return e.name;
}

const entries = (list: BitsEntry[] | undefined): StatEntry[] =>
  (list ?? []).map((e) => ({ name: entryName(e), text: e.desc.trim() }));

const ABILITY_SHORT: Record<string, Ability> = { STR: 'str', DEX: 'dex', CON: 'con', INT: 'int', WIS: 'wis', CHA: 'cha' };

export function isBeast(m: Pick<BitsMonster, 'type'>): boolean {
  return /\bbeasts?\b/i.test(m.type);
}

export function convertBeast(m: BitsMonster): { beast?: Beast; errors: string[] } {
  const errors: string[] = [];
  const size = SIZES.find((s) => s.toLowerCase() === m.size.toLowerCase()) as Size | undefined;
  if (!size) errors.push(`${m.index}: unknown size ${m.size}`);

  const speed: Partial<Record<SpeedMode, number>> = {};
  for (const [mode, v] of Object.entries(m.speed)) {
    if (mode === 'hover') continue;
    const ft = feet(v);
    if (!(SPEED_MODES as readonly string[]).includes(mode) || ft === undefined) errors.push(`${m.index}: speed ${mode}=${String(v)}`);
    else speed[mode as SpeedMode] = ft;
  }
  if (speed.walk === undefined) speed.walk = 0;

  // Special senses first, Passive Perception last, as a stat block lists them.
  const senses = {} as Partial<Record<SenseKind, number>> & { passivePerception: number };
  for (const [kind, v] of Object.entries(m.senses)) {
    if (kind === 'passive_perception') continue;
    const ft = feet(v);
    if (!(SENSE_KINDS as readonly string[]).includes(kind) || ft === undefined) errors.push(`${m.index}: sense ${kind}=${String(v)}`);
    else senses[kind as SenseKind] = ft;
  }
  senses.passivePerception = Number(m.senses.passive_perception);

  const skills: string[] = [];
  const saves: string[] = [];
  for (const p of m.proficiencies) {
    const [kind, what] = p.proficiency.name.split(':').map((s) => s.trim());
    const bonus = `${p.value >= 0 ? '+' : ''}${p.value}`;
    if (kind === 'Skill') skills.push(`${what} ${bonus}`);
    else if (kind === 'Saving Throw' && ABILITY_SHORT[what]) saves.push(`${cap(ABILITY_SHORT[what])} ${bonus}`);
  }

  const creatureType = m.type.toLowerCase() === 'beast' ? 'Beast' : cap(m.type).replace(/\bOf\b/, 'of');
  const bonusActions = entries(m.bonus_actions);
  const reactions = entries(m.reactions);
  const beast: Beast = {
    id: `beast-${m.index}`,
    name: m.name,
    size: size ?? 'Medium',
    creatureType,
    cr: m.challenge_rating,
    ac: m.armor_class[0]?.value ?? 0,
    hp: m.hit_points,
    hitDice: m.hit_points_roll.replace(/\s*([+-])\s*/, ' $1 '),
    speed: speed as Beast['speed'],
    abilities: {
      str: m.strength,
      dex: m.dexterity,
      con: m.constitution,
      int: m.intelligence,
      wis: m.wisdom,
      cha: m.charisma,
    },
    senses,
    ...(skills.length ? { skills } : {}),
    ...(saves.length ? { savingThrows: saves } : {}),
    ...(m.damage_resistances.length ? { resistances: m.damage_resistances.map(cap) } : {}),
    ...(m.damage_immunities.length ? { immunities: m.damage_immunities.map(cap) } : {}),
    ...(m.condition_immunities.length ? { conditionImmunities: m.condition_immunities.map((c) => c.name) } : {}),
    traits: entries(m.special_abilities),
    actions: entries(m.actions),
    ...(bonusActions.length ? { bonusActions } : {}),
    ...(reactions.length ? { reactions } : {}),
    source: 'SRD 5.2',
    tags: [],
  };
  return { beast, errors };
}

/** Every SRD beast plus the hand-written extras, sorted by name. */
export function buildBeastFile(monsters: BitsMonster[], extras: Beast[]): { file: BeastFile; errors: string[] } {
  const errors: string[] = [];
  const beasts: Beast[] = [];
  for (const m of monsters.filter(isBeast)) {
    const r = convertBeast(m);
    errors.push(...r.errors);
    if (r.beast) beasts.push(r.beast);
  }
  for (const x of extras) {
    if (beasts.some((b) => b.id === x.id || b.name === x.name))
      errors.push(`${x.id}: already in the SRD, remove it from data/extra/beasts.json`);
    beasts.push(x);
  }
  beasts.sort((a, b) => a.name.localeCompare(b.name));
  return { file: { schemaVersion: SCHEMA_VERSION, attribution: BEAST_ATTRIBUTION, beasts }, errors };
}
