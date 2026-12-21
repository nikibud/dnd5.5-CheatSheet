// Checks a tips file (data/tactics/<classId>.json, #49) against the format in tacticsSchema.ts
// and against the rules data: every named card exists, is a 2024 card, and can be had by that
// class (and subclass) at the tip's minimum level. Used by `npm run data:validate` and the tests.
// Pure functions, plain erasable TypeScript (imported by Node scripts).

import { CLASS_IDS, type Card, type ClassId } from '../data/cardSchema.ts';
import type { RulesFile } from '../data/rulesSchema.ts';
import {
  MAX_SUMMARY_LENGTH,
  MAX_SUMMARY_WORDS,
  MAX_TIP_LENGTH,
  MAX_TIP_SENTENCES,
  TACTICS_SCHEMA_VERSION,
  TIP_GROUPS,
  TOKEN,
  plainText,
  tipCards,
  type TacticsFile,
  type Tip,
} from './tacticsSchema.ts';

export interface TacticsContext {
  rules: RulesFile;
  cards: Map<string, Card>;
}

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TIP_KEYS = new Set(['id', 'group', 'subclass', 'minLevel', 'maxLevel', 'summary', 'text', 'fallbackSummary', 'fallback', 'requires']);
const isLevel = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 20;

/** Sentences in a plain text: runs ending in . ! or ? (or the end). */
export function sentenceCount(text: string): number {
  return text
    .split(/[.!?]+(?=\s|$)/)
    .map((s) => s.trim())
    .filter(Boolean).length;
}

/**
 * The first level of `classId` (with `subclass`) at which a character can have the card, or a
 * reason it never can. Class features: the level in the class table. Subclass features and
 * always-prepared spells: the level in the subclass. Spells on the class list: the first level
 * with a slot of the spell's level (cantrips: 1), also for a subclass that casts from another list
 * (Eldritch Knight). Picked options of a subclass feature (maneuvers): the later of that feature's
 * level and their own. Species traits, backgrounds and origin feats
 * don't depend on the class: level 1.
 */
export function earliestLevel(cardId: string, classId: ClassId, subclass: string | undefined, ctx: TacticsContext): number | string {
  const card = ctx.cards.get(cardId);
  if (!card) return `unknown card "${cardId}"`;
  if (card.source === 'SRD 5.1 (2014)') return `"${cardId}" is a 2014 card; name the 2024 one`;
  const cls = ctx.rules.classes.find((c) => c.id === classId);
  if (!cls) return `unknown class "${classId}"`;
  const subs = ctx.rules.subclasses.filter((s) => s.classId === classId);
  const sub = subs.find((s) => s.id === subclass);

  const classRow = cls.levels.find((l) => l.features.includes(cardId));
  if (classRow) return classRow.level;

  // A picked option (Eldritch Invocation, Metamagic option): the later of the level of the class
  // feature that offers it and the option's own level (its "Level N+" prerequisite).
  const parentRow = card.optionOf && cls.levels.find((l) => l.features.some((f) => card.optionOf!.includes(f)));
  if (parentRow) return Math.max(parentRow.level, card.level);

  const subLevel = (s: (typeof subs)[number], field: 'features' | 'alwaysPrepared', id = cardId) =>
    Object.entries(s[field] ?? {})
      .filter(([, ids]) => ids.includes(id))
      .map(([lvl]) => Number(lvl))
      .sort((a, b) => a - b)[0];

  // A picked option of a subclass feature (Battle Master maneuvers): the later of that feature's
  // level in the subclass and the option's own level.
  const parentSub = sub && card.optionOf?.map((f) => subLevel(sub, 'features', f)).find((l) => l !== undefined);
  if (parentSub !== undefined) return Math.max(parentSub, card.level);

  if (card.category === 'subclass-feature' || subs.some((s) => subLevel(s, 'features') !== undefined)) {
    const lvl = sub ? subLevel(sub, 'features') : undefined;
    if (lvl !== undefined) return lvl;
    const owner = subs.find((s) => subLevel(s, 'features') !== undefined);
    return owner
      ? `"${cardId}" is a ${owner.name} feature; give the tip "subclass": "${owner.id}"`
      : `"${cardId}" is not a ${cls.name} feature`;
  }

  if (card.category === 'spell') {
    const always = sub ? subLevel(sub, 'alwaysPrepared') : undefined;
    let fromList: number | undefined;
    if (card.classes.includes(classId)) {
      if (card.level === 0) fromList = cls.spellcasting ? 1 : undefined;
      else
        fromList = cls.levels.find((l) =>
          l.pactSlots ? l.pactSlots.level >= card.level : (l.spellSlots?.[card.level - 1] ?? 0) > 0,
        )?.level;
    }
    // A subclass that casts from another class's list (Eldritch Knight: Wizard): the first level
    // with a cantrip, or with a slot of the spell's level, in the subclass's own table.
    const sc = sub?.spellcasting;
    let fromSub: number | undefined;
    if (sc && card.classes.includes(sc.list)) {
      const has = card.level === 0 ? Object.entries(sc.cantrips).filter(([, n]) => n > 0) : Object.entries(sc.spellSlots).filter(([, slots]) => (slots[card.level - 1] ?? 0) > 0);
      fromSub = has.map(([lvl]) => Number(lvl)).sort((a, b) => a - b)[0];
    }
    const best = Math.min(always ?? Infinity, fromList ?? Infinity, fromSub ?? Infinity);
    if (best !== Infinity) return best;
    return `"${cardId}" is not on the ${cls.name} spell list${sub ? ` or always prepared by ${sub.name}` : ''}${sc ? ` or the ${sub!.name} list` : ''}`;
  }

  if (card.category === 'class-feature') return `"${cardId}" is not a ${cls.name} feature`;
  return 1;
}

