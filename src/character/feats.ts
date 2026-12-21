// Feats (#61): prerequisites, the choices a feat asks for (Resilient's ability, Elemental Adept's
// damage type, Fey-Touched's spell) and the spell cards feats give. Pure functions, no I/O.
// rules.ts finds where a character took each feat (featSlots) and calls these; FeatPicker.tsx
// is the reusable picker UI (creation, Level Up, and later backgrounds #62 / editing #76).
//
// 2024 rules (PHB 2024 "Feats"; SRD 5.2.1 for the SRD feats):
// - A feat can be taken only once unless its text says it is repeatable (REPEATABLE_FEATS).
// - Prerequisites: a character level ("Level 4+"), a class feature ("Spellcasting or Pact Magic
//   Feature", "Fighting Style Feature"), armor training ("Medium Armor Training") or an ability
//   score ("Strength or Dexterity 13+"). The record has no ability scores, so that last kind is
//   shown but not checked; the others hide the feat when not met.
// - Fey-Touched, Shadow-Touched, Telekinetic and Telepathic give spells (card `grantsSpells`,
//   plus a `spell` choice): they are added as an extra spell group keyed like the feat's choices.

import { ABILITIES, type Ability, type Card, type ClassId, type FeatChoice } from '../data/cardSchema.ts';
import { isVisible } from '../data/visibility.ts';
import type { ExtraSpells } from './schema.ts';

export const ABILITY_NAMES: Record<Ability, string> = {
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma',
};

/** The 18 skills of the 2024 rules. */
export const SKILLS = [
  'Acrobatics',
  'Animal Handling',
  'Arcana',
  'Athletics',
  'Deception',
  'History',
  'Insight',
  'Intimidation',
  'Investigation',
  'Medicine',
  'Nature',
  'Perception',
  'Performance',
  'Persuasion',
  'Religion',
  'Sleight of Hand',
  'Stealth',
  'Survival',
] as const;

/** The 13 damage types. */
export const DAMAGE_TYPES = [
  'Acid',
  'Bludgeoning',
  'Cold',
  'Fire',
  'Force',
  'Lightning',
  'Necrotic',
  'Piercing',
  'Poison',
  'Psychic',
  'Radiant',
  'Slashing',
  'Thunder',
] as const;

/** Feats whose text allows taking them more than once. */
export const REPEATABLE_FEATS: ReadonlySet<string> = new Set([
  'feat-ability-score-improvement',
  'feat-magic-initiate',
  'feat-skilled',
  'feat-elemental-adept',
]);

/**
 * Where a feat was taken, so a repeatable feat taken twice keeps two sets of choices:
 * "<feat id>@<slot>", the slot being the choice group (e.g. an ASI key), the species trait
 * (Versatile) or "background".
 */
export const featKey = (featId: string, slot: string) => `${featId}@${slot}`;
export const featIdOfKey = (key: string) => key.slice(0, key.indexOf('@') === -1 ? undefined : key.indexOf('@'));

export const BACKGROUND_SLOT = 'background';

/** One feat the character has and where it came from. */
export interface FeatSlot {
  /** featKey(feat.id, slot). */
  key: string;
  slot: string;
  feat: Card;
  /** Wizard step that asks for the feat's choices. */
  step: 'species' | 'background' | 'choices';
}

// ---------- Prerequisites ----------

export type ArmorKind = 'light' | 'medium' | 'heavy' | 'shield';

/** Armor training that feats give. */
export const ARMOR_FEATS: Record<string, ArmorKind[]> = {
  'feat-lightly-armored': ['light', 'shield'],
  'feat-moderately-armored': ['medium', 'shield'],
  'feat-heavily-armored': ['heavy'],
};

/** "Light, Medium, and Heavy armor and Shields" → light, medium, heavy, shield. */
export function armorFromText(text: string): ArmorKind[] {
  const t = text.toLowerCase();
  return (['light', 'medium', 'heavy', 'shield'] as const).filter((k) => t.includes(k));
}

