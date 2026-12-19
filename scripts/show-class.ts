// Prints a class's level table with the cards gained at each level, for checking the rules data
// by eye (and for the PR/screenshots of issue #3).
//
//   node scripts/show-class.ts monk          # levels 1–20
//   node scripts/show-class.ts druid 1-5     # levels 1–5
//   node scripts/show-class.ts druid 1-5 circle-of-the-land

import { readFileSync } from 'node:fs';
import type { Card, CardFile, ClassId } from '../src/data/cardSchema.ts';
import type { RulesFile } from '../src/data/rulesSchema.ts';
import { classLevel, featuresAt, findClass, usesMax } from '../src/data/rules.ts';

const read = <T>(name: string) => JSON.parse(readFileSync(new URL(`../public/data/${name}`, import.meta.url), 'utf8')) as T;
const rules = read<RulesFile>('rules.json');
const cards = new Map<string, Card>(read<CardFile>('class-features.json').cards.map((c) => [c.id, c]));

const [classId = 'monk', range = '1-20', subclassId] = process.argv.slice(2);
const [from, to = from] = range.split('-').map(Number);
const info = findClass(rules, classId as ClassId);

const ord = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n] ?? 'th'}`;
const recharge = (c: Card) => {
  const u = c.uses!;
  if (u.recharge === 'short-rest') return 'Short/Long Rest';
  const extra = u.regainOnShortRest ? `, Short Rest: +${u.regainOnShortRest}` : u.shortRestFromLevel ? `, also Short Rest from L${u.shortRestFromLevel}` : '';
  return `Long Rest${extra}`;
};

console.log(`${info.name} (d${info.hitDie}, saves ${info.savingThrows.join('/').toUpperCase()}${info.spellcasting ? `, ${info.spellcasting.kind} caster (${info.spellcasting.ability.toUpperCase()})` : ''})`);
for (let level = from; level <= to; level++) {
  const row = classLevel(rules, info.id, level);
  const bits: string[] = [`PB +${row.proficiencyBonus}`];
  if (row.cantripsKnown !== undefined) bits.push(`cantrips ${row.cantripsKnown}`);
  if (row.preparedSpells !== undefined) bits.push(`prepared ${row.preparedSpells}`);
  if (row.spellSlots) bits.push(`slots ${row.spellSlots.map((n, i) => (n ? `${ord(i + 1)}:${n}` : '')).filter(Boolean).join(' ')}`);
  if (row.pactSlots) bits.push(`pact slots ${row.pactSlots.count} × ${ord(row.pactSlots.level)}`);
  for (const r of info.resources) if (row.resources?.[r.id] !== undefined) bits.push(`${r.label} ${row.resources[r.id]}`);
  console.log(`\nLevel ${level}: ${bits.join(' · ')}`);
  const ids = featuresAt(rules, info.id, level, subclassId);
  if (row.subclassFeature && !subclassId) ids.push('(subclass feature)');
  for (const id of ids) {
    const c = cards.get(id);
    if (!c) {
      console.log(`  • ${id}`);
      continue;
    }
    const n = c.uses ? usesMax(c.uses, { level }) : undefined;
    const amount = n ?? (c.uses && typeof c.uses.max === 'object' && 'abilityModifier' in c.uses.max ? `${c.uses.max.abilityModifier.toUpperCase()} mod` : '?');
    const uses = c.uses ? ` [${amount} ${c.uses.label ?? (n === 1 ? 'use' : 'uses')}, ${recharge(c)}]` : '';
    const spends = c.spends ? ` [spends ${c.spends.map((s) => `${s.amount} from ${cards.get(s.card)?.name ?? s.card}`).join(', ')}]` : '';
    console.log(`  • ${c.name} (${c.type}${c.category === 'subclass-feature' ? ', subclass' : ''})${uses}${spends}`);
  }
}