/** Words in a phrase (runs of non-space characters). */
export const wordCount = (text: string): number => text.trim().split(/\s+/).filter(Boolean).length;

/** Problems with a summary phrase: short, one line, plain words, no closing full stop. */
export function summaryProblems(field: string, value: unknown): string[] {
  if (typeof value !== 'string' || !value.trim()) return [`missing "${field}"`];
  const out: string[] = [];
  if (value !== value.trim() || /\s{2,}|\n/.test(value)) out.push(`"${field}" has extra spaces or a line break`);
  if (value.length > MAX_SUMMARY_LENGTH) out.push(`"${field}" is ${value.length} characters; keep it to ${MAX_SUMMARY_LENGTH}`);
  const words = wordCount(value);
  if (words > MAX_SUMMARY_WORDS) out.push(`"${field}" is ${words} words; keep it to ${MAX_SUMMARY_WORDS}`);
  if (/[{}]/.test(value)) out.push(`"${field}" must not use {card-id} tokens: write the card name as plain words`);
  if (/\.$/.test(value)) out.push(`"${field}" is a short phrase: drop the final full stop`);
  return out;
}

/** Problems in one tips file; `seenIds` collects tip ids across files (they must be unique overall). */
export function validateTacticsFile(data: unknown, ctx: TacticsContext, seenIds = new Set<string>()): string[] {
  const errors: string[] = [];
  if (!data || typeof data !== 'object') return ['not a JSON object'];
  const file = data as Partial<TacticsFile>;
  if (file.schemaVersion !== TACTICS_SCHEMA_VERSION) errors.push(`"schemaVersion" must be ${TACTICS_SCHEMA_VERSION}`);
  if (!(CLASS_IDS as readonly unknown[]).includes(file.classId)) return [...errors, `"classId" must be one of ${CLASS_IDS.join(', ')}`];
  if (!Array.isArray(file.tips)) return [...errors, '"tips" must be an array'];
  const classId = file.classId as ClassId;
  const subclasses = ctx.rules.subclasses.filter((s) => s.classId === classId);

  file.tips.forEach((raw: unknown, i) => {
    const t = (raw ?? {}) as Partial<Tip>;
    const where = typeof t.id === 'string' && t.id ? t.id : `tip ${i + 1}`;
    const err = (msg: string) => errors.push(`${where}: ${msg}`);
    if (!raw || typeof raw !== 'object') return err('not an object');
    for (const k of Object.keys(t)) if (!TIP_KEYS.has(k)) err(`unknown field "${k}"`);

    if (typeof t.id !== 'string' || !ID.test(t.id)) err('"id" must be kebab-case');
    else if (seenIds.has(t.id)) err('duplicate id');
    else seenIds.add(t.id);
    if (!(TIP_GROUPS as readonly unknown[]).includes(t.group)) err(`"group" must be one of ${TIP_GROUPS.join(', ')}`);
    if (t.subclass !== undefined && !subclasses.some((s) => s.id === t.subclass))
      err(`"subclass" "${t.subclass}" is not a ${classId} subclass (${subclasses.map((s) => s.id).join(', ')})`);
    if (!isLevel(t.minLevel)) err('"minLevel" must be a whole number 1–20');
    if (t.maxLevel !== undefined && (!isLevel(t.maxLevel) || (isLevel(t.minLevel) && t.maxLevel < t.minLevel)))
      err('"maxLevel" must be a whole number from minLevel to 20');
    if (t.requires !== undefined && (!Array.isArray(t.requires) || t.requires.some((r) => typeof r !== 'string')))
      err('"requires" must be a list of card ids');

    const subLevel = subclasses.find((s) => s.id === t.subclass) ? ctx.rules.classes.find((c) => c.id === classId)?.subclassLevel : undefined;
    if (subLevel && isLevel(t.minLevel) && t.minLevel < subLevel) err(`"minLevel" ${t.minLevel} is below the subclass level ${subLevel}`);

    for (const field of ['text', 'fallback'] as const) {
      const value = t[field];
      if (typeof value !== 'string' || !value.trim()) {
        err(`missing "${field}"`);
        continue;
      }
      const plain = plainText(value, (id) => ctx.cards.get(id)?.name ?? id);
      if (plain.length > MAX_TIP_LENGTH) err(`"${field}" is ${plain.length} characters; keep it to ${MAX_TIP_LENGTH}`);
      const n = sentenceCount(plain);
      if (n > MAX_TIP_SENTENCES) err(`"${field}" has ${n} sentences; keep it to ${MAX_TIP_SENTENCES}`);
      if (/[{}]/.test(value.replace(TOKEN, ''))) err(`"${field}" has a broken {card-id} token`);
      if (field === 'fallback' && new RegExp(TOKEN.source).test(value)) err('"fallback" must not name cards: name a type of card instead');
    }

    for (const field of ['summary', 'fallbackSummary'] as const) for (const m of summaryProblems(field, t[field])) err(m);

    if (typeof t.text !== 'string' || !Array.isArray(t.requires ?? [])) return;
    // The fallback is shown to characters who lack the tip's cards, so its summary can't name them.
    if (typeof t.fallbackSummary === 'string') {
      const lower = t.fallbackSummary.toLowerCase();
      for (const id of tipCards(t as Tip)) {
        const name = ctx.cards.get(id)?.name;
        if (name && lower.includes(name.toLowerCase())) err(`"fallbackSummary" names "${name}": name a type of card instead`);
      }
    }
    for (const id of tipCards(t as Tip)) {
      const lvl = earliestLevel(id, classId, t.subclass, ctx);
      if (typeof lvl === 'string') err(lvl);
      else if (isLevel(t.minLevel) && t.minLevel < lvl) err(`"minLevel" ${t.minLevel} is too low: "${id}" needs level ${lvl}`);
    }
  });
  return errors;
}

/**
 * Coverage: tips per group a character of `classId` (with `subclass`, or class tips only) can see
 * at `level` if they had every card. Used by the "at least 2 per group" data test.
 */
export function tipsPerGroup(file: TacticsFile, opts: { subclass?: string; level: number; subclassOnly?: boolean }): Record<string, number> {
  const out: Record<string, number> = Object.fromEntries(TIP_GROUPS.map((g) => [g, 0]));
  for (const t of file.tips) {
    if (opts.subclassOnly ? t.subclass !== opts.subclass : t.subclass !== undefined && t.subclass !== opts.subclass) continue;
    if (t.minLevel > opts.level || (t.maxLevel ?? 20) < opts.level) continue;
    out[t.group]++;
  }
  return out;
}
