// Converts the SRD spell datasets into app cards. Pure functions only (no I/O) so they can be
// unit-tested; scripts/build-spells.ts does the downloading and file writing.
//
// Inputs:
// - 5e-bits 2024 spells (SRD 5.2.1 text, paragraphs/tables/stat blocks kept)  → main source
// - Open5e srd-2024 spells → cross-check of name/level/classes/concentration/ritual, and the
//   bold sub-headings it marks up ("**Audible Alarm.**") which 5e-bits leaves as plain text
// - 5e-bits 2014 spells (SRD 5.1) → whole-card fallback for spells SRD 5.2 does not have

import type { Card, CardFile, ClassId, SpellComponent, SpellSchool } from '../../src/data/cardSchema.ts';
import { SCHEMA_VERSION } from '../../src/data/cardSchema.ts';

export interface BitsRef {
  index: string;
  name: string;
}

export interface Bits2024Spell {
  index: string;
  name: string;
  level: number;
  school: BitsRef;
  classes: BitsRef[];
  casting_time: string;
  ritual: boolean;
  range: string;
  components: SpellComponent[];
  material?: string;
  duration: string;
  concentration: boolean;
  description: string;
  higher_level?: string;
}

export interface Bits2014Spell {
  index: string;
  name: string;
  level: number;
  school: BitsRef;
  classes: BitsRef[];
  casting_time: string;
  ritual: boolean;
  range: string;
  components: SpellComponent[];
  material?: string;
  duration: string;
  concentration: boolean;
  desc: string[];
  higher_level?: string[];
}

export interface Open5eSpell {
  pk: string;
  fields: {
    name: string;
    desc: string;
    level: number;
    ritual: boolean;
    concentration: boolean;
    classes: string[];
    higher_level?: string | null;
  };
}

/**
 * Spell ids (without the "spell-" prefix) whose 2024 replacement has a different name. Since #60
 * these 2014 spells are left out; saved characters move to the 2024 card through
 * REPLACED_CARD_IDS (src/data/idMigrations.ts).
 */
export const REPLACED_IN_2024: Record<string, string> = {
  feeblemind: 'befuddlement',
};

/**
 * PHB 2024 names of spells the SRD renamed (it leaves out the wizards' names), keyed by spell id.
 * They become the cards' `aliases`, so a search for "Bigby" finds Arcane Hand.
 */
export const PHB_SPELL_NAMES: Record<string, string> = {
  'spell-acid-arrow': "Melf's Acid Arrow",
  'spell-arcane-hand': "Bigby's Hand",
  'spell-arcane-sword': "Mordenkainen's Sword",
  'spell-arcanists-magic-aura': "Nystul's Magic Aura",
  'spell-black-tentacles': "Evard's Black Tentacles",
  'spell-faithful-hound': "Mordenkainen's Faithful Hound",
  'spell-floating-disk': "Tenser's Floating Disk",
  'spell-freezing-sphere': "Otiluke's Freezing Sphere",
  'spell-hideous-laughter': "Tasha's Hideous Laughter",
  'spell-instant-summons': "Drawmij's Instant Summons",
  'spell-irresistible-dance': "Otto's Irresistible Dance",
  'spell-magnificent-mansion': "Mordenkainen's Magnificent Mansion",
  'spell-private-sanctum': "Mordenkainen's Private Sanctum",
  'spell-resilient-sphere': "Otiluke's Resilient Sphere",
  'spell-secret-chest': "Leomund's Secret Chest",
  'spell-telepathic-bond': "Rary's Telepathic Bond",
  'spell-tiny-hut': "Leomund's Tiny Hut",
};

export const ATTRIBUTION = [
  'This work includes material from the System Reference Document 5.2.1 ("SRD 5.2.1") by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.',
  'This work includes material taken from the System Reference Document 5.1 ("SRD 5.1") by Wizards of the Coast LLC and available at https://dnd.wizards.com/resources/systems-reference-document. The SRD 5.1 is licensed under the Creative Commons Attribution 4.0 International License available at https://creativecommons.org/licenses/by/4.0/legalcode.',
  'Changes: text reformatted into cards; "summary" fields are new plain-English text written for this app. Cards tagged "2014" come from SRD 5.1.',
  'Spell data prepared from 5e-bits/5e-srd-api (MIT License, Copyright (c) 2018-2020 Adrian Padua, Christopher Ward) and cross-checked against open5e/open5e-api (MIT License, Copyright (c) 2018 Ean Moody).',
];

export const spellId = (index: string, edition: '2024' | '2014') =>
  `spell-${index}${edition === '2014' ? '-2014' : ''}`;

const normName = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const normIndex = (index: string) => index.replace(/[^a-z0-9]+/g, '');

