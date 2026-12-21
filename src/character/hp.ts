// Hit Points, death saves, conditions and Exhaustion (#30). Pure functions, no I/O: the UI is in
// HealthPanel.tsx, state and saving in useHealth.ts, saving in store.ts (updateHealth).
// Later party features (live sync #34, party table #35, DM controls #36) reuse these functions
// and the `Health` shape, so a DM's "7 damage" follows exactly the same rules as the player's.
//
// Stored on the character as the optional `health` field (docs/character-schema.md). Characters
// saved before #30 have no `health`: readHealth() gives the defaults (max HP not set yet).
//
// 2024 rules (SRD 5.2.1, Rules Glossary + "Damage and Healing"):
// - Damage takes Temporary Hit Points first, then Hit Points; HP never go below 0.
// - Damage while at 0 HP: one Death Saving Throw failure (two from a Critical Hit).
// - Massive damage: when damage takes you to 0 HP and the rest equals or exceeds your HP maximum,
//   you die (here: 3 failures, so the page shows "Dead"; the player can Undo).
// - Healing can't go above the HP maximum. Any healing at 0 HP resets the death saves.
// - Temporary HP don't stack: a new amount replaces the old one only if it is higher (the player
//   chooses in the rules; this app keeps the higher, which is what a player almost always picks).
// - Long Rest: HP back to the maximum, Temporary HP and death saves gone, Exhaustion −1.
// - Exhaustion levels 1–6: D20 Tests −2 × level, Speed −5 ft × level, level 6 = death.

export const CONDITION_IDS = [
  'blinded',
  'charmed',
  'deafened',
  'frightened',
  'grappled',
  'incapacitated',
  'invisible',
  'paralyzed',
  'petrified',
  'poisoned',
  'prone',
  'restrained',
  'stunned',
  'unconscious',
] as const;
/** A 2024 condition other than Exhaustion (Exhaustion has levels: `Health.exhaustion`). */
export type ConditionId = (typeof CONDITION_IDS)[number];

export interface DeathSaves {
  /** 0–3. Three successes: Stable. */
  successes: number;
  /** 0–3. Three failures: dead. */
  failures: number;
}

/** The `health` field of a character record. */
export interface Health {
  /** Typed by the player (the record has no Constitution score or Hit Dice rolls). null: not set yet. */
  maxHp: number | null;
  /** Current Hit Points, 0–maxHp. */
  hp: number;
  /** Temporary Hit Points, 0–999. */
  tempHp: number;
  deathSaves: DeathSaves;
  /** Active conditions, in CONDITION_IDS order, no duplicates. */
  conditions: ConditionId[];
  /** Exhaustion level 0–6 (0 = not exhausted). */
  exhaustion: number;
  /**
   * #61: Hit Points from feats (Tough, Boon of Fortitude) already counted in `maxHp`, so a
   * Level Up can add the difference (see withFeatHp). Absent: none counted (records before #61).
   */
  featHp?: number;
}

export const MAX_HP_LIMIT = 999;
export const MAX_EXHAUSTION = 6;

export interface ConditionInfo {
  id: ConditionId | 'exhaustion';
  name: string;
  /** Emoji shown next to the name (decorative: the name is always written too). */
  icon: string;
  /** Short reminder of the 2024 effect. */
  summary: string;
}

/** The 2024 conditions, alphabetical as in the Rules Glossary. Exhaustion is listed separately. */
export const CONDITIONS: readonly (ConditionInfo & { id: ConditionId })[] = [
  { id: 'blinded', name: 'Blinded', icon: '🙈', summary: 'Can’t see. Your attacks have Disadvantage; attacks against you have Advantage.' },
  { id: 'charmed', name: 'Charmed', icon: '💞', summary: 'Can’t attack the charmer. The charmer has Advantage on social checks with you.' },
  { id: 'deafened', name: 'Deafened', icon: '🔇', summary: 'Can’t hear; you fail checks that need hearing.' },
  { id: 'frightened', name: 'Frightened', icon: '😱', summary: 'Disadvantage on checks and attacks while you can see the source; can’t move closer to it.' },
  { id: 'grappled', name: 'Grappled', icon: '🤼', summary: 'Speed 0. Disadvantage on attacks against anyone but the grappler.' },
  { id: 'incapacitated', name: 'Incapacitated', icon: '💫', summary: 'No actions, Bonus Actions or Reactions; Concentration breaks; can’t speak.' },
  { id: 'invisible', name: 'Invisible', icon: '👻', summary: 'Can’t be seen. Your attacks have Advantage; attacks against you have Disadvantage.' },
  { id: 'paralyzed', name: 'Paralyzed', icon: '🧊', summary: 'Incapacitated, Speed 0. Fail Str/Dex saves; hits from within 5 ft are Critical Hits.' },
  { id: 'petrified', name: 'Petrified', icon: '🗿', summary: 'Turned to stone: Incapacitated, Speed 0, Resistance to all damage, immune to poison.' },
  { id: 'poisoned', name: 'Poisoned', icon: '🤢', summary: 'Disadvantage on attack rolls and ability checks.' },
  { id: 'prone', name: 'Prone', icon: '🛌', summary: 'Crawl or spend half your Speed to stand. Your attacks have Disadvantage.' },
  { id: 'restrained', name: 'Restrained', icon: '⛓️', summary: 'Speed 0. Your attacks and Dex saves have Disadvantage; attacks against you have Advantage.' },
  { id: 'stunned', name: 'Stunned', icon: '😵', summary: 'Incapacitated. Fail Str/Dex saves; attacks against you have Advantage.' },
  { id: 'unconscious', name: 'Unconscious', icon: '💤', summary: 'Incapacitated and Prone, drop what you hold. Hits from within 5 ft are Critical Hits.' },
];

