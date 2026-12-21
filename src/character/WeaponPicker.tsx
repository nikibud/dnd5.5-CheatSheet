// #70: pick weapons for Weapon Mastery. A plain checkbox list (ChoiceList's CheckList) grouped
// Simple Melee / Simple Ranged / Martial Melee / Martial Ranged, each row showing the mastery
// property, damage and properties. Used by character creation and Level Up, and meant to be
// reused by "edit after creation" (#76): it knows nothing about drafts or records.
import type { WeaponInfo } from '../data/rulesSchema.ts';
import { CheckList } from './ChoiceList.tsx';

const GROUPS: [WeaponInfo['category'], WeaponInfo['kind'], string][] = [
  ['simple', 'melee', 'Simple melee'],
  ['simple', 'ranged', 'Simple ranged'],
  ['martial', 'melee', 'Martial melee'],
  ['martial', 'ranged', 'Martial ranged'],
];

const capital = (s: string) => s[0].toUpperCase() + s.slice(1);

/** "2d6 Slashing · Heavy, Two-Handed" */
export function weaponLine(w: WeaponInfo): string {
  return [`${w.damage} ${w.damageType}`, w.properties.join(', ')].filter(Boolean).join(' · ');
}

export function WeaponPicker(props: {
  /** The weapons that may be picked (e.g. rules.ts masteryWeapons). */
  weapons: WeaponInfo[];
  /** Picked weapon ids. */
  values: string[];
  max: number;
  onChange: (ids: string[]) => void;
  legend?: string;
}) {
  const items = GROUPS.flatMap(([category, kind, group]) =>
    props.weapons
      .filter((w) => w.category === category && w.kind === kind)
      .map((w) => ({
        value: w.id,
        label: w.name,
        group,
        hint: (
          <>
            <span class="weapon-mastery-name">{capital(w.mastery)}</span> · {weaponLine(w)}
          </>
        ),
      })),
  );
  return (
    <CheckList
      legend={props.legend ?? 'Mastered weapons'}
      noun={props.max === 1 ? 'weapon' : 'weapons'}
      max={props.max}
      values={props.values}
      onChange={props.onChange}
      items={items}
    />
  );
}
