// Use tracking with Short and Long Rests (#9). Pure functions, no I/O: the UI is in
// ResourceTracker.tsx, saving in store.ts (updateResources).
//
// What is stored: only the *spent* count of each pool, in record.resources (keys: a card id,
// "slots:<level>", "pact-slots" or "free-cast:<spell id>" (#64)), so the maximum always comes from the rules data for the
// character's current level. Level Up (#10) changes the maximum and the counter stays right; a
// spent count above a smaller maximum is clamped when read.
//
// The one exception: a pool whose size is an ability modifier (Bardic Inspiration = Charisma
// modifier, minimum 1). The record has no ability scores, so the player sets that number once
// and it is kept as `max` on the same entry.
//
// Recharge rules come from each card's `uses` (docs/card-schema.md), checked against the SRD 5.2.1
// text in the data:
// - Long Rest: every pool and every spell slot back to full.
// - Short Rest: `recharge: "short-rest"` pools back to full (Focus Points, Action Surge, Stroke
//   of Luck, Adrenaline Rush, Boon of Fate); `regainOnShortRest` pools get back that many
//   (Wild Shape, Rage, Channel Divinity, Second Wind: one); `shortRestFromLevel` pools are full
//   from that level (Bardic Inspiration from Bard 5, Font of Inspiration); Warlock Pact Magic
//   slots back to full. Ordinary spell slots and long-rest pools stay spent.
// - Arcane Recovery, Magical Cunning, Natural Recovery and Font of Magic give back slots by the
//   player's choice: they are not automatic, the player returns slots with the + button.

import type { Ability, Card } from '../data/cardSchema.ts';
import { usesMax } from '../data/rules.ts';
import { casting, type RulesData } from './rules.ts';
import { characterCards } from './characterTabs.ts';
import type { CharacterRecord } from './schema.ts';

export type Counters = CharacterRecord['resources'];

export interface Pool {
  /** Key in record.resources: a card id, "slots:<level>", "pact-slots" or "free-cast:<spell id>". */
  key: string;
  kind: 'slots' | 'pact' | 'card';
  /** Row title: "Level 2 slots", "Pact slots (level 3)", or the card name. */
  title: string;
  /** What one use is called, plural: "Focus Points", "level 2 slots", "uses". */
  unit: string;
  /** Same, for one: "Focus Point", "level 2 slot", "use". */
  unitOne: string;
  cardId?: string;
  /** Spell level of the slots. */
  slotLevel?: number;
  max: number;
  used: number;
  left: number;
  /** How many spent uses a Short Rest gives back (max = all). */
  shortRest: number;
  /**
   * The maximum is an ability modifier the app doesn't know: the player sets it. With `base`
   * (#68, Arcane Ward) the pool is base + that modifier.
   */
  askMax?: { ability: Ability; min: number; base?: number };
}

const ABILITY_NAMES: Record<Ability, string> = {
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma',
};
export const abilityName = (a: Ability) => ABILITY_NAMES[a];

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const spentOf = (counters: Counters, key: string) => {
  const n = counters[key]?.spent;
  return Number.isInteger(n) && (n as number) > 0 ? (n as number) : 0;
};
const storedMax = (counters: Counters, key: string) => {
  const n = counters[key]?.max;
  return Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 30 ? (n as number) : undefined;
};

/** "Focus Points" → "Focus Point", "Superiority Dice" → "Superiority Die"; labels that are already singular stay as they are. */
export function singular(label: string): string {
  if (/ dice$/i.test(label)) return label.replace(/ice$/, 'ie'); // #66
  if (/ points$/i.test(label)) return label.replace(/s$/, '');
  if (/^(rages|uses|slots)$/i.test(label)) return label.replace(/s$/, '');
  if (/ slots$/i.test(label)) return label.replace(/s$/, '');
  // #68: "foretelling rolls", "free casts", "free Misty Steps", "Healing Light dice".
  if (/ (rolls|casts|steps)$/i.test(label)) return label.replace(/s$/, '');
  if (/ dice$/i.test(label)) return label.replace(/dice$/, 'die');
  return label;
}

