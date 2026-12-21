// #70: the SRD 5.2 weapons table (rules.json `weapons`) and the eight weapon mastery property
// cards (public/data/weapon-mastery.json). Pure functions, no I/O: scripts/build-rules.ts
// downloads the sources and writes the files.
//
// - 5e-bits 2024 Equipment            → which weapons, Simple/Martial, Melee/Ranged, damage, mastery
// - 5e-bits 2024 Weapon-Mastery-Properties → the mastery rules text (SRD 5.2.1, verbatim)
// - Open5e srd-2024 Weapon + WeaponPropertyAssignment → property details as printed
//   ("Versatile (1d10)", "Ammunition (Range 80/320; Arrow)") and a cross-check of the rest.

import type { Card, CardFile, ClassId } from '../../src/data/cardSchema.ts';
import { SCHEMA_VERSION } from '../../src/data/cardSchema.ts';
import type { MasteryProperty, WeaponInfo } from '../../src/data/rulesSchema.ts';
import { MASTERY_PROPERTIES, masteryCardId } from '../../src/data/rulesSchema.ts';

interface Ref {
  index: string;
  name: string;
}
export interface BitsWeapon {
  index: string;
  name: string;
  equipment_categories?: Ref[];
  damage?: { damage_dice: string; damage_type: Ref };
  properties?: Ref[];
  mastery?: Ref;
}
export interface BitsMastery {
  index: string;
  name: string;
  description: string;
}
export interface O5eWeapon {
  pk: string;
  fields: { name: string; is_simple: boolean; damage_dice: string; damage_type: string; range: number };
}
export interface O5eAssignment {
  fields: { detail: string | null; property: string; weapon: string };
}
export interface O5eProperty {
  pk: string;
  fields: { name: string; type: string | null; desc: string };
}

export interface WeaponSources {
  bitsEquipment: BitsWeapon[];
  bitsMastery: BitsMastery[];
  o5eWeapons: O5eWeapon[];
  o5eAssignments: O5eAssignment[];
  o5eProperties: O5eProperty[];
}

/** Classes with the Weapon Mastery feature (SRD 5.2.1), for the cards' "classes". */
export const MASTERY_CLASSES: ClassId[] = ['barbarian', 'fighter', 'paladin', 'ranger', 'rogue'];

/** When each property applies, shown as the card's "Use" line. Our own short wording. */
const TRIGGERS: Record<MasteryProperty, string> = {
  cleave: 'When you hit in melee',
  graze: 'When you miss',
  nick: 'Extra attack of a Light weapon',
  push: 'When you hit',
  sap: 'When you hit',
  slow: 'When you hit and deal damage',
  topple: 'When you hit',
  vex: 'When you hit and deal damage',
};

export const WEAPON_ATTRIBUTION = [
  'This work includes material from the System Reference Document 5.2.1 ("SRD 5.2.1") by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.',
  'Changes: text reformatted into cards; "summary" fields and the "Use" lines are new plain-English text written for this app.',
  'Rules data prepared from open5e/open5e-api (MIT License, Copyright (c) 2018 Ean Moody) and 5e-bits/5e-srd-api (MIT License, Copyright (c) 2018-2020 Adrian Padua, Christopher Ward), cross-checked against each other.',
];

const o5eId = (pk: string) => pk.replace(/^srd-2024_/, '');
const has = (w: BitsWeapon, category: string) => !!w.equipment_categories?.some((c) => c.index === category);

export interface WeaponsResult {
  weapons: WeaponInfo[];
  file: CardFile;
  errors: string[];
}