/** What the character has that feat prerequisites ask for. */
export interface PrereqContext {
  level: number;
  /** Has a Spellcasting or Pact Magic feature. */
  spellcasting: boolean;
  /** Has a Fighting Style feature. */
  fightingStyle: boolean;
  armor: ReadonlySet<ArmorKind>;
}

const ARMOR_PART = /^(Light|Medium|Heavy) Armor Training$/i;
const ABILITY_PART = /^(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)\b.* \d+\+$/;

const BARE_ABILITY = /^(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)$/;

/** "Level 4+, Intelligence, Wisdom or Charisma 13+" → ["Level 4+", "Intelligence, Wisdom or Charisma 13+"]. */
export function prerequisiteParts(text: string): string[] {
  const out: string[] = [];
  let pending = '';
  for (const raw of text.split(/,\s*/)) {
    const part = pending ? `${pending}, ${raw}` : raw;
    if (BARE_ABILITY.test(raw.trim())) pending = part;
    else {
      out.push(part.trim());
      pending = '';
    }
  }
  if (pending) out.push(pending);
  return out;
}

/**
 * Why the character can't take this feat or option, or undefined when it can (as far as the
 * app knows: ability score parts are not checked, see abilityPrerequisite).
 */
export function prerequisiteProblem(card: Card, ctx: PrereqContext): string | undefined {
  if (!card.prerequisite) return undefined;
  for (const part of prerequisiteParts(card.prerequisite)) {
    const lvl = /^Level (\d+)\+/.exec(part);
    if (lvl && ctx.level < Number(lvl[1])) return `Needs level ${lvl[1]}`;
    if (/^Spellcasting( or Pact Magic)? Feature$/.test(part) && !ctx.spellcasting) return 'Needs a Spellcasting or Pact Magic feature';
    if (part === 'Fighting Style Feature' && !ctx.fightingStyle) return 'Needs the Fighting Style feature';
    const armor = ARMOR_PART.exec(part);
    if (armor && !ctx.armor.has(armor[1].toLowerCase() as ArmorKind)) return `Needs ${armor[1]} armor training`;
    if (part === 'Shield Training' && !ctx.armor.has('shield')) return 'Needs Shield training';
  }
  return undefined;
}

/** The ability score part of a prerequisite ("Strength or Dexterity 13+"), which the app can't check. */
export function abilityPrerequisite(card: Card): string | undefined {
  return card.prerequisite ? prerequisiteParts(card.prerequisite).find((p) => ABILITY_PART.test(p)) : undefined;
}

// ---------- Choices ----------

export interface ChoiceOption {
  value: string;
  label: string;
  hint?: string;
}

/** What the choice options depend on. */
export interface ChoiceEnv {
  /** Every spell card. */
  spells: Card[];
  weapons: { id: string; name: string }[];
  /** The class's saving throw proficiencies (Resilient leaves them out). */
  savingThrows: Ability[];
  show2014: boolean;
}

export const choiceCount = (c: FeatChoice) => c.count ?? 1;

export function featChoiceOptions(choice: FeatChoice, env: ChoiceEnv): ChoiceOption[] {
  switch (choice.kind) {
    case 'ability': {
      const list = (choice.options as Ability[] | undefined) ?? [...ABILITIES];
      return list
        .filter((a) => !choice.notProficientSave || !env.savingThrows.includes(a))
        .map((a) => ({ value: a, label: ABILITY_NAMES[a] }));
    }
    case 'skill':
      return (choice.options ?? [...SKILLS]).map((s) => ({ value: s, label: s }));
    case 'damage-type':
      return (choice.options ?? [...DAMAGE_TYPES]).map((d) => ({ value: d, label: d }));
    case 'weapon':
      return env.weapons
        .filter((w) => !choice.options || choice.options.includes(w.id))
        .map((w) => ({ value: w.id, label: w.name }));
    case 'spell': {
      const want = choice.spell;
      return env.spells
        .filter(
          (s) =>
            s.category === 'spell' &&
            s.level === want?.level &&
            (!want.schools || (s.spell && want.schools.includes(s.spell.school))) &&
            isVisible(s, env.show2014),
        )
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((s) => ({ value: s.id, label: s.name, hint: s.summary }));
    }
  }
}

