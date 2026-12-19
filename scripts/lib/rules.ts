// Builds the class/subclass/species/background/feat cards and the rules catalogue from the SRD
// datasets. Pure functions only (no I/O) so they can be unit-tested; scripts/build-rules.ts does
// the downloading and file writing.
//
// - Open5e srd-2024 → card text (already Markdown: bold run-ins, tables, lists, option lists)
// - 5e-bits 2024    → names, which feature at which level, class tables, structured catalogue data
// - both are cross-checked: feature names and levels, every table column, hit dice, speeds
// - 5e-bits 2014 (SRD 5.1) → only for things SRD 5.2.1 has no entry for at all, tagged "2014"

import type {
  Ability,
  ActionCost,
  Card,
  CardFile,
  CardType,
  GrantedBy,
  Recharge,
  Source,
  Spend,
  Uses,
  UsesMax,
} from '../../src/data/cardSchema.ts';
import { CLASS_IDS, SCHEMA_VERSION } from '../../src/data/cardSchema.ts';
import type {
  BackgroundInfo,
  ClassInfo,
  ClassLevel,
  ResourceColumn,
  RulesFile,
  SpeciesInfo,
  SubclassInfo,
} from '../../src/data/rulesSchema.ts';
import {
  COLUMNS,
  FIGHTING_STYLE_FEATURES,
  FIGHTING_STYLES_2014,
  INVOCATIONS_REPLACED,
  O5E_FEATURE_ALIASES,
  O5E_LEVEL_ERRORS,
  O5E_TEXT_FIXES,
  OPTION_LISTS,
  PACT_BOONS_2014,
  SPECIES_2014,
  SPECIES_CHOICE_TRAIT,
  SPLITS,
  TEXT_SOURCE,
} from './rules-config.ts';
import type { BitsFeature, O5eFeature, RulesSources } from './rules-sources.ts';
import { changePoints, extractSection, normName, numbersIn, similarity, slashTablesToMarkdown, slug, splitHeadingSections, toCardBlocks, toCardText } from './rules-text.ts';

export const RULES_ATTRIBUTION = [
  'This work includes material from the System Reference Document 5.2.1 ("SRD 5.2.1") by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.',
  'This work includes material taken from the System Reference Document 5.1 ("SRD 5.1") by Wizards of the Coast LLC and available at https://dnd.wizards.com/resources/systems-reference-document. The SRD 5.1 is licensed under the Creative Commons Attribution 4.0 International License available at https://creativecommons.org/licenses/by/4.0/legalcode.',
  'Changes: text reformatted into cards; "summary" fields are new plain-English text written for this app. Cards tagged "2014" come from SRD 5.1.',
  'Rules data prepared from open5e/open5e-api (MIT License, Copyright (c) 2018 Ean Moody) and 5e-bits/5e-srd-api (MIT License, Copyright (c) 2018-2020 Adrian Padua, Christopher Ward), cross-checked against each other.',
];

/** Hand-written per-card settings from data/card-meta.json. */
export interface CardMeta {
  type?: CardType;
  actionCost?: ActionCost;
  /** Overrides the level (e.g. a species trait that starts at character level 5). */
  level?: number;
  uses?: {
    max?: UsesMax | { perLevel: number };
    /** Take max from this class table column (ResourceColumn id) instead. */
    table?: string;
    recharge: Recharge;
    regainOnShortRest?: number;
    shortRestFromLevel?: number;
    label?: string;
  };
  spends?: Spend[];
  range?: string;
  duration?: string;
  concentration?: boolean;
}

export interface RulesInput {
  sources: RulesSources;
  /** Card id → summary, one map per output file. */
  summaries: Record<OutputName, Record<string, string>>;
  meta: Record<string, CardMeta>;
}

export type OutputName = 'class-features' | 'species' | 'backgrounds' | 'feats';

export interface RulesResult {
  files: Record<OutputName, CardFile>;
  rules: RulesFile;
  errors: string[];
  /** Summary / meta ids with no matching card. */
  unused: string[];
}

const S52: Source = 'SRD 5.2';
const S51: Source = 'SRD 5.1 (2014)';
const ACTION_COST: Record<CardType, ActionCost> = {
  spell: 'action',
  action: 'action',
  'bonus-action': 'bonus-action',
  reaction: 'reaction',
  passive: 'none',
};
const ABILITY_NAMES: Record<string, Ability> = {
  strength: 'str',
  dexterity: 'dex',
  constitution: 'con',
  intelligence: 'int',
  wisdom: 'wis',
  charisma: 'cha',
};

/** Text that suggests a card is not passive; such cards need an explicit type in card-meta.json. */
const ACTIVE_HINT = /\b(Bonus Action|Reaction|Magic action|as an action|take the \w+ action)\b/i;

/** "feature-<owner>-<name>", without repeating the owner ("Barbarian Subclass" → feature-barbarian-subclass). */
const featureId = (owner: string, name: string) => `feature-${owner}-${slug(name).replace(new RegExp(`^${owner}-`), '')}`;
const bitsLevel = (f: BitsFeature) => (typeof f.level === 'number' ? f.level : Number(f.level.name.split(' ').pop()));