export function buildWeapons(src: WeaponSources, summaries: Record<string, string>): WeaponsResult {
  const errors: string[] = [];
  const o5e = new Map(src.o5eWeapons.map((w) => [o5eId(w.pk), w]));
  const propName = new Map(src.o5eProperties.map((p) => [p.pk, p.fields]));
  const weapons: WeaponInfo[] = [];

  for (const b of src.bitsEquipment.filter((e) => has(e, 'weapons') && e.mastery)) {
    const o = o5e.get(b.index);
    if (!o) {
      errors.push(`weapon ${b.index}: not in Open5e`);
      continue;
    }
    const mastery = b.mastery!.index as MasteryProperty;
    if (!MASTERY_PROPERTIES.includes(mastery)) errors.push(`weapon ${b.index}: unknown mastery "${mastery}"`);
    const category = has(b, 'simple-weapons') ? 'simple' : 'martial';
    if ((category === 'simple') !== o.fields.is_simple) errors.push(`weapon ${b.index}: Simple/Martial differs from Open5e`);
    const kind = has(b, 'ranged-weapons') ? 'ranged' : 'melee';
    if (!b.damage) {
      errors.push(`weapon ${b.index}: no damage`);
      continue;
    }
    if (b.damage.damage_dice !== o.fields.damage_dice) errors.push(`weapon ${b.index}: damage differs from Open5e`);
    if (b.damage.damage_type.index !== o.fields.damage_type) errors.push(`weapon ${b.index}: damage type differs from Open5e`);

    const assigned = src.o5eAssignments.filter((a) => a.fields.weapon === o.pk);
    const o5eMastery = assigned.map((a) => propName.get(a.fields.property)).find((p) => p?.type === 'Mastery');
    if (o5eMastery?.name.toLowerCase() !== mastery) errors.push(`weapon ${b.index}: mastery differs from Open5e`);
    const properties = assigned
      .map((a) => ({ p: propName.get(a.fields.property), detail: a.fields.detail }))
      .filter((x) => x.p && x.p.type !== 'Mastery')
      .map((x) => (x.detail ? `${x.p!.name} (${x.detail})` : x.p!.name))
      .sort();
    const bitsProps = (b.properties ?? []).map((p) => p.name.toLowerCase()).sort();
    const o5eProps = properties.map((p) => p.replace(/ \(.*$/, '').toLowerCase()).sort();
    if (bitsProps.join() !== o5eProps.join()) errors.push(`weapon ${b.index}: properties differ (${bitsProps} / ${o5eProps})`);

    weapons.push({
      id: b.index,
      name: b.name,
      category,
      kind,
      damage: b.damage.damage_dice,
      damageType: b.damage.damage_type.name,
      properties,
      mastery,
    });
  }
  weapons.sort((a, b) => a.name.localeCompare(b.name));
  if (weapons.length !== src.o5eWeapons.length) errors.push(`${weapons.length} weapons from 5e-bits, ${src.o5eWeapons.length} in Open5e`);

  const cards: Card[] = [];
  for (const property of MASTERY_PROPERTIES) {
    const m = src.bitsMastery.find((x) => x.index === property);
    const id = masteryCardId(property);
    if (!m) {
      errors.push(`mastery ${property}: no rules text`);
      continue;
    }
    const o5eText = src.o5eProperties.find((p) => p.pk === `srd-2024_${property}-mastery`)?.fields.desc;
    if (o5eText?.trim() !== m.description.trim()) errors.push(`mastery ${property}: text differs from Open5e`);
    const summary = summaries[id];
    if (!summary) errors.push(`${id}: no summary in data/summaries/weapon-mastery.json`);
    const list = weapons.filter((w) => w.mastery === property).map((w) => w.name);
    cards.push({
      id,
      category: 'other',
      name: m.name,
      // On the Actions tab, next to the attacks it changes; it costs nothing (like Action Surge).
      type: 'action',
      actionCost: 'none',
      castingTime: TRIGGERS[property],
      concentration: false,
      classes: [...MASTERY_CLASSES],
      level: 1,
      summary: summary ?? '',
      fullText: `${m.description.trim()}\n\n**Weapons with ${m.name}:** ${list.join(', ')}.`,
      source: 'SRD 5.2',
      tags: ['weapon-mastery'],
    });
  }
  for (const id of Object.keys(summaries)) if (!cards.some((c) => c.id === id)) errors.push(`summary for unknown card "${id}"`);

  return { weapons, file: { schemaVersion: SCHEMA_VERSION, attribution: WEAPON_ATTRIBUTION, cards }, errors };
}