function pool(p: Omit<Pool, 'left' | 'used'>, counters: Counters): Pool {
  const used = clamp(spentOf(counters, p.key), 0, p.max);
  return { ...p, used, left: p.max - used };
}

/** Every limited-use pool the character has: spell slots first, then card pools in card order. */
export function derivePools(record: CharacterRecord, data: RulesData, counters: Counters = record.resources): Pool[] {
  const out: Pool[] = [];
  const cast = casting(data.rules, record.classId, record.level, record.choices, record.subclassId ?? undefined);
  for (const s of cast?.slots ?? []) {
    if (s.count <= 0) continue;
    if (cast?.kind === 'pact')
      out.push(
        pool(
          {
            key: 'pact-slots',
            kind: 'pact',
            title: `Pact slots (level ${s.level})`,
            unit: 'Pact Magic slots',
            unitOne: 'Pact Magic slot',
            slotLevel: s.level,
            max: s.count,
            shortRest: s.count,
          },
          counters,
        ),
      );
    else
      out.push(
        pool(
          {
            key: `slots:${s.level}`,
            kind: 'slots',
            title: `Level ${s.level} slots`,
            unit: `level ${s.level} slots`,
            unitOne: `level ${s.level} slot`,
            slotLevel: s.level,
            max: s.count,
            shortRest: 0,
          },
          counters,
        ),
      );
  }

  const stats = { level: record.level };
  for (const card of characterCards(record, data)) {
    const uses = card.uses;
    if (!uses || card.category === 'spell') continue;
    let max = usesMax(uses, stats);
    let askMax: Pool['askMax'];
    if (max === undefined && typeof uses.max === 'object' && 'abilityModifier' in uses.max) {
      const min = uses.max.min ?? 1;
      askMax = { ability: uses.max.abilityModifier, min };
      max = Math.max(min, storedMax(counters, card.id) ?? min);
    } else if (max === undefined && uses.plusAbilityModifier) {
      // #68: level-based part + a modifier the player sets once (Arcane Ward); `max` stores the modifier.
      const base = usesMax({ ...uses, plusAbilityModifier: undefined }, stats);
      if (base !== undefined) {
        askMax = { ability: uses.plusAbilityModifier, min: 1, base };
        max = base + (storedMax(counters, card.id) ?? 1);
      }
    }
    if (!max || max < 1) continue; // below the first level of a class table
    const allBack = uses.recharge === 'short-rest' || (uses.shortRestFromLevel !== undefined && record.level >= uses.shortRestFromLevel);
    const unit = uses.label ?? 'uses';
    out.push(
      pool(
        {
          key: card.id,
          kind: 'card',
          title: card.name,
          unit,
          unitOne: singular(unit),
          cardId: card.id,
          max,
          shortRest: allBack ? max : Math.min(uses.regainOnShortRest ?? 0, max),
          ...(askMax && { askMax }),
        },
        counters,
      ),
    );
  }

  // #64: free casts of species spells (Githzerai Psionics: Shield, Detect Thoughts, once per Long Rest).
  const species = data.rules.species.find((s) => s.id === record.speciesId);
  const known = new Set(record.spells.extra.flatMap((e) => e.spells));
  for (const sp of species?.spells ?? []) {
    const card = data.cards.get(sp.spell);
    if (!sp.freeCast || !card || sp.level > record.level || !known.has(sp.spell)) continue;
    out.push(
      pool(
        {
          key: freeCastKey(sp.spell),
          kind: 'card',
          title: `${card.name} (free cast)`,
          unit: 'free casts',
          unitOne: 'free cast',
          cardId: card.id,
          max: 1,
          shortRest: sp.freeCast === 'short-rest' ? 1 : 0,
        },
        counters,
      ),
    );
  }
  return out;
}

/** #64: counter key of a spell's free cast from a species trait. */
export const freeCastKey = (spellId: string) => `free-cast:${spellId}`;

export const findPool = (pools: Pool[], key: string) => pools.find((p) => p.key === key);

function withSpent(counters: Counters, key: string, spent: number): Counters {
  const next = { ...counters };
  const keepMax = counters[key]?.max;
  if (spent > 0 || keepMax !== undefined) next[key] = { spent: Math.max(0, spent), ...(keepMax !== undefined && { max: keepMax }) };
  else delete next[key];
  return next;
}

