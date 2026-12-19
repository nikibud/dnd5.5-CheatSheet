// Custom cards (#12): cards a player makes for things the SRD doesn't have (a subclass feature
// from the books, a magic item, a homebrew spell). They use the same Card shape as the SRD
// cards (docs/card-schema.md) with source "Custom", are stored on the character
// (`customCards`, docs/character-schema.md) so they travel with an export, and land in their
// tab through the normal characterTabs rules.
//
// The form edits a flat, string-based draft; `cardFromDraft()` turns it into a Card and runs
// the shared card validator, so a custom card can never be one the rest of the app can't show.
import type { ActionCost, Card, CardType, Category, Recharge, SpellComponent, SpellSchool } from '../data/cardSchema.ts';
import { validateCard, MAX_SUMMARY_LENGTH } from '../data/validateCards.ts';
import type { CharacterRecord } from './schema.ts';

export const CUSTOM_ID_PREFIX = 'custom-';
export const MAX_CUSTOM_NAME = 60;
export const MAX_CUSTOM_TEXT = 5000;
export const MAX_CUSTOM_USES = 99;

export const isCustomCard = (card: Pick<Card, 'source'>): boolean => card.source === 'Custom';

/** A fresh custom card id, e.g. "custom-1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed" (valid kebab-case). */
export function newCustomId(uuid: () => string = () => crypto.randomUUID()): string {
  return CUSTOM_ID_PREFIX + uuid().toLowerCase();
}

/** What the custom card describes; only changes the "Cast"/"Use" wording on the card. */
export const CUSTOM_KINDS: { value: Exclude<Category, 'spell'>; label: string }[] = [
  { value: 'subclass-feature', label: 'Subclass feature' },
  { value: 'class-feature', label: 'Class feature' },
  { value: 'feat', label: 'Feat' },
  { value: 'species-trait', label: 'Species trait' },
  { value: 'background', label: 'Background feature' },
  { value: 'item', label: 'Magic item' },
  { value: 'other', label: 'Other' },
];

/** Spell casting time choices: the action cost, plus wording for "longer". */
export type SpellCost = 'action' | 'bonus-action' | 'reaction' | 'longer';

export interface CustomCardDraft {
  name: string;
  type: CardType;
  /** Non-spells only. */
  kind: Exclude<Category, 'spell'>;
  // Spells only (concentration too: non-spell cards always save false)
  spellLevel: number;
  school: SpellSchool;
  concentration: boolean;
  ritual: boolean;
  spellCost: SpellCost;
  /** Casting time text when spellCost is "longer", e.g. "10 minutes". */
  longerTime: string;
  components: SpellComponent[];
  material: string;
  // Everyone
  range: string;
  duration: string;
  /** Limited uses: empty = unlimited. */
  usesMax: string;
  recharge: Recharge;
  summary: string;
  fullText: string;
}

export function emptyCustomDraft(): CustomCardDraft {
  return {
    name: '',
    type: 'action',
    kind: 'subclass-feature',
    spellLevel: 1,
    school: 'evocation',
    concentration: false,
    ritual: false,
    spellCost: 'action',
    longerTime: '',
    components: ['V', 'S'],
    material: '',
    range: '',
    duration: '',
    usesMax: '',
    recharge: 'long-rest',
    summary: '',
    fullText: '',
  };
}

const SPELL_COST_TEXT: Record<Exclude<SpellCost, 'longer'>, string> = {
  action: 'Action',
  'bonus-action': 'Bonus Action',
  reaction: 'Reaction',
};

const TYPE_COST: Record<Exclude<CardType, 'spell'>, ActionCost> = {
  action: 'action',
  'bonus-action': 'bonus-action',
  reaction: 'reaction',
  passive: 'none',
};

const CONC = /^concentration,\s*/i;

/** Load a saved custom card back into the form. */
export function draftFromCard(card: Card): CustomCardDraft {
  const base = emptyCustomDraft();
  const isSpell = card.type === 'spell';
  const spellCost: SpellCost = isSpell && card.actionCost !== 'none' ? card.actionCost : 'action';
  return {
    ...base,
    name: card.name,
    type: card.type,
    kind: card.category === 'spell' ? base.kind : card.category,
    spellLevel: isSpell ? card.level : base.spellLevel,
    school: card.spell?.school ?? base.school,
    concentration: card.concentration,
    ritual: card.spell?.ritual ?? false,
    spellCost,
    longerTime: spellCost === 'longer' ? (card.castingTime ?? '') : '',
    components: card.spell?.components ?? base.components,
    material: card.spell?.material ?? '',
    range: card.range ?? '',
    duration: (card.duration ?? '').replace(CONC, ''),
    usesMax: typeof card.uses?.max === 'number' ? String(card.uses.max) : '',
    recharge: card.uses?.recharge ?? base.recharge,
    summary: card.summary,
    // The full text defaults to the summary; don't show it twice in the form.
    fullText: card.fullText === card.summary ? '' : card.fullText,
  };
}

export type DraftField = 'name' | 'summary' | 'fullText' | 'range' | 'duration' | 'longerTime' | 'components' | 'material' | 'usesMax';

export interface DraftResult {
  /** The card, also built (best effort) when there are problems, for the live preview. */
  card: Card;
  /** Field → message for the player. Empty when the card can be saved. */
  problems: Partial<Record<DraftField, string>>;
}

const tidy = (s: string) => s.trim().replace(/[ \t]+/g, ' ');

