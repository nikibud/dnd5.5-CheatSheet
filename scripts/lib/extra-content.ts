// Hand-written rules that are not in the SRD (data/extra/*.json), merged into the generated
// files by build-rules.ts (subclass + feature cards), build-spells.ts (spell cards) and
// build-beasts.ts (beast stat blocks).
// Every text in those files is our own short summary, never a book's wording.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Card, CardType, ActionCost, Uses } from '../../src/data/cardSchema.ts';
import type { RulesFile, SubclassInfo } from '../../src/data/rulesSchema.ts';
import type { Beast } from '../../src/data/beastSchema.ts';

export interface ExtraFeature {
  id: string;
  name: string;
  level: number;
  type: CardType;
  actionCost: ActionCost;
  range?: string;
  uses?: Uses;
  summary: string;
  fullText: string;
}

export interface ExtraFile {
  subclass?: SubclassInfo;
  features?: ExtraFeature[];
  spells?: Card[];
  /** Beast stat blocks that are not in the SRD (#71), merged by build-beasts.ts. */
  beasts?: Beast[];
}

export function loadExtraFiles(root: string): ExtraFile[] {
  const dir = join(root, 'data', 'extra');
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as ExtraFile);
}

/** Feature cards for an extra subclass, in the same shape the SRD subclass cards have. */
export function extraFeatureCards(file: ExtraFile): Card[] {
  const sub = file.subclass;
  if (!sub) return [];
  return (file.features ?? []).map((f) => ({
    id: f.id,
    category: 'subclass-feature',
    name: f.name,
    type: f.type,
    actionCost: f.actionCost,
    ...(f.range ? { range: f.range } : {}),
    concentration: false,
    ...(f.uses ? { uses: f.uses } : {}),
    classes: [sub.classId],
    level: f.level,
    summary: f.summary,
    fullText: f.fullText,
    source: sub.source,
    tags: [sub.id],
    grantedBy: [{ kind: 'subclass', id: sub.id, level: f.level }],
  }));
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

/** Insert extra spell cards into the (id-sorted) spell list. */
export function addExtraSpells(cards: Card[], files: ExtraFile[]): void {
  for (const spell of files.flatMap((f) => f.spells ?? [])) {
    const at = cards.findIndex((c) => c.id.localeCompare(spell.id) > 0);
    cards.splice(at === -1 ? cards.length : at, 0, spell);
  }
}
