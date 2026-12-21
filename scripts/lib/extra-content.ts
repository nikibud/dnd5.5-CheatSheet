// Hand-written rules that are not in the SRD (data/extra/*.json), merged into the generated
// files by build-rules.ts (subclass + feature cards), build-spells.ts (spell cards) and
// build-beasts.ts (beast stat blocks).
// Every text in those files is our own short summary, never a book's wording.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Card, CardType, ActionCost, Source, Spend, Uses } from '../../src/data/cardSchema.ts';
import type { BackgroundInfo, RulesFile, SpeciesInfo, SubclassInfo } from '../../src/data/rulesSchema.ts';
import type { Beast } from '../../src/data/beastSchema.ts';

export interface ExtraFeature {
  id: string;
  name: string;
  level: number;
  type: CardType;
  actionCost: ActionCost;
  range?: string;
  uses?: Uses;
  /** #66: pools a use spends from (Bend Luck → Sorcery Points, Wrath of the Sea → Wild Shape, Hand of Harm → Focus Points). */
  spends?: Spend[];
  /** #66: how many options of this feature are picked, by class level (Combat Superiority → maneuvers). */
  optionCount?: Record<string, number>;
  summary: string;
  fullText: string;
}

export interface ExtraFile {
  /** What the file holds and that its texts are our own summaries (not merged anywhere). */
  about?: string;
  subclass?: SubclassInfo;
  features?: ExtraFeature[];
  /**
   * #66: whole option cards of the subclass's features (Battle Master maneuvers, `optionOf` set),
   * merged into class-features.json after the features.
   */
  options?: Card[];
  spells?: Card[];
  /** Beast stat blocks that are not in the SRD (#71), merged by build-beasts.ts. */
  beasts?: Beast[];
  /** Whole feat cards, merged into public/data/feats.json. */
  feats?: Card[];
  /** #64: whole species (rules.json entries) and their trait cards (species.json). */
  species?: SpeciesInfo[];
  speciesTraits?: Card[];
  /** #62: whole backgrounds; their card (background-<id>) is made from these fields. */
  backgrounds?: ExtraBackground[];
}

/** A background as rules.json holds it, minus the card id, plus the card's one-line summary. */
export interface ExtraBackground extends Omit<BackgroundInfo, 'card'> {
  summary: string;
}

/** Sources a data/extra/ file may use: never an SRD (that text comes from the SRD builds). */
export const EXTRA_SOURCES: readonly Source[] = ['PHB 2024', 'MotM 2022', 'UA 2025'];

/** Problems with one extra file that the card validator does not catch. */
export function validateExtraFile(file: ExtraFile): string[] {
  const errors: string[] = [];
  const check = (what: string, source: Source) => {
    if (!EXTRA_SOURCES.includes(source)) errors.push(`data/extra ${what}: source must be one of ${EXTRA_SOURCES.join(', ')}, not "${source}"`);
  };
  if (file.subclass) check(file.subclass.id, file.subclass.source);
  for (const sp of file.species ?? []) {
    check(sp.id, sp.source);
    for (const t of sp.traits)
      if (!file.speciesTraits?.some((c) => c.id === t)) errors.push(`data/extra ${sp.id}: trait card ${t} is not in this file`);
  }
  for (const b of file.backgrounds ?? []) {
    check(b.id, b.source);
    if (b.abilityScores.length !== 3 || new Set(b.abilityScores).size !== 3) errors.push(`data/extra ${b.id}: needs three different abilities`);
    if (b.skills.length !== 2) errors.push(`data/extra ${b.id}: needs two skills`);
  }
  for (const c of file.speciesTraits ?? []) if (c.category !== 'species-trait') errors.push(`data/extra ${c.id}: speciesTraits need category "species-trait"`);
  for (const c of file.options ?? [])
    if (!c.optionOf?.length || !file.features?.some((f) => c.optionOf!.includes(f.id)))
      errors.push(`data/extra ${c.id}: options need optionOf naming a feature of this file`);
  for (const c of [...(file.spells ?? []), ...(file.feats ?? []), ...(file.speciesTraits ?? []), ...(file.options ?? [])]) {
    check(c.id, c.source);
    if (c.id.endsWith('-2014') || c.tags.includes('2014')) errors.push(`data/extra ${c.id}: 2014 cards come from SRD 5.1 only`);
  }
  return errors;
}

export function loadExtraFiles(root: string): ExtraFile[] {
  const dir = join(root, 'data', 'extra');
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as ExtraFile);
}