export const EXHAUSTION_INFO: ConditionInfo = {
  id: 'exhaustion',
  name: 'Exhaustion',
  icon: '🥱',
  summary: 'Each level: −2 to D20 Tests and −5 ft Speed. Level 6: you die. A Long Rest removes 1 level.',
};

export const conditionInfo = (id: ConditionId | 'exhaustion'): ConditionInfo =>
  id === 'exhaustion' ? EXHAUSTION_INFO : (CONDITIONS.find((c) => c.id === id) as ConditionInfo);

export const EMPTY_HEALTH: Readonly<Health> = Object.freeze({
  maxHp: null,
  hp: 0,
  tempHp: 0,
  deathSaves: Object.freeze({ successes: 0, failures: 0 }),
  conditions: Object.freeze([]) as unknown as ConditionId[],
  exhaustion: 0,
});

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const int = (v: unknown, lo: number, hi: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? clamp(Math.trunc(v), lo, hi) : fallback;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isConditionId = (v: unknown): v is ConditionId => (CONDITION_IDS as readonly unknown[]).includes(v);
const NO_SAVES: DeathSaves = { successes: 0, failures: 0 };

/**
 * Any stored or received value → a valid Health (defaults for what is missing, numbers clamped,
 * unknown conditions dropped). Used on read, so a damaged or older record never breaks the page.
 */
export function normalizeHealth(v: unknown): Health {
  if (!isObj(v)) return { ...EMPTY_HEALTH, deathSaves: { ...NO_SAVES }, conditions: [] };
  const maxHp = v.maxHp === null || v.maxHp === undefined ? null : int(v.maxHp, 1, MAX_HP_LIMIT, 1);
  const ds = isObj(v.deathSaves) ? v.deathSaves : {};
  const list = Array.isArray(v.conditions) ? v.conditions : [];
  return {
    maxHp,
    hp: maxHp === null ? 0 : int(v.hp, 0, maxHp, maxHp),
    tempHp: int(v.tempHp, 0, MAX_HP_LIMIT, 0),
    deathSaves: { successes: int(ds.successes, 0, 3, 0), failures: int(ds.failures, 0, 3, 0) },
    conditions: CONDITION_IDS.filter((id) => list.includes(id)),
    exhaustion: int(v.exhaustion, 0, MAX_EXHAUSTION, 0),
    ...(maxHp !== null && typeof v.featHp === 'number' && v.featHp > 0 && { featHp: int(v.featHp, 0, maxHp, 0) }),
  };
}

/** The character's health; defaults for a character saved before #30. */
export const readHealth = (record: { health?: unknown }): Health => normalizeHealth(record.health);

/** Overall state, e.g. for the party table: not set, fine, Bloodied (half or less), dying, Stable, dead. */
export type HealthState = 'unset' | 'healthy' | 'bloodied' | 'dying' | 'stable' | 'dead';

export function healthState(h: Health): HealthState {
  if (h.deathSaves.failures >= 3 || h.exhaustion >= MAX_EXHAUSTION) return 'dead';
  if (h.maxHp === null) return 'unset';
  if (h.hp <= 0) return h.deathSaves.successes >= 3 ? 'stable' : 'dying';
  return h.hp <= h.maxHp / 2 ? 'bloodied' : 'healthy';
}

/** Death saves only matter at 0 HP (or once dead). */
export const showsDeathSaves = (h: Health) => h.maxHp !== null && (h.hp <= 0 || h.deathSaves.failures >= 3);

/**
 * Set the HP maximum (1–999). The first time, HP start full. Later: at full HP you stay full
 * (e.g. after a Level Up); otherwise current HP only drop if they are above the new maximum.
 */
export function setMaxHp(h: Health, max: number): Health {
  const m = int(max, 1, MAX_HP_LIMIT, 1);
  if (h.maxHp === null) return { ...h, maxHp: m, hp: m };
  const hp = h.hp >= h.maxHp ? m : Math.min(h.hp, m);
  return { ...h, maxHp: m, hp };
}

// ---------- Hit Points from feats (#61) ----------

/** Feats that raise the Hit Point maximum: Tough (+2 per character level), Boon of Fortitude (+40). */
export const FEAT_HP: Readonly<Record<string, (level: number) => number>> = {
  'feat-tough': (level) => 2 * level,
  'feat-boon-of-fortitude': () => 40,
};

/** HP maximum bonus from the character's feats at its level. */
export function featHpBonus(r: { features: readonly string[]; level: number }): number {
  return r.features.reduce((n, id) => n + (FEAT_HP[id]?.(r.level) ?? 0), 0);
}

const FEAT_HP_NAMES: Readonly<Record<string, string>> = { 'feat-tough': 'Tough', 'feat-boon-of-fortitude': 'Boon of Fortitude' };

/** Feat names and bonuses, for the max HP form: [{ name: "Tough", hp: 10 }]. */
export function featHpParts(r: { features: readonly string[]; level: number }): { name: string; hp: number }[] {
  return r.features.filter((id) => FEAT_HP[id]).map((id) => ({ name: FEAT_HP_NAMES[id] ?? id, hp: FEAT_HP[id](r.level) }));
}

/**
 * Bring the feat bonus counted in `maxHp` up to date (after a Level Up, its undo, or a feat
 * change): the maximum moves by the difference, and HP the same way as setMaxHp. Nothing to
 * do while max HP isn't set: the bonus is added when the player types it (setBaseMaxHp).
 */
export function withFeatHp(h: Health, bonus: number): Health {
  const had = h.featHp ?? 0;
  if (h.maxHp === null || bonus === had) return h;
  return countFeatHp(setMaxHp(h, h.maxHp + bonus - had), bonus);
}

/** `h` with featHp set to `bonus` (left out when 0). */
function countFeatHp(h: Health, bonus: number): Health {
  const out = { ...h };
  delete out.featHp;
  if (bonus > 0 && out.maxHp !== null) out.featHp = Math.min(bonus, out.maxHp);
  return out;
}

/** Max HP as the player typed it, without the feat bonus. */
export const baseMaxHp = (h: Health): number | null => (h.maxHp === null ? null : h.maxHp - (h.featHp ?? 0));

/** The player types max HP without feats; the feat bonus is added on top. */
export function setBaseMaxHp(h: Health, base: number, bonus: number): Health {
  return countFeatHp(setMaxHp(h, base + bonus), bonus);
}

export interface DamageResult {
  health: Health;
  /** Taken from Temporary HP. */
  fromTemp: number;
  /** Taken from HP. */
  fromHp: number;
  /** Death save failures added (damage while already at 0 HP). */
  failuresAdded: number;
  /** Massive damage: the damage left after 0 HP was at least the HP maximum. */
  instantDeath: boolean;
}

/** Take `amount` damage (2024): Temporary HP first, then HP, never below 0. */
export function damage(h: Health, amount: number, opts: { critical?: boolean } = {}): DamageResult {
  const n = int(amount, 0, 9999, 0);
  if (n === 0 || h.maxHp === null) return { health: h, fromTemp: 0, fromHp: 0, failuresAdded: 0, instantDeath: false };
  const fromTemp = Math.min(h.tempHp, n);
  const rest = n - fromTemp;
  const fromHp = Math.min(h.hp, rest);
  const overflow = rest - fromHp;
  let failures = h.deathSaves.failures;
  let failuresAdded = 0;
  let instantDeath = false;
  if (rest > 0 && h.hp - fromHp <= 0) {
    if (overflow >= h.maxHp) {
      instantDeath = true;
      failuresAdded = 3 - failures;
      failures = 3;
    } else if (h.hp === 0) {
      failuresAdded = Math.min(3 - failures, opts.critical ? 2 : 1);
      failures += failuresAdded;
    }
  }
  const deathSaves = h.hp > 0 && h.hp - fromHp === 0 ? { ...NO_SAVES, failures } : { ...h.deathSaves, failures };
  return {
    health: { ...h, tempHp: h.tempHp - fromTemp, hp: h.hp - fromHp, deathSaves },
    fromTemp,
    fromHp,
    failuresAdded,
    instantDeath,
  };
}

export interface HealResult {
  health: Health;
  /** HP actually regained (0 at full HP). */
  healed: number;
}

/** Regain `amount` HP, up to the maximum. Any healing at 0 HP clears the death saves. */
export function heal(h: Health, amount: number): HealResult {
  const n = int(amount, 0, 9999, 0);
  if (n === 0 || h.maxHp === null) return { health: h, healed: 0 };
  const hp = Math.min(h.maxHp, h.hp + n);
  const healed = hp - h.hp;
  const deathSaves = h.hp === 0 && healed > 0 ? { ...NO_SAVES } : h.deathSaves;
  return { health: { ...h, hp, deathSaves }, healed };
}

export interface TempResult {
  health: Health;
  /** false: the character already had as many or more Temporary HP, so nothing changed. */
  changed: boolean;
}

/** Gain Temporary HP. They don't stack: the higher of the old and new amount is kept. */
export function addTempHp(h: Health, amount: number): TempResult {
  const n = int(amount, 0, MAX_HP_LIMIT, 0);
  if (n <= h.tempHp) return { health: h, changed: false };
  return { health: { ...h, tempHp: n }, changed: true };
}

/** Set Temporary HP to an exact amount (e.g. 0 when they run out at the end of a spell). */
export const setTempHp = (h: Health, amount: number): Health => ({ ...h, tempHp: int(amount, 0, MAX_HP_LIMIT, 0) });

/** Set the number of death save successes or failures (0–3). */
export function setDeathSaves(h: Health, kind: keyof DeathSaves, count: number): Health {
  return { ...h, deathSaves: { ...h.deathSaves, [kind]: int(count, 0, 3, 0) } };
}

/** Add or remove a condition (kept in CONDITION_IDS order). */
export function setCondition(h: Health, id: ConditionId, on: boolean): Health {
  if (!isConditionId(id)) return h;
  const set = new Set(h.conditions);
  if (on) set.add(id);
  else set.delete(id);
  return { ...h, conditions: CONDITION_IDS.filter((c) => set.has(c)) };
}

export const toggleCondition = (h: Health, id: ConditionId): Health => setCondition(h, id, !h.conditions.includes(id));

/** Set the Exhaustion level (0–6). */
export const setExhaustion = (h: Health, level: number): Health => ({ ...h, exhaustion: int(level, 0, MAX_EXHAUSTION, 0) });

/** What the Exhaustion level does now: −2 × level to D20 Tests, −5 ft × level Speed, death at 6. */
export function exhaustionEffects(level: number): { d20: number; speedFt: number; dead: boolean } {
  const l = int(level, 0, MAX_EXHAUSTION, 0);
  return { d20: -2 * l, speedFt: -5 * l, dead: l >= MAX_EXHAUSTION };
}

/** Long Rest (2024): HP to the maximum, Temporary HP and death saves cleared, Exhaustion −1. */
export function longRestHealth(h: Health): Health {
  return {
    ...h,
    hp: h.maxHp ?? 0,
    tempHp: 0,
    deathSaves: { ...NO_SAVES },
    exhaustion: Math.max(0, h.exhaustion - 1),
  };
}

/** Same health? (to tell whether a Long Rest changed anything). */
export function sameHealth(a: Health, b: Health): boolean {
  return (
    a.maxHp === b.maxHp &&
    a.hp === b.hp &&
    a.tempHp === b.tempHp &&
    a.deathSaves.successes === b.deathSaves.successes &&
    a.deathSaves.failures === b.deathSaves.failures &&
    a.exhaustion === b.exhaustion &&
    a.conditions.join() === b.conditions.join()
  );
}

/** Screen-reader / summary text, e.g. "24 of 31 HP, 5 temporary". */
export function hpLabel(h: Health): string {
  if (h.maxHp === null) return 'Max HP not set';
  return `${h.hp} of ${h.maxHp} HP${h.tempHp ? `, ${h.tempHp} temporary` : ''}`;
}

/** At this many HP or fewer the HP ring flickers red (user request on PR 39). */
export const LOW_HP = 8;

/** True when max HP is set and current HP is LOW_HP or less (0 included). */
export function isLowHp(h: Health): boolean {
  return h.maxHp !== null && h.hp <= LOW_HP;
}