export type SpendResult = { ok: true; counters: Counters; message: string } | { ok: false; hint: string };

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** When a spent pool comes back, in a few words. */
export function rechargeText(p: Pool): string {
  if (p.shortRest >= p.max) return 'They come back on a Short or Long Rest.';
  if (p.shortRest > 0) return `A Short Rest gives back ${p.shortRest}; a Long Rest gives back all.`;
  return 'They come back on a Long Rest.';
}

/** Spend `amount` from a pool; refused (with a hint for the player) when there isn't enough left. */
export function spend(counters: Counters, p: Pool, amount = 1): SpendResult {
  if (p.left <= 0) return { ok: false, hint: `No ${p.unit} left. ${rechargeText(p)}` };
  if (p.left < amount)
    return { ok: false, hint: `Not enough ${p.unit}: this needs ${amount}, you have ${p.left}. ${rechargeText(p)}` };
  return {
    ok: true,
    counters: withSpent(counters, p.key, p.used + amount),
    message: `Used ${count(amount, p.unitOne, p.unit)}${p.kind === 'card' && p.title !== p.unit ? ` (${p.title})` : ''}. ${count(p.left - amount, 'left', 'left')}.`,
  };
}

/** Give back `amount` spent uses (a mistaken tap, Arcane Recovery, a potion…). */
export function restore(counters: Counters, p: Pool, amount = 1): Counters {
  return withSpent(counters, p.key, clamp(p.used - amount, 0, p.max));
}

/** Set the player-chosen maximum of an ability-modifier pool (Bardic Inspiration …). */
export function setMax(counters: Counters, p: Pool, max: number): Counters {
  if (!p.askMax) return counters;
  // #68: with a base (Arcane Ward) the stored number is the modifier, the pool is base + modifier.
  const base = p.askMax.base ?? 0;
  const m = clamp(Math.round(max) - base, p.askMax.min, 30);
  return { ...counters, [p.key]: { spent: clamp(p.used, 0, base + m), max: m } };
}

export interface RestResult {
  counters: Counters;
  /** What came back, e.g. ["3 Focus Points", "1 Wild Shape"]; empty when nothing was spent. */
  regained: string[];
}

function rest(counters: Counters, pools: Pool[], back: (p: Pool) => number): RestResult {
  let next = counters;
  const regained: string[] = [];
  for (const p of pools) {
    const n = Math.min(p.used, back(p));
    if (n <= 0) continue;
    next = withSpent(next, p.key, p.used - n);
    regained.push(count(n, p.unitOne, p.unit));
  }
  // Drop leftovers of pools the character no longer has (e.g. after a rules update), keeping max.
  for (const key of Object.keys(next)) if (!pools.some((p) => p.key === key) && next[key].max === undefined) next = withSpent(next, key, 0);
  return { counters: next, regained };
}

/** Short Rest (2024): short-rest pools back to full, Wild Shape/Rage/Channel Divinity/Second Wind +1, Pact slots full. */
export const shortRest = (counters: Counters, pools: Pool[]) => rest(counters, pools, (p) => p.shortRest);

/** Long Rest: everything back. */
export const longRest = (counters: Counters, pools: Pool[]) => rest(counters, pools, (p) => p.max);

export interface SlotChoice {
  pool: Pool;
  level: number;
}

/** What a card's "Use" button does: spend from its own pool, from another card's pool, or a spell slot. */
export interface CardUse {
  /** Spends from a pool (own uses or `spends`). */
  spends: { pool: Pool; amount: number }[];
  /** Spell slot choices for a level 1+ spell (empty for cantrips). */
  slots: SlotChoice[];
  /** Ritual spells can be cast without a slot. */
  ritual: boolean;
}