/** "Action" | "Bonus Action, which…" | "Reaction, which…" | "1 minute" → action cost. */
export function actionCostOf(castingTime: string): Card['actionCost'] {
  const t = castingTime.trim().toLowerCase().replace(/^1 /, '');
  if (t.startsWith('bonus action')) return 'bonus-action';
  if (t.startsWith('reaction')) return 'reaction';
  if (t.startsWith('action')) return 'action';
  return 'longer';
}

/** 2014 "1 bonus action" → 2024 style "Bonus Action". Longer times are kept as written. */
export function normalizeCastingTime(text: string): string {
  const t = text.trim();
  const m = /^1 (action|bonus action|reaction)(.*)$/i.exec(t);
  if (!m) return t;
  const word = m[1].toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
  return word + m[2];
}

/** The datasets drop "Concentration," from durations; put it back the way the SRD prints it. */
export function formatDuration(duration: string, concentration: boolean): string {
  const d = duration.trim();
  if (!concentration || /^concentration/i.test(d)) return d;
  return `Concentration, ${d.replace(/^Up to/, 'up to')}`;
}

const isTableLine = (line: string) => line.includes(' | ') || /^\|.*\|$/.test(line);

/** Turns "a | b" rows (first row = header) into a Markdown pipe table. */
export function toMarkdownTable(lines: string[]): string {
  const rows = lines.map((l) => {
    const trimmed = l.trim();
    return /^\|.*\|$/.test(trimmed) ? trimmed : `| ${trimmed} |`;
  });
  const hasSeparator = rows.length > 1 && /^\|[\s:|-]+\|$/.test(rows[1]);
  if (!hasSeparator) {
    const cols = rows[0].split('|').length - 2;
    rows.splice(1, 0, `|${' --- |'.repeat(cols)}`);
  }
  return rows.join('\n');
}

/** Splits text into paragraphs (one per line) and groups table rows into Markdown tables. */
export function toBlocks(text: string): string[] {
  const lines = text.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const blocks: string[] = [];
  let table: string[] = [];
  const flush = () => {
    if (table.length) blocks.push(toMarkdownTable(table));
    table = [];
  };
  for (const line of lines) {
    if (isTableLine(line)) table.push(line);
    else {
      flush();
      blocks.push(...splitBullets(line));
    }
  }
  flush();
  return blocks;
}