export function buildRules(input: RulesInput): RulesResult {
  const { sources: src, meta } = input;
  const errors: string[] = [];
  const err = (m: string) => errors.push(m);

  const o5eFeatures = new Map(src.o5e.features.map((f) => [f.pk, structuredClone(f)]));
  for (const [pk, find, replace] of O5E_TEXT_FIXES) {
    const f = o5eFeatures.get(pk);
    if (!f || !f.fields.desc.includes(find)) err(`text fix for ${pk} no longer applies: ${JSON.stringify(find)}`);
    else f.fields.desc = f.fields.desc.replace(find, replace);
  }
  const itemsByParent = new Map<string, { level: number; value: string | null }[]>();
  for (const i of src.o5e.featureItems) {
    const list = itemsByParent.get(i.fields.parent) ?? [];
    list.push({ level: i.fields.level, value: i.fields.column_value });
    itemsByParent.set(i.fields.parent, list);
  }
  const o5eLevels = (pk: string) =>
    [...new Set((itemsByParent.get(pk) ?? []).filter((i) => i.value === null).map((i) => i.level))].sort((a, b) => a - b);

  const cards: Record<OutputName, Card[]> = { 'class-features': [], species: [], backgrounds: [], feats: [] };

  /** Assembles a card; type/uses/etc. come from card-meta.json. */
  function makeCard(
    out: OutputName,
    base: Omit<Card, 'type' | 'actionCost' | 'concentration' | 'summary' | 'source' | 'tags'> & {
      source?: Source;
      tags?: string[];
    },
    columns?: Map<string, (number | undefined)[]>,
  ): Card {
    const m = meta[base.id] ?? {};
    const source = base.source ?? S52;
    const type = m.type ?? 'passive';
    if (!m.type && ACTIVE_HINT.test(base.fullText))
      err(`${base.id}: text mentions an action, bonus action or reaction; set "type" in data/card-meta.json`);
    const card: Card = {
      id: base.id,
      category: base.category,
      name: base.name,
      type,
      actionCost: m.actionCost ?? ACTION_COST[type],
      ...(m.range ? { range: m.range } : {}),
      ...(m.duration ? { duration: m.duration } : {}),
      concentration: m.concentration ?? false,
      classes: base.classes,
      level: m.level ?? base.level,
      summary: input.summaries[out][base.id] ?? '',
      fullText: base.fullText,
      source,
      tags: [...(source === S51 ? ['2014'] : []), ...(base.tags ?? [])],
      ...(base.replacedBy ? { replacedBy: base.replacedBy } : {}),
      ...(base.grantedBy ? { grantedBy: base.grantedBy } : {}),
      ...(base.optionOf ? { optionOf: base.optionOf } : {}),
      ...(base.prerequisite ? { prerequisite: base.prerequisite } : {}),
    };
    if (m.uses) {
      const { table, max, ...rest } = m.uses;
      let resolved: UsesMax | undefined;
      if (table) {
        const col = columns?.get(table);
        if (!col) err(`${base.id}: uses.table "${table}" is not a column of this class`);
        else resolved = { byLevel: changePoints(col.map((v) => (v ? v : undefined))) };
      } else if (max && typeof max === 'object' && 'perLevel' in max) {
        const per = max.perLevel;
        resolved = { byLevel: Object.fromEntries(Array.from({ length: 21 - card.level }, (_, i) => [String(card.level + i), per * (card.level + i)])) };
      } else resolved = max as UsesMax | undefined;
      if (resolved === undefined) err(`${base.id}: uses needs "max" or "table"`);
      else card.uses = { max: resolved, ...rest } as Uses;
    }
    if (m.spends) card.spends = m.spends;
    cards[out].push(card);
    return card;
  }

  // ---------------------------------------------------------------- classes
  const classInfos: ClassInfo[] = [];
  const subclassInfos: SubclassInfo[] = [];
  const o5eClassByPk = new Map(src.o5e.classes.map((c) => [c.pk, c]));

  for (const classId of CLASS_IDS) {
    const bc = src.bits.classes.find((c) => c.index === classId);
    if (!bc) {
      err(`class ${classId} missing from 5e-bits`);
      continue;
    }
    const o5eClass = o5eClassByPk.get(`srd-2024_${classId}`);
    if (!o5eClass) err(`class ${classId} missing from Open5e`);
    const rows = src.bits.levels.filter((l) => l.class.index === classId && !l.subclass).sort((a, b) => a.level - b.level);
    if (rows.length !== 20) err(`${classId}: 5e-bits has ${rows.length} level rows`);
    const levelsOf = new Map<string, number[]>();
    for (const r of rows) for (const f of r.features) levelsOf.set(f.index, [...(levelsOf.get(f.index) ?? []), r.level]);

    // -- table columns (cross-checked with Open5e column data)
    const o5eColumn = (suffix: string) => {
      const values = new Map<number, string>();
      for (const i of itemsByParent.get(`srd-2024_${classId}_${suffix}`) ?? [])
        if (i.value !== null) values.set(i.level, i.value);
      if (!values.size) err(`${classId}: Open5e has no column "${suffix}"`);
      return values;
    };
    const norm = (v: string | number | undefined) =>
      v === undefined ? '' : String(v).toLowerCase().replace(/^\+/, '').replace(/\s*ft\.?$/, '').replace(/^0$/, '');
    const crossCheck = (what: string, ours: (string | number | undefined)[], theirs: Map<number, string>) => {
      ours.forEach((v, i) => {
        const t = theirs.get(i + 1);
        if (t !== undefined && norm(t) !== norm(v)) err(`${classId} level ${i + 1} ${what}: 5e-bits ${String(v)}, Open5e ${t}`);
        if (t === undefined && norm(v) !== '' && !['unarmoredMovement'].includes(what))
          err(`${classId} level ${i + 1} ${what}: Open5e has no value (5e-bits ${String(v)})`);
      });
    };
    const columnValues = new Map<string, (number | undefined)[]>();
    const resourceRows: Record<string, number | string>[] = rows.map(() => ({}));
    const resources: ResourceColumn[] = [];
    for (const col of COLUMNS[classId]) {
      const values = rows.map((r) => {
        const v = r.class_specific?.[col.key];
        if (v === undefined) return undefined;
        if (typeof v === 'object') return `${v.dice_count}d${v.dice_value}`;
        if (col.format === 'die') return `d${v}`;
        if (col.format === 'dice') return `1d${v}`;
        return v;
      });
      if (values.some((v) => v === undefined)) err(`${classId}: column ${col.key} missing on some levels`);
      crossCheck(col.id, values, o5eColumn(col.o5e));
      values.forEach((v, i) => {
        if (v !== undefined && v !== 0) resourceRows[i][col.id] = v;
      });
      columnValues.set(col.id, values.map((v) => (typeof v === 'number' ? v : undefined)));
      resources.push({ id: col.id, label: col.label });
    }

    // -- spellcasting columns
    const kindMap: Record<string, 'full' | 'half' | 'pact'> = { FULL: 'full', HALF: 'half', PACT: 'pact' };
    const kind = o5eClass ? kindMap[o5eClass.fields.caster_type] : undefined;
    if (!!kind !== !!bc.spellcasting) err(`${classId}: Open5e caster type and 5e-bits spellcasting disagree`);
    const spellRows = rows.map((r) => r.spellcasting);
    if (kind) {
      const sc = (k: string) => spellRows.map((s) => s?.[k]);
      const cantrips = sc('cantrips_known');
      if (cantrips.some((c) => c)) crossCheck('cantrips', cantrips, o5eColumn('cantrips'));
      crossCheck('prepared spells', sc('prepared_spells'), o5eColumn('prepared-spells'));
      if (kind === 'pact') {
        const slotOf = (s?: Record<string, number>) => {
          const lvl = [1, 2, 3, 4, 5].find((n) => (s?.[`spell_slots_level_${n}`] ?? 0) > 0);
          return lvl ? { count: s![`spell_slots_level_${lvl}`], level: lvl } : undefined;
        };
        crossCheck('pact slots', spellRows.map((s) => slotOf(s)?.count), o5eColumn('spell-slots'));
        const ord = (n?: number) => (n ? `${n}${['', 'st', 'nd', 'rd'][n] ?? 'th'}` : undefined);
        crossCheck('pact slot level', spellRows.map((s) => ord(slotOf(s)?.level)), o5eColumn('slot-level'));
      } else {
        const ords = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];
        const maxSlot = kind === 'full' ? 9 : 5;
        for (let n = 1; n <= maxSlot; n++)
          crossCheck(`level ${n} slots`, sc(`spell_slots_level_${n}`), o5eColumn(`slots-${ords[n - 1]}`));
      }
    }

    // -- class feature cards
    const classFeatures = src.bits.features.filter((f) => f.class.index === classId && !f.subclass);
    const o5eOwn = [...o5eFeatures.values()].filter((f) => f.fields.parent === `srd-2024_${classId}` && !f.fields.feature_type);
    const bitsToCard = new Map<string, string>();
    const nameCount = new Map<string, number>();
    for (const f of classFeatures) nameCount.set(f.name, (nameCount.get(f.name) ?? 0) + 1);
    const subclassMarker = classFeatures.find((f) => f.index === `${classId}-subclass`);
    if (!subclassMarker) err(`${classId}: no "${bc.name} Subclass" feature`);

    for (const f of classFeatures) {
      const lvls = levelsOf.get(f.index) ?? [];
      if (!lvls.length) err(`${f.index}: not listed on any ${classId} level`);
      const first = lvls[0] ?? bitsLevel(f);
      if (first !== bitsLevel(f)) err(`${f.index}: feature level ${bitsLevel(f)} but first listed at ${first}`);
      const o5e = matchO5e(f, o5eOwn, `srd-2024_${classId}`);
      if (!o5e) {
        err(`${f.index}: no matching Open5e feature`);
        continue;
      }
      checkLevels(f.index, f === subclassMarker ? lvls.slice(0, 1) : lvls, o5eLevels(o5e.pk));
      const text = pickText(f.index, f.description, o5e.fields.desc);
      const id = featureId(classId, f.name) + ((nameCount.get(f.name) ?? 0) > 1 ? `-${first}` : '');
      bitsToCard.set(f.index, id);
      makeCard(
        'class-features',
        {
          id,
          category: 'class-feature',
          name: f.name,
          classes: [classId],
          level: first,
          fullText: toCardText(text),
          grantedBy: [{ kind: 'class', id: classId, level: first }],
        },
        columnValues,
      );
    }

    // -- split run-in sections into their own cards
    const splitIds = new Map<string, string[]>();
    for (const sp of SPLITS.filter((x) => x.parent.startsWith(`feature-${classId}-`))) {
      const parent = cards['class-features'].find((c) => c.id === sp.parent);
      if (!parent) continue;
      const section = extractSection(toCardBlocks(parent.fullText), sp.heading);
      if (!section) {
        err(`${sp.parent}: no section "${sp.heading}" to split`);
        continue;
      }
      const body = section.join('\n\n').replace(`**${sp.heading}.** `, '');
      makeCard('class-features', {
        id: sp.id,
        category: 'class-feature',
        name: sp.heading,
        classes: [classId],
        level: parent.level,
        fullText: body,
        grantedBy: parent.grantedBy,
        tags: ['part-of-feature'],
      });
      splitIds.set(sp.parent, [...(splitIds.get(sp.parent) ?? []), sp.id]);
    }

    // -- option lists (Metamagic, Eldritch Invocations)
    for (const ol of OPTION_LISTS.filter((o) => o.parent.startsWith(`feature-${classId}-`))) {
      const list = o5eFeatures.get(ol.o5e);
      const parent = cards['class-features'].find((c) => c.id === ol.parent);
      if (!list || !parent) {
        err(`option list ${ol.o5e} or ${ol.parent} missing`);
        continue;
      }
      const sections = splitHeadingSections(list.fields.desc);
      if (sections.length !== ol.expected) err(`${ol.o5e}: ${sections.length} options, expected ${ol.expected}`);
      for (const s of sections) {
        const pre = /^\*Prerequisite:\s*(.+?)\*\s*$/m.exec(s.body)?.[1]?.trim();
        const minLevel = pre ? Number(/Level (\d+)\+/.exec(pre)?.[1] ?? parent.level) : parent.level;
        const cost = /^\*Cost:\s*(\d+) /m.exec(s.body)?.[1];
        if (ol.costFrom && !cost) err(`${ol.o5e} / ${s.name}: no "Cost:" line`);
        const option = makeCard('class-features', {
          id: `${ol.idPrefix}${slug(s.name)}`,
          category: 'class-feature',
          name: s.name,
          classes: [classId],
          level: minLevel,
          fullText: toCardText(s.body),
          grantedBy: [{ kind: 'class', id: classId, level: minLevel }],
          optionOf: [ol.parent],
          ...(pre ? { prerequisite: pre } : {}),
          tags: ['option', ol.tag],
        });
        if (ol.costFrom && cost) option.spends = [{ card: ol.costFrom, amount: Number(cost) }];
      }
    }

    // -- the level table
    const subLevels = subclassMarker ? (levelsOf.get(subclassMarker.index) ?? []) : [];
    const levels: ClassLevel[] = rows.map((r, i) => {
      const features: string[] = [];
      for (const f of r.features) {
        if (f.index === subclassMarker?.index && r.level !== subLevels[0]) continue;
        const id = bitsToCard.get(f.index);
        if (!id) {
          err(`${r.index}: feature ${f.index} has no card`);
          continue;
        }
        features.push(id, ...(splitIds.get(id) ?? []));
      }
      const s = spellRows[i];
      const row: ClassLevel = {
        level: r.level,
        proficiencyBonus: r.prof_bonus ?? 2 + Math.floor((r.level - 1) / 4),
        features,
        ...(subLevels.includes(r.level) ? { subclassFeature: true } : {}),
      };
      if (kind && s) {
        if (kind !== 'half' || s.cantrips_known) row.cantripsKnown = s.cantrips_known;
        row.preparedSpells = s.prepared_spells;
        if (kind === 'pact') {
          const lvl = [1, 2, 3, 4, 5].find((n) => (s[`spell_slots_level_${n}`] ?? 0) > 0);
          if (lvl) row.pactSlots = { count: s[`spell_slots_level_${lvl}`], level: lvl };
        } else row.spellSlots = Array.from({ length: 9 }, (_, n) => s[`spell_slots_level_${n + 1}`] ?? 0);
      }
      if (Object.keys(resourceRows[i]).length) row.resources = resourceRows[i];
      return row;
    });

    // link pool cards to their column
    for (const r of resources) {
      const owner = cards['class-features'].find(
        (c) => c.classes[0] === classId && meta[c.id]?.uses?.table === r.id && c.category === 'class-feature',
      );
      if (owner) r.card = owner.id;
    }

    // -- subclasses
    const subclassIds: string[] = [];
    for (const bs of src.bits.subclasses.filter((s) => s.class.index === classId)) {
      subclassIds.push(bs.index);
      const subRows = src.bits.levels.filter((l) => l.subclass?.index === bs.index);
      const subLevelsOf = new Map<string, number[]>();
      for (const r of subRows) for (const f of r.features) subLevelsOf.set(f.index, [...(subLevelsOf.get(f.index) ?? []), r.level]);
      const o5eSub = [...o5eFeatures.values()].filter((f) => f.fields.parent === `srd-2024_${bs.index}` && !f.fields.feature_type);
      if (!o5eClassByPk.has(`srd-2024_${bs.index}`)) err(`subclass ${bs.index} missing from Open5e`);
      const byLevel: Record<string, string[]> = {};
      for (const f of src.bits.features.filter((x) => x.subclass?.index === bs.index)) {
        const lvls = subLevelsOf.get(f.index) ?? [bitsLevel(f)];
        const first = lvls[0];
        if (first !== bitsLevel(f)) err(`${f.index}: feature level ${bitsLevel(f)} but listed at ${first}`);
        const o5e = matchO5e(f, o5eSub, `srd-2024_${classId}_${bs.index}`);
        if (!o5e) {
          err(`${f.index}: no matching Open5e feature`);
          continue;
        }
        checkLevels(f.index, lvls, o5eLevels(o5e.pk));
        const text = pickText(f.index, f.description, o5e.fields.desc);
        const id = featureId(bs.index, f.name);
        makeCard(
          'class-features',
          {
            id,
            category: 'subclass-feature',
            name: f.name,
            classes: [classId],
            level: first,
            fullText: toCardText(text),
            grantedBy: [{ kind: 'subclass', id: bs.index, level: first }],
            tags: [bs.index],
          },
          columnValues,
        );
        (byLevel[String(first)] ??= []).push(id);
      }
      subclassInfos.push({
        id: bs.index,
        classId,
        name: bs.name,
        tagline: bs.summary,
        description: bs.description,
        source: S52,
        features: byLevel,
      });
    }

    // -- catalogue entry, from the Open5e core traits table + 5e-bits structure
    const core = coreTraits(o5eFeatures.get(`srd-2024_${classId}_core-traits`)?.fields.desc ?? '');
    const hitDie = Number(/D(\d+)/.exec(core['Hit Point Die'] ?? '')?.[1]);
    if (hitDie !== bc.hit_die) err(`${classId}: hit die 5e-bits d${bc.hit_die}, Open5e ${core['Hit Point Die']}`);
    const skills = bc.proficiency_choices.find((p) => /skill/i.test(p.desc) || p.from.options.some((o) => o.item?.index.startsWith('skill-')));
    const skillFrom = (skills?.from.options ?? []).map((o) => o.item?.name.replace(/^Skill: /, '') ?? '').filter(Boolean);
    if (!new RegExp(`^Choose (any )?${skills?.choose}\\b`).test(core['Skill Proficiencies'] ?? ''))
      err(`${classId}: skill choices differ (${core['Skill Proficiencies']})`);
    classInfos.push({
      id: classId,
      name: bc.name,
      source: S52,
      hitDie: bc.hit_die,
      primaryAbility: bc.primary_ability.desc,
      savingThrows: bc.saving_throws.map((s) => s.index as Ability),
      skillChoices: { choose: skills?.choose ?? 0, from: skillFrom },
      armorTraining: core['Armor Training'] ?? '',
      weaponProficiencies: core['Weapon Proficiencies'] ?? '',
      ...(core['Tool Proficiencies'] ? { toolProficiencies: core['Tool Proficiencies'] } : {}),
      startingEquipment: (core['Starting Equipment'] ?? '').replace(/\bAr cane\b/, 'Arcane'),
      ...(kind && bc.spellcasting
        ? { spellcasting: { ability: bc.spellcasting.spellcasting_ability.index as Ability, kind } }
        : {}),
      subclassLevel: subLevels[0] ?? 3,
      subclasses: subclassIds,
      resources,
      levels,
    });
  }

  function matchO5e(f: BitsFeature, candidates: O5eFeature[], pkPrefix: string): O5eFeature | undefined {
    const alias = O5E_FEATURE_ALIASES[f.index];
    if (alias) return candidates.find((c) => c.pk === alias);
    return (
      candidates.find((c) => c.pk === `${pkPrefix}_${slug(f.name)}`) ??
      candidates.find((c) => normName(c.fields.name) === normName(f.name))
    );
  }

  function checkLevels(index: string, ours: number[], theirs: number[]) {
    if (ours.join() === theirs.join()) {
      if (O5E_LEVEL_ERRORS[index]) err(`${index}: listed in O5E_LEVEL_ERRORS but the sources now agree`);
      return;
    }
    const known = O5E_LEVEL_ERRORS[index];
    if (!known || known.o5e.join() !== theirs.join())
      err(`${index}: levels differ: 5e-bits ${ours.join(', ')}, Open5e ${theirs.join(', ') || 'none'}`);
  }

  /**
   * Compares the whole text of both sources and returns the Markdown to use: Open5e's, unless
   * TEXT_SOURCE says Open5e is wrong. Any other difference fails the build.
   */
  function pickText(index: string, bitsText: string, o5eText: string): string {
    // Similar wording and the very same numbers (levels, dice, ranges).
    const same = similarity(bitsText, o5eText) >= 0.9 && numbersIn(bitsText) === numbersIn(o5eText);
    const known = TEXT_SOURCE[index];
    if (same && known) err(`${index}: listed in TEXT_SOURCE but the sources now agree`);
    if (!same && !known)
      err(`${index}: the two sources' text differs:\n    5e-bits: ${bitsText.slice(0, 100)}\n    Open5e:  ${o5eText.slice(0, 100)}`);
    return known?.use === 'bits' ? slashTablesToMarkdown(bitsText) : o5eText;
  }

  // ---------------------------------------------------------------- feats
  const featBenefits = (pk: string) => src.o5e.featBenefits.filter((b) => b.fields.parent === pk);
  const epicBoonFeatures = cards['class-features'].filter((c) => /-epic-boon$/.test(c.id)).map((c) => c.id);
  const asiFeatures = cards['class-features'].filter((c) => /-ability-score-improvement$/.test(c.id)).map((c) => c.id);
  for (const bf of src.bits.feats) {
    const o5e = src.o5e.feats.find((f) => f.pk === `srd-2024_${bf.index}`) ?? src.o5e.feats.find((f) => normName(f.fields.name) === normName(bf.name));
    if (!o5e) {
      err(`feat ${bf.index}: not in Open5e`);
      continue;
    }
    const benefits = featBenefits(o5e.pk);
    const parts = [o5e.fields.desc.trim(), ...benefits.map((b) => (b.fields.name ? `**${b.fields.name}.** ${b.fields.desc.trim()}` : b.fields.desc.trim()))];
    const fullText = toCardText(pickText(`feat ${bf.index}`, [bf.description, bf.repeatable ? `**Repeatable.** ${bf.repeatable}` : ''].join('\n'), parts.filter(Boolean).join('\n\n')));
    const kind = bf.type;
    const level = bf.prerequisites?.minimum_level ?? 1;
    const isStyle = kind === 'fighting-style';
    const prerequisite =
      o5e.fields.prerequisite?.trim() ||
      [bf.prerequisites?.minimum_level ? `Level ${bf.prerequisites.minimum_level}+` : '', bf.prerequisites?.feature_named ? `${bf.prerequisites.feature_named} Feature` : '']
        .filter(Boolean)
        .join(', ');
    makeCard('feats', {
      id: `feat-${bf.index}`,
      category: 'feat',
      name: bf.name,
      classes: isStyle ? ['fighter', 'paladin', 'ranger'] : [],
      level,
      fullText,
      tags: [kind],
      ...(prerequisite ? { prerequisite } : {}),
      ...(isStyle ? { optionOf: FIGHTING_STYLE_FEATURES } : {}),
      ...(kind === 'epic-boon' ? { optionOf: epicBoonFeatures } : {}),
      ...(bf.index === 'ability-score-improvement' ? { optionOf: asiFeatures } : {}),
    });
  }
  if (src.o5e.feats.length !== src.bits.feats.length)
    err(`feat counts differ: 5e-bits ${src.bits.feats.length}, Open5e ${src.o5e.feats.length}`);

  // ---------------------------------------------------------------- backgrounds
  const backgroundInfos: BackgroundInfo[] = [];
  for (const bb of src.bits.backgrounds) {
    const o5e = src.o5e.backgrounds.find((b) => b.pk === `srd-2024_${bb.index}`);
    if (!o5e) {
      err(`background ${bb.index}: not in Open5e`);
      continue;
    }
    const benefits = src.o5e.backgroundBenefits.filter((b) => b.fields.parent === o5e.pk);
    const get = (type: string) => benefits.find((b) => b.fields.type === type)?.fields.desc.trim() ?? '';
    const featCard = `feat-${bb.feat.index}`;
    const abilities = get('ability_score').split(/,\s*/).map((a) => ABILITY_NAMES[a.toLowerCase()]);
    if (abilities.join() !== bb.ability_scores.map((a) => a.index).join()) err(`background ${bb.index}: ability scores differ`);
    const skills = bb.proficiencies.filter((p) => p.index.startsWith('skill-')).map((p) => p.name.replace(/^Skill: /, ''));
    if (get('skill_proficiency') !== skills.join(' and ')) err(`background ${bb.index}: skills differ (${get('skill_proficiency')})`);
    const featText = get('feat');
    if (!featText.startsWith(bb.feat.name)) err(`background ${bb.index}: feat differs (${featText})`);
    const id = `background-${bb.index}`;
    const fullText = toCardText(
      [
        o5e.fields.desc.trim(),
        `**Ability Scores:** ${get('ability_score')}`,
        `**Feat:** ${featText}`,
        `**Skill Proficiencies:** ${get('skill_proficiency')}`,
        `**Tool Proficiency:** ${get('tool_proficiency')}`,
        `**Equipment:** ${get('equipment')}`,
      ]
        .filter(Boolean)
        .join('\n\n'),
    );
    makeCard('backgrounds', {
      id,
      category: 'background',
      name: bb.name,
      classes: [],
      level: 1,
      fullText,
      grantedBy: [{ kind: 'background', id: bb.index }],
    });
    const feat = cards.feats.find((c) => c.id === featCard);
    if (!feat) err(`background ${bb.index}: feat card ${featCard} missing`);
    else (feat.grantedBy ??= []).push({ kind: 'background', id: bb.index });
    backgroundInfos.push({
      id: bb.index,
      name: bb.name,
      source: S52,
      card: id,
      abilityScores: abilities,
      feat: { card: featCard, ...(bb.feat.note ? { note: bb.feat.note } : {}) },
      skills,
      tool: get('tool_proficiency'),
      equipment: get('equipment').replace(/\*/g, ''),
    });
  }

  // ---------------------------------------------------------------- species
  const speciesInfos: SpeciesInfo[] = [];
  for (const bs of src.bits.species) {
    const traits = src.o5e.speciesTraits
      .filter((t) => t.fields.parent === `srd-2024_${bs.index}`)
      .sort((a, b) => a.fields.order - b.fields.order);
    if (!traits.length) {
      err(`species ${bs.index}: not in Open5e`);
      continue;
    }
    const bitsSizes = bs.size ? [bs.size] : (bs.size_options?.from.options.map((o) => o.size) ?? []);
    const size = traits.find((t) => t.fields.type === 'SIZE')?.fields.desc.trim() ?? bitsSizes.join(' or ');
    const speedText = traits.find((t) => t.fields.type === 'SPEED')?.fields.desc ?? '';
    if (Number(/(\d+)/.exec(speedText)?.[1]) !== bs.speed) err(`species ${bs.index}: speed differs (${speedText})`);
    if (!bitsSizes.length || !bitsSizes.every((sz) => size.includes(sz)))
      err(`species ${bs.index}: size differs (${size} / ${bitsSizes.join(', ')})`);
    const ids: string[] = [];
    for (const t of traits.filter((x) => !x.fields.type)) {
      const id = `species-${bs.index}-${slug(t.fields.name)}`;
      ids.push(id);
      makeCard('species', {
        id,
        category: 'species-trait',
        name: t.fields.name,
        classes: [],
        level: 1,
        fullText: toCardText(t.fields.desc),
        grantedBy: [{ kind: 'species', id: bs.index }],
        tags: [bs.index],
      });
    }
    // 5e-bits lists the base traits (subspecies hold the rest); each must exist in Open5e.
    for (const t of bs.traits) {
      const name = t.name.replace(/\s*\(.*\)$/, '');
      if (!traits.some((x) => normName(x.fields.name) === normName(name))) err(`species ${bs.index}: 5e-bits trait "${t.name}" not in Open5e`);
    }
    const choiceTrait = SPECIES_CHOICE_TRAIT[bs.index];
    const choices = [];
    if (bs.subspecies?.length) {
      const card = `species-${bs.index}-${choiceTrait}`;
      if (!choiceTrait || !ids.includes(card)) err(`species ${bs.index}: choice trait ${choiceTrait} missing`);
      const [prefix] = bs.subspecies[0].name.split(':');
      choices.push({ card, name: prefix.trim(), options: bs.subspecies.map((s) => s.name.split(':').pop()!.trim()) });
    } else if (choiceTrait) err(`species ${bs.index}: has a choice trait but no 5e-bits subspecies`);
    speciesInfos.push({
      id: bs.index,
      name: bs.name,
      source: S52,
      tags: [],
      creatureType: bs.type,
      size,
      speed: bs.speed,
      traits: ids,
      choices,
    });
  }

  // ---------------------------------------------------------------- 2014 fallback
  const names2024 = new Set(src.bits.species.map((s) => normName(s.name)));
  for (const raceId of SPECIES_2014) {
    const race = src.bits2014.races.find((r) => r.index === raceId);
    if (!race) {
      err(`2014 race ${raceId} missing`);
      continue;
    }
    if (names2024.has(normName(race.name))) err(`2014 race ${race.name} exists in SRD 5.2.1; remove it from SPECIES_2014`);
    const ids: string[] = [];
    for (const t of race.traits) {
      const trait = src.bits2014.traits.find((x) => x.index === t.index);
      if (!trait) {
        err(`2014 trait ${t.index} missing`);
        continue;
      }
      const o5e = src.o5e2014.speciesTraits.find(
        (x) => x.fields.parent === `srd_${raceId}` && normName(x.fields.name) === normName(trait.name),
      );
      if (!o5e) err(`2014 trait ${raceId}/${trait.name} not in Open5e srd-2014`);
      // Open5e words the shared traits for this race ("Thanks to your elf blood…"); prefer it.
      const id = `species-${raceId}-${slug(trait.name)}-2014`;
      ids.push(id);
      makeCard('species', {
        id,
        category: 'species-trait',
        name: trait.name,
        classes: [],
        level: 1,
        fullText: toCardText(o5e?.fields.desc ?? trait.desc.join('\n\n')),
        source: S51,
        grantedBy: [{ kind: 'species', id: `${raceId}-2014` }],
        tags: [`${raceId}-2014`, 'hidden-by-default'],
      });
    }
    const asi = race.ability_bonuses.map((b) => `${b.ability_score.name} +${b.bonus}`).join(', ');
    const asiText = src.o5e2014.speciesTraits.find((x) => x.fields.parent === `srd_${raceId}` && /ability-score-increase$/.test(x.pk))?.fields.desc;
    speciesInfos.push({
      id: `${raceId}-2014`,
      name: race.name,
      source: S51,
      tags: ['2014', 'hidden-by-default'],
      creatureType: 'Humanoid',
      size: race.size,
      speed: race.speed,
      traits: ids,
      choices: [],
      // User decision (issue #3): 2014-only species sit behind the "show 2014" switch.
      hiddenByDefault: true,
      notes:
        `SRD 5.1 (2014) species, not in SRD 5.2.1. With the 2024 rules your background gives your ability score increases and every character knows Common plus two languages, so skip the 2014 increase (${asiText ?? asi}) and the 2014 language list.`,
    });
  }

  // 2014 Fighting Styles with no 2024 Fighting Style feat
  const featNames = new Set(src.bits.feats.map((f) => normName(f.name)));
  for (const index of FIGHTING_STYLES_2014) {
    const f = src.bits2014.features.find((x) => x.index === index);
    if (!f) {
      err(`2014 feature ${index} missing`);
      continue;
    }
    const name = f.name.replace(/^Fighting Style:\s*/, '');
    if (featNames.has(normName(name))) err(`2014 Fighting Style ${name} exists in SRD 5.2.1; remove it`);
    makeCard('feats', {
      id: `feat-${slug(name)}-2014`,
      category: 'feat',
      name,
      classes: ['fighter', 'paladin', 'ranger'],
      level: 1,
      fullText: toCardText(f.desc.join('\n\n')),
      source: S51,
      prerequisite: 'Fighting Style Feature',
      optionOf: FIGHTING_STYLE_FEATURES,
      tags: ['fighting-style'],
    });
  }

  // 2014 Eldritch Invocations with no 2024 invocation of the same name
  const invocations2024 = new Map(
    cards['class-features'].filter((c) => c.tags.includes('eldritch-invocation')).map((c) => [normName(c.name), c.id]),
  );
  const inv2014 = src.bits2014.features.filter((f) => f.parent?.index === 'eldritch-invocations');
  for (const f of inv2014) {
    const name = f.name.replace(/^Eldritch Invocation:\s*/, '');
    if (invocations2024.has(normName(name))) continue;
    const replacement = INVOCATIONS_REPLACED[name];
    const replacedBy = replacement ? invocations2024.get(normName(replacement)) : undefined;
    if (replacement && !replacedBy) err(`2014 invocation ${name}: replacement ${replacement} not found`);
    const pre = f.prerequisites
      .map((p) => {
        if (p.type === 'level') return `Level ${p.level}+ Warlock`;
        if (p.type === 'feature') {
          const boon = PACT_BOONS_2014[p.feature?.split('/').pop() ?? ''];
          if (!boon) err(`2014 invocation ${name}: unknown prerequisite ${p.feature}`);
          return `${boon} Invocation`;
        }
        err(`2014 invocation ${name}: unhandled prerequisite type ${p.type}`);
        return '';
      })
      .filter(Boolean);
    if (!pre.some((p) => p.startsWith('Level')) && f.level > 1) pre.unshift(`Level ${f.level}+ Warlock`);
    const prerequisite = pre.join(', ');
    makeCard('class-features', {
      id: `feature-warlock-invocation-${slug(name)}-2014`,
      category: 'class-feature',
      name,
      classes: ['warlock'],
      level: f.level,
      fullText: toCardText([`*Prerequisite: ${prerequisite}*`, ...f.desc].join('\n\n')),
      source: S51,
      grantedBy: [{ kind: 'class', id: 'warlock', level: f.level }],
      optionOf: ['feature-warlock-eldritch-invocations'],
      prerequisite,
      ...(replacedBy ? { replacedBy } : {}),
      tags: ['option', 'eldritch-invocation'],
    });
  }

  // ---------------------------------------------------------------- summaries, meta, files
  const unused: string[] = [];
  for (const out of Object.keys(cards) as OutputName[]) {
    const ids = new Set(cards[out].map((c) => c.id));
    for (const c of cards[out]) if (!c.summary) err(`${c.id}: no summary in data/summaries/${out}.json`);
    for (const id of Object.keys(input.summaries[out])) if (!ids.has(id)) unused.push(`summary ${out}/${id}`);
  }
  const allIds = new Set(Object.values(cards).flat().map((c) => c.id));
  for (const id of Object.keys(meta)) if (!allIds.has(id)) unused.push(`card-meta ${id}`);
  for (const c of Object.values(cards).flat()) for (const s of c.spends ?? []) if (!allIds.has(s.card)) err(`${c.id}: spends unknown card ${s.card}`);

  const file = (list: Card[]): CardFile => ({ schemaVersion: SCHEMA_VERSION, attribution: RULES_ATTRIBUTION, cards: list });
  return {
    files: {
      'class-features': file(cards['class-features']),
      species: file(cards.species),
      backgrounds: file(cards.backgrounds),
      feats: file(cards.feats),
    },
    rules: {
      schemaVersion: SCHEMA_VERSION,
      attribution: RULES_ATTRIBUTION,
      classes: classInfos,
      subclasses: subclassInfos,
      species: speciesInfos,
      backgrounds: backgroundInfos,
    },
    errors,
    unused,
  };
}

/** Parses the Open5e "core traits" two-column table into { label: value }. */
export function coreTraits(markdown: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of markdown.split('\n')) {
    const cells = line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
    if (cells.length === 2 && cells[0] && !/^-+$/.test(cells[0])) out[cells[0]] = cells[1];
  }
  return out;
}

export type { GrantedBy };