/** The picks stored for one feat: choice id → values. */
export type FeatPicks = Record<string, string[]>;

/** What still needs picking for one feat (plain English), empty when done. */
export function featChoiceProblems(feat: Card, picks: FeatPicks | undefined, env: ChoiceEnv): string[] {
  const p: string[] = [];
  for (const c of feat.choices ?? []) {
    const allowed = new Set(featChoiceOptions(c, env).map((o) => o.value));
    const values = [...new Set(picks?.[c.id] ?? [])];
    const n = choiceCount(c);
    if (values.some((v) => !allowed.has(v))) p.push(`${feat.name}: a pick for “${c.label}” isn’t allowed. Pick again.`);
    else if (values.length !== n) p.push(`${feat.name}: pick ${n === 1 ? 'one' : n} for “${c.label}”.`);
  }
  return p;
}

/** How a pick reads on the card: "Wisdom", "Fire, Cold", "Detect Magic". */
export function featChoiceText(feat: Card, picks: FeatPicks | undefined, nameOf: (kind: FeatChoice['kind'], value: string) => string | undefined): string | undefined {
  const parts = (feat.choices ?? [])
    .map((c) => (picks?.[c.id] ?? []).map((v) => nameOf(c.kind, v) ?? v).join(', '))
    .filter(Boolean);
  return parts.length ? parts.join(' · ') : undefined;
}

/** Name of a picked value, for featChoiceText. */
export function choiceValueName(kind: FeatChoice['kind'], value: string, lookup: { cards: Map<string, Card>; weapons?: { id: string; name: string }[] }): string | undefined {
  if (kind === 'ability') return ABILITY_NAMES[value as Ability];
  if (kind === 'spell') return lookup.cards.get(value)?.name;
  if (kind === 'weapon') return lookup.weapons?.find((w) => w.id === value)?.name;
  return value;
}

/**
 * #61: what each feat card shows as "Your choice", from the stored picks: card id → text. A
 * feat taken twice (Elemental Adept) shows both, separated by " / ".
 */
export function featChoiceLabels(
  featChoices: Record<string, FeatPicks> | undefined,
  lookup: { cards: Map<string, Card>; weapons?: { id: string; name: string }[] },
): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, picks] of Object.entries(featChoices ?? {})) {
    const feat = lookup.cards.get(featIdOfKey(key));
    if (!feat) continue;
    const text = featChoiceText(feat, picks, (kind, v) => choiceValueName(kind, v, lookup));
    if (text) out.set(feat.id, out.has(feat.id) ? `${out.get(feat.id)} / ${text}` : text);
  }
  return out;
}

// ---------- Spells from feats ----------

/**
 * One extra spell group per feat that gives spells: its fixed spells (`grantsSpells`) plus the
 * spells picked in its `spell` choices. The source is the feat's key; the list is the
 * character's class (the spells come from any list, so it is only a label).
 */
export function featSpellGroups(slots: FeatSlot[], featChoices: Record<string, FeatPicks> | undefined, classId: ClassId, cards: Map<string, Card>): ExtraSpells[] {
  const out: ExtraSpells[] = [];
  for (const s of slots) {
    const picked = (s.feat.choices ?? []).filter((c) => c.kind === 'spell').flatMap((c) => featChoices?.[s.key]?.[c.id] ?? []);
    const ids = [...new Set([...(s.feat.grantsSpells ?? []), ...picked])].filter((id) => cards.get(id)?.category === 'spell');
    if (!ids.length) continue;
    const isCantrip = (id: string) => cards.get(id)?.level === 0;
    out.push({ source: s.key, list: classId, cantrips: ids.filter(isCantrip), spells: ids.filter((id) => !isCantrip(id)) });
  }
  return out;
}