/** "Intro: • one • two" → ["Intro:", "- one\n- two"] (the sources flatten bullet lists). */
export function splitBullets(line: string): string[] {
  if (!line.includes('•')) return [line];
  const [intro, ...items] = line.split(/\s*•\s*/);
  const list = items.filter(Boolean).map((i) => `- ${i.trim()}`).join('\n');
  return intro.trim() ? [intro.trim(), list] : [list];
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Bold sub-headings as Open5e marks them ("**_Object Creation._**" → "Object Creation."). */
export function boldLabels(open5eDesc: string): string[] {
  const labels = new Set<string>();
  for (const m of open5eDesc.matchAll(/\*\*_?([^*_\n]{2,60}?\.)_?\*\*/g))
    labels.add(m[1].trim().replace(/[\u2013\u2014]/g, '-'));
  return [...labels];
}

/**
 * Puts each sub-heading ("Audible Alarm.") at the start of its own paragraph, in bold.
 * Only splits where the label follows the end of a sentence or a colon, so normal prose that
 * happens to contain the words is left alone.
 */
export function applyLabels(blocks: string[], labels: string[]): string[] {
  let out = blocks;
  for (const label of labels) {
    const re = new RegExp(`(^|(?<=[.:!?)"]) )${escapeRe(label)}(?= |$)`, 'g');
    out = out.flatMap((block) => {
      if (block.startsWith('|')) return [block];
      const parts: string[] = [];
      let last = 0;
      for (const m of block.matchAll(re)) {
        const at = m.index;
        if (at > last) parts.push(block.slice(last, at).trim());
        last = at + m[0].length;
        parts.push(`**${label}**`);
      }
      if (!parts.length) return [block];
      parts.push(block.slice(last).trim());
      // Re-join each label with the text after it.
      const merged: string[] = [];
      for (let i = 0; i < parts.length; i++) {
        if (parts[i] === `**${label}**`) {
          merged.push(`${parts[i]} ${parts[i + 1] ?? ''}`.trim());
          i++;
        } else if (parts[i]) merged.push(parts[i]);
      }
      return merged;
    });
  }
  return out;
}

const STAT_LABELS = [
  'AC',
  'HP',
  'Speed',
  'Resistances',
  'Vulnerabilities',
  'Immunities',
  'Senses',
  'Languages',
  'CR',
];
const STAT_SECTIONS = ['Traits', 'Actions', 'Bonus Actions', 'Reactions'];

/** Formats a creature stat block given as lines (name, type, AC…, table, sections). */
export function formatStatBlock(lines: string[]): string[] {
  const [name, kind, ...rest] = lines;
  const blocks = [`**${name}**`, `_${kind}_`];
  // Some sources run several actions into one line; split before "Name (X Only…)." and before
  // "Name. Melee/Ranged Attack Roll" / "Name. <Ability> Saving Throw".
  const entryStart =
    /(?<=\.) (?=[A-Z][\w' -]{1,40}(?: \([^)]*Only[^)]*\)\.|\. (?:Melee|Ranged) Attack Roll|\. (?:Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) Saving Throw))/;
  const body = toBlocks(rest.join('\n')).flatMap((b) => (b.startsWith('|') ? [b] : b.split(entryStart)));
  let section = '';
  for (const block of body) {
    const label = STAT_LABELS.find((l) => block.startsWith(`${l} `));
    if (label) blocks.push(`**${label}** ${block.slice(label.length + 1)}`);
    else if (STAT_SECTIONS.includes(block)) {
      section = block;
      blocks.push(`**${block}**`);
    } else if (section && /^[A-Z][^.]{0,80}?\. /.test(block)) {
      blocks.push(block.replace(/^([A-Z][^.]{0,80}?\.) /, '_**$1**_ '));
    } else blocks.push(block);
  }
  return blocks;
}

/** Index of the line that starts a stat block (name, then type line, then "AC …"), or -1. */
export function statBlockStart(lines: string[]): number {
  for (let i = 0; i + 2 < lines.length; i++) if (lines[i + 2].startsWith('AC ')) return i;
  return -1;
}

/**
 * Bolds a paragraph's leading run-in heading that neither source marked up, e.g.
 * "Aquatic Adaptation. You sprout gills…". Only Title Case phrases of 1–6 words qualify.
 */
export function boldLeadingHeading(block: string): string {
  if (block.startsWith('**') || block.startsWith('|') || block.startsWith('- ')) return block;
  const small = "of|the|and|or|a|an|to|in|on|with|for";
  const word = "[A-Z][\\w'\u2019/-]*";
  const re = new RegExp(`^(${word}(?: (?:${word}|${small})){0,5}\\.) (?=[A-Z])`);
  return block.replace(re, '**$1** ');
}

const HIGHER_2024 = 'Using a Higher-Level Spell Slot.';
const CANTRIP_2024 = 'Cantrip Upgrade.';

/** Full card text for a 2024 spell. */
export function fullText2024(spell: Bits2024Spell, open5e?: Open5eSpell): string {
  let blocks = toBlocks(spell.description);
  const labels = open5e ? boldLabels(open5e.fields.desc) : [];
  blocks = applyLabels(blocks, [...labels, HIGHER_2024, CANTRIP_2024])
    .map(boldLeadingHeading)
    // Table captions ("Omens", "Prismatic Rays") come through as bare one-line paragraphs.
    .map((b, i, all) =>
      all[i + 1]?.startsWith('|') && b.length < 60 && !/[.:!?*]$/.test(b) ? `**${b}**` : b,
    );

  if (spell.higher_level?.trim()) {
    const lines = spell.higher_level.split('\n').map((l) => l.trim()).filter(Boolean);
    const start = statBlockStart(lines);
    const upgrade = start === -1 ? lines : lines.slice(0, start);
    const heading = spell.level === 0 ? CANTRIP_2024 : HIGHER_2024;
    if (upgrade.length) blocks.push(`**${heading}** ${upgrade.join(' ')}`);
    if (start !== -1) blocks.push(...formatStatBlock(lines.slice(start)));
  }
  return blocks.join('\n\n');
}

/** Full card text for a 2014 (SRD 5.1) spell. */
export function fullText2014(spell: Bits2014Spell): string {
  const blocks = spell.desc.flatMap((p) => toBlocks(p.replace(/^\*\*\*?([^*]+?)\*\*\*? ?/, '**$1** ')));
  const higher = (spell.higher_level ?? []).join(' ').trim();
  if (higher) blocks.push(`**At Higher Levels.** ${higher}`);
  return blocks.join('\n\n');
}

function baseCard(
  spell: Bits2024Spell | Bits2014Spell,
  edition: '2024' | '2014',
  summary: string,
  fullText: string,
): Card {
  const castingTime = normalizeCastingTime(spell.casting_time);
  const card: Card = {
    id: spellId(spell.index, edition),
    category: 'spell',
    name: spell.name,
    type: 'spell',
    actionCost: actionCostOf(castingTime),
    castingTime,
    range: spell.range,
    duration: formatDuration(spell.duration, spell.concentration),
    concentration: spell.concentration,
    classes: spell.classes.map((c) => c.index as ClassId).sort(),
    level: spell.level,
    summary,
    fullText,
    source: edition === '2024' ? 'SRD 5.2' : 'SRD 5.1 (2014)',
    tags: edition === '2024' ? [] : ['2014'],
    spell: {
      school: spell.school.index as SpellSchool,
      ritual: spell.ritual,
      components: [...spell.components],
      ...(spell.material ? { material: spell.material.trim() } : {}),
    },
  };
  return card;
}

export interface BuildInput {
  bits2024: Bits2024Spell[];
  open5e2024: Open5eSpell[];
  bits2014: Bits2014Spell[];
  /** id → summary. */
  summaries: Record<string, string>;
  /**
   * Names of spells we wrote ourselves in data/extra/ (e.g. the PHB 2024 Branding Smite). A 2014
   * spell of the same name has a 2024 version, so it is left out (#60).
   */
  extraNames?: string[];
}

export interface BuildResult {
  file: CardFile;
  /** Problems that should fail the build (source disagreements, missing summaries…). */
  errors: string[];
  /** Ids of cards that have no summary yet (also listed in errors). */
  missingSummaries: string[];
  /** Summary ids with no matching card (stale entries). */
  unusedSummaries: string[];
  count2024: number;
  count2014: number;
}

/** Builds the spell card file and cross-checks the two 2024 sources. */
export function buildSpellCards(input: BuildInput): BuildResult {
  const errors: string[] = [];
  const open5eByIndex = new Map(
    input.open5e2024.map((s) => [normIndex(s.pk.replace(/^[^_]+_/, '')), s]),
  );

  const cards: Card[] = [];
  for (const spell of [...input.bits2024].sort((a, b) => a.name.localeCompare(b.name))) {
    const o5e = open5eByIndex.get(normIndex(spell.index));
    if (!o5e) errors.push(`${spell.name}: not in Open5e srd-2024`);
    else {
      const f = o5e.fields;
      const o5eClasses = f.classes.map((c) => c.replace(/^[^_]+_/, '')).sort().join(',');
      const bitsClasses = spell.classes.map((c) => c.index).sort().join(',');
      if (normName(f.name) !== normName(spell.name)) errors.push(`${spell.name}: name differs (${f.name})`);
      if (f.level !== spell.level) errors.push(`${spell.name}: level differs (${f.level})`);
      if (f.concentration !== spell.concentration) errors.push(`${spell.name}: concentration differs`);
      if (f.ritual !== spell.ritual) errors.push(`${spell.name}: ritual differs`);
      if (o5eClasses !== bitsClasses) errors.push(`${spell.name}: classes differ (${o5eClasses})`);
    }
    const id = spellId(spell.index, '2024');
    cards.push(baseCard(spell, '2024', input.summaries[id] ?? '', fullText2024(spell, o5e)));
  }
  if (input.open5e2024.length !== input.bits2024.length)
    errors.push(`spell counts differ: 5e-bits ${input.bits2024.length}, Open5e ${input.open5e2024.length}`);

  // 2014 fallback: whole cards for SRD 5.1 spells with no SRD 5.2 spell of the same name.
  const names2024 = new Set([...input.bits2024, ...(input.extraNames ?? []).map((name) => ({ name }))].map((s) => normName(s.name)));
  const fallback = input.bits2014
    .filter((s) => !names2024.has(normName(s.name)) && !REPLACED_IN_2024[s.index])
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const spell of fallback) {
    const id = spellId(spell.index, '2014');
    cards.push(baseCard(spell, '2014', input.summaries[id] ?? '', fullText2014(spell)));
  }
  for (const card of cards) {
    const alias = PHB_SPELL_NAMES[card.id];
    if (alias) card.aliases = [alias];
  }

  const ids = new Set(cards.map((c) => c.id));
  const missingSummaries = cards.filter((c) => !c.summary).map((c) => c.id);
  for (const id of missingSummaries) errors.push(`${id}: no summary in data/summaries/spells.json`);
  const unusedSummaries = Object.keys(input.summaries).filter((id) => !ids.has(id));

  return {
    file: { schemaVersion: SCHEMA_VERSION, attribution: ATTRIBUTION, cards },
    errors,
    missingSummaries,
    unusedSummaries,
    count2024: input.bits2024.length,
    count2014: fallback.length,
  };
}

/** Config entries that point to no spell (checked on the full data by build-spells.ts). */
export function staleSpellConfig(cards: readonly Card[]): string[] {
  const ids = new Set(cards.map((c) => c.id));
  const errors: string[] = [];
  for (const [index, replacement] of Object.entries(REPLACED_IN_2024))
    if (!ids.has(spellId(replacement, '2024'))) errors.push(`REPLACED_IN_2024: ${index} → unknown spell ${replacement}`);
  for (const id of Object.keys(PHB_SPELL_NAMES)) if (!ids.has(id)) errors.push(`PHB_SPELL_NAMES: no spell ${id}`);
  return errors;
}