export function cardUse(card: Card, pools: Pool[]): CardUse | undefined {
  if (card.category === 'spell') {
    if (card.level < 1) return undefined;
    const slots = pools
      .filter((p) => (p.kind === 'slots' || p.kind === 'pact') && (p.slotLevel ?? 0) >= card.level)
      .map((p) => ({ pool: p, level: p.slotLevel ?? card.level }));
    return { spends: [], slots, ritual: !!card.spell?.ritual };
  }
  const spends: CardUse['spends'] = [];
  for (const s of card.spends ?? []) {
    const p = findPool(pools, s.card);
    if (p) spends.push({ pool: p, amount: s.amount });
  }
  const own = findPool(pools, card.id);
  // A card that both has uses and spends (none in the SRD today) uses its own pool.
  if (own) return { spends: [{ pool: own, amount: 1 }], slots: [], ritual: false };
  return spends.length ? { spends, slots: [], ritual: false } : undefined;
}

/** Screen-reader text for a pool, e.g. "Focus Points: 3 of 5 left". */
export const poolLabel = (p: Pool) => `${p.kind === 'card' && p.title !== p.unit ? `${p.title}, ${p.unit}` : p.kind === 'card' ? p.unit : p.title}: ${p.left} of ${p.max} left`;

/** SlotPips rows (level, count, used) from the slot pools. */
export const slotRows = (pools: Pool[]) =>
  pools.filter((p) => p.kind === 'slots' || p.kind === 'pact').map((p) => ({ level: p.slotLevel ?? 1, count: p.max, used: p.used }));

/** Counter key of a slot level: "pact-slots" for a Warlock, else "slots:<level>". */
export const slotKey = (cast: { kind: string } | undefined, level: number) => (cast?.kind === 'pact' ? 'pact-slots' : `slots:${level}`);

/**
 * #48: what a spell card's buttons do. A cantrip gets "Cast" (nothing counted). A level 1+ spell
 * gets one "Use" that spends `auto`, the lowest free slot at or above the spell's level (a Pact
 * slot for a Warlock), and an upcast list of every free eligible level, shown whenever a free slot
 * above the spell's level exists (also when the spell's own level is used up). Undefined when the card
 * is not a spell, or the character has no slot of the spell's level or higher at all (a spell from
 * a feat on a non-caster): then the card shows no button, as before.
 */
export interface SpellUse {
  cantrip: boolean;
  /** Free slots at or above the spell's level, lowest first. */
  free: SlotChoice[];
  /** What one tap on Use spends: the lowest free slot. Undefined when every eligible slot is spent. */
  auto?: SlotChoice;
  /**
   * Show "Higher ▾": some free slot is above the spell's level (PR 54 review: it stays there when
   * the spell's own level is used up, even with just one higher level left), or more than one
   * level is free. Never for Pact slots alone: they are all one level.
   */
  upcast: boolean;
  /** Spent with Pact Magic slots (Warlock). */
  pact: boolean;
  ritual: boolean;
}

export function spellUse(card: Card, pools: Pool[]): SpellUse | undefined {
  if (card.category !== 'spell') return undefined;
  const ritual = !!card.spell?.ritual;
  if (card.level < 1) return { cantrip: true, free: [], upcast: false, pact: false, ritual };
  const all = cardUse(card, pools)?.slots ?? [];
  if (!all.length) return undefined;
  const free = all.filter((s) => s.pool.left > 0).sort((a, b) => a.level - b.level);
  const upcast = free.length > 1 || free.some((s) => s.pool.kind !== 'pact' && s.level > card.level);
  return { cantrip: false, free, auto: free[0], upcast, pact: all.some((s) => s.pool.kind === 'pact'), ritual };
}

/** A slot in a few words: "level 2 slot" or "Pact slot (level 3)". */
export const slotName = (s: SlotChoice) => (s.pool.kind === 'pact' ? `Pact slot (level ${s.level})` : `level ${s.level} slot`);

/** Toast after a cast: "Cast Entangle · level 1 slot · 2 left" (`s` as it was before the cast). */
export const castMessage = (spell: string, s: SlotChoice) => `Cast ${spell} · ${slotName(s)} · ${s.pool.left - 1} left`;

/** Toast after a cantrip: nothing is counted. */
export const cantripMessage = (spell: string) => `Cast ${spell} · cantrip, no slot used`;

/** Card text when every eligible slot is spent. Pact slots also come back on a Short Rest. */
export const noSlotsText = (pact: boolean) => `No slots left: they come back on a ${pact ? 'Short or Long Rest' : 'Long Rest'}`;