/**
 * Build the Card for a draft. `id` keeps an edited card's id; `level` is the character level,
 * stored on non-spell cards as the level the feature was gained at.
 */
export function cardFromDraft(draft: CustomCardDraft, opts: { id: string; level: number; previous?: Card }): DraftResult {
  const problems: DraftResult['problems'] = {};
  const isSpell = draft.type === 'spell';
  const name = tidy(draft.name);
  const summary = draft.summary.trim();
  const fullText = draft.fullText.trim();

  if (!name) problems.name = 'Give the card a name.';
  else if (name.length > MAX_CUSTOM_NAME) problems.name = `Keep the name to ${MAX_CUSTOM_NAME} characters or fewer.`;
  if (!summary) problems.summary = 'Write a short summary: it is what the front of the card shows.';
  else if (summary.length > MAX_SUMMARY_LENGTH) problems.summary = `Keep the summary to ${MAX_SUMMARY_LENGTH} characters (now ${summary.length}). Put the rest in Full rules text.`;
  if (fullText.length > MAX_CUSTOM_TEXT) problems.fullText = `Keep the full text to ${MAX_CUSTOM_TEXT} characters.`;

  let uses: Card['uses'];
  if (draft.usesMax.trim()) {
    const n = Number(draft.usesMax);
    if (!Number.isInteger(n) || n < 1 || n > MAX_CUSTOM_USES) problems.usesMax = `Uses must be a whole number from 1 to ${MAX_CUSTOM_USES}, or empty.`;
    else uses = { max: n, recharge: draft.recharge };
  }

  const range = tidy(draft.range);
  const durationText = tidy(draft.duration).replace(CONC, '');
  let card: Card;
  if (isSpell) {
    const longer = tidy(draft.longerTime);
    if (draft.spellCost === 'longer' && !longer) problems.longerTime = 'Say how long it takes to cast, e.g. “1 minute”.';
    if (!range) problems.range = 'Spells need a range, e.g. “60 feet”, “Self” or “Touch”.';
    if (!durationText) problems.duration = 'Spells need a duration, e.g. “Instantaneous” or “1 minute”.';
    if (draft.components.length === 0) problems.components = 'Pick at least one component.';
    const components = (['V', 'S', 'M'] as const).filter((c) => draft.components.includes(c));
    const material = tidy(draft.material);
    if (components.includes('M') && !material) problems.material = 'Say what the material component is.';
    card = {
      id: opts.id,
      category: 'spell',
      name: name || 'New spell',
      type: 'spell',
      actionCost: draft.spellCost,
      castingTime: draft.spellCost === 'longer' ? longer || 'Longer than an action' : SPELL_COST_TEXT[draft.spellCost],
      range: range || '—',
      duration: (draft.concentration ? 'Concentration, ' : '') + (durationText || '—'),
      concentration: draft.concentration,
      classes: opts.previous?.classes ?? [],
      level: Math.min(9, Math.max(0, Math.trunc(draft.spellLevel))),
      summary: summary || 'Your summary shows here.',
      fullText: fullText || summary || 'Your summary shows here.',
      source: 'Custom',
      tags: [],
      spell: {
        school: draft.school,
        ritual: draft.ritual,
        components: components.length ? components : ['V'],
        ...(components.includes('M') ? { material: material || '—' } : {}),
      },
    };
  } else {
    const level =
      opts.previous && opts.previous.category !== 'spell' ? opts.previous.level : Math.min(20, Math.max(1, Math.trunc(opts.level) || 1));
    card = {
      id: opts.id,
      category: draft.kind,
      name: name || 'New card',
      type: draft.type,
      actionCost: TYPE_COST[draft.type as Exclude<CardType, 'spell'>],
      ...(range ? { range } : {}),
      ...(durationText ? { duration: durationText } : {}),
      concentration: false,
      classes: opts.previous?.classes ?? [],
      level,
      summary: summary || 'Your summary shows here.',
      fullText: fullText || summary || 'Your summary shows here.',
      source: 'Custom',
      tags: [],
    };
  }
  if (uses) card.uses = uses;

  // Belt and braces: whatever the form allows must pass the shared validator.
  if (Object.keys(problems).length === 0) {
    const invalid = validateCard(card);
    if (invalid.length) problems.name = `This card can’t be saved: ${invalid[0]}`;
  }
  return { card, problems };
}

/** The record with `card` added, or replacing the custom card with the same id. */
export function withCustomCard(record: CharacterRecord, card: Card): CharacterRecord {
  const exists = record.customCards.some((c) => c.id === card.id);
  return {
    ...record,
    customCards: exists ? record.customCards.map((c) => (c.id === card.id ? card : c)) : [...record.customCards, card],
  };
}

/** The record without the custom card (and anything that refers to it: spent uses, feature/spell lists). */
export function withoutCustomCard(record: CharacterRecord, id: string): CharacterRecord {
  const { [id]: _spent, ...resources } = record.resources;
  void _spent;
  const drop = (ids: string[]) => ids.filter((x) => x !== id);
  return {
    ...record,
    customCards: record.customCards.filter((c) => c.id !== id),
    features: drop(record.features),
    spells: {
      ...record.spells,
      cantrips: drop(record.spells.cantrips),
      prepared: drop(record.spells.prepared),
      extra: record.spells.extra.map((e) => ({ ...e, cantrips: drop(e.cantrips), spells: drop(e.spells) })),
    },
    resources,
  };
}