/** Feature cards for an extra subclass, in the same shape the SRD subclass cards have, then its option cards (#66). */
export function extraFeatureCards(file: ExtraFile): Card[] {
  const sub = file.subclass;
  if (!sub) return [];
  const features: Card[] = (file.features ?? []).map((f) => ({
    id: f.id,
    category: 'subclass-feature',
    name: f.name,
    type: f.type,
    actionCost: f.actionCost,
    ...(f.range ? { range: f.range } : {}),
    concentration: false,
    ...(f.uses ? { uses: f.uses } : {}),
    ...(f.spends ? { spends: f.spends } : {}),
    ...(f.optionCount ? { optionCount: f.optionCount } : {}),
    classes: [sub.classId],
    level: f.level,
    summary: f.summary,
    fullText: f.fullText,
    source: sub.source,
    tags: [sub.id],
    grantedBy: [{ kind: 'subclass', id: sub.id, level: f.level }],
  }));
  return [...features, ...(file.options ?? [])];
}

/** Add the extra subclasses to the rules catalogue and their class's subclass list. */
export function addExtraSubclasses(rules: RulesFile, files: ExtraFile[]): string[] {
  const errors: string[] = [];
  for (const { subclass } of files) {
    if (!subclass) continue;
    const cls = rules.classes.find((c) => c.id === subclass.classId);
    if (!cls) {
      errors.push(`${subclass.id}: unknown class ${subclass.classId}`);
      continue;
    }
    const levels = Object.keys(subclass.features).map(Number);
    const tableLevels = cls.levels.filter((l) => l.subclassFeature).map((l) => l.level);
    if (levels.join() !== tableLevels.join())
      errors.push(`${subclass.id}: feature levels ${levels.join()} differ from the ${cls.id} table (${tableLevels.join()})`);
    rules.subclasses.push(subclass);
    cls.subclasses.push(subclass.id);
  }
  return errors;
}

/** #64: add the extra species (e.g. Tabaxi, Githzerai) to the rules catalogue, after the SRD ones. */
export function addExtraSpecies(rules: RulesFile, files: ExtraFile[]): string[] {
  const errors: string[] = [];
  for (const sp of files.flatMap((f) => f.species ?? [])) {
    if (rules.species.some((s) => s.id === sp.id)) errors.push(`${sp.id}: species already exists`);
    rules.species.push(sp);
  }
  return errors;
}

const ABILITY_FULL: Record<string, string> = {
  str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma',
};

/**
 * #62: add the extra backgrounds (PHB 2024) to the rules catalogue, make their cards and mark
 * their origin feat as granted by them. Call after every feat card is in `featCards`.
 * The list is then sorted by name so creation shows one alphabetical list.
 */
export function addExtraBackgrounds(rules: RulesFile, files: ExtraFile[], featCards: Card[]): { cards: Card[]; errors: string[] } {
  const errors: string[] = [];
  const cards: Card[] = [];
  for (const { summary, ...b } of files.flatMap((f) => f.backgrounds ?? [])) {
    if (rules.backgrounds.some((x) => x.id === b.id)) errors.push(`${b.id}: background already exists`);
    const feat = featCards.find((c) => c.id === b.feat.card);
    if (!feat) {
      errors.push(`background ${b.id}: feat card ${b.feat.card} missing`);
      continue;
    }
    (feat.grantedBy ??= []).push({ kind: 'background', id: b.id });
    const card = `background-${b.id}`;
    cards.push({
      id: card,
      category: 'background',
      name: b.name,
      type: 'passive',
      actionCost: 'none',
      concentration: false,
      classes: [],
      level: 1,
      summary,
      fullText: [
        `**Ability Scores:** ${b.abilityScores.map((a) => ABILITY_FULL[a]).join(', ')}`,
        `**Feat:** ${feat.name}${b.feat.note ? ` (${b.feat.note})` : ''}`,
        `**Skill Proficiencies:** ${b.skills.join(' and ')}`,
        `**Tool Proficiency:** ${b.tool}`,
        `**Equipment:** ${b.equipment.replace(/^Choose A or B:/, '_Choose A or B:_')}`,
      ].join('\n\n'),
      source: b.source,
      tags: [],
      grantedBy: [{ kind: 'background', id: b.id }],
    });
    rules.backgrounds.push({ ...b, card });
  }
  rules.backgrounds.sort((x, y) => x.name.localeCompare(y.name));
  return { cards, errors };
}

/** Insert extra spell cards into the (id-sorted) spell list. */
export function addExtraSpells(cards: Card[], files: ExtraFile[]): void {
  for (const spell of files.flatMap((f) => f.spells ?? [])) {
    const at = cards.findIndex((c) => c.id.localeCompare(spell.id) > 0);
    cards.splice(at === -1 ? cards.length : at, 0, spell);
  }
}
