// #35 Party table: pure helpers for the summary cards and the details sheet (no Firebase, no
// Preact). The card reuses #30's health logic (healthState, isLowHp) on the member's numbers.
import { conditionInfo, healthState, isLowHp, normalizeHealth, type ConditionId, type Health, type HealthState } from '../character/hp.ts';
import { casting, type RulesData } from '../character/rules.ts';
import type { ClassId } from '../data/cardSchema.ts';
import { CLASS_LABELS } from '../components/classLabels.ts';
import { cleanNumbers, currentTurnId, type Fight, type MemberDoc, type MemberNumbers } from './model.ts';

export type Seat = { id: string; member: MemberDoc };

/** The member's numbers as #30's Health, so the table and the character page agree. */
export function memberHealth(numbers: MemberNumbers): Health {
  const m = cleanNumbers(numbers);
  return normalizeHealth({
    maxHp: m.hp.max,
    hp: m.hp.current,
    tempHp: m.hp.temp,
    deathSaves: m.deathSaves,
    conditions: m.conditions,
    exhaustion: m.exhaustion,
  });
}

export interface CardLook {
  health: Health;
  state: HealthState;
  /** At 0 HP (dying, stable or dead): tilted, greyed, death saves shown. */
  down: boolean;
  low: boolean;
  /** 0–100, for the bar. */
  percent: number;
}

export function cardLook(m: MemberNumbers): CardLook {
  const health = memberHealth(m);
  const state = healthState(health);
  const down = state === 'dying' || state === 'stable' || state === 'dead';
  const percent = health.maxHp ? Math.round((Math.max(0, health.hp) / health.maxHp) * 100) : 0;
  return { health, state, down, low: isLowHp(health), percent };
}

export const STATE_WORD: Partial<Record<HealthState, string>> = { dying: 'Dying', stable: 'Stable', dead: 'Dead' };

/** A small fixed tilt per seat (degrees), so the cards look dealt; the same seat always gets the same tilt. */
const TILTS = [-1.5, 1.2, 0.8, -1.8, 1.6, -0.9, -2, 1.4];
export const tiltFor = (seat: number) => TILTS[seat % TILTS.length];

/** At most this many condition icons on a summary card; the rest is "+N". */
export const CARD_ICONS = 4;

export function classLabel(classId: string): string {
  return CLASS_LABELS[classId as ClassId] ?? prettyId(classId);
}

/** "species-hill-dwarf" → "Hill Dwarf"; "feature-druid-wild-shape" → "Wild Shape" (fallbacks while data loads). */
export function prettyId(id: string): string {
  const words = id.replace(/^(species|feature|class|subclass|background|feat)-/, '').split('-');
  return words
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ');
}

/** Screen-reader name of a summary card: starts with the visible name (WCAG 2.5.3). */
export function cardLabel(m: MemberDoc, opts: { mine?: boolean; turn?: TurnInfo | null } = {}): string {
  const { health, state } = cardLook(m);
  const parts = [m.name + (opts.mine ? ' (you)' : '')];
  if (opts.turn?.current) parts.push(turnText(m.name, !!opts.mine));
  parts.push(`${classLabel(m.classId)} level ${m.level}`);
  if (health.maxHp === null) parts.push('HP not set');
  else parts.push(`${health.hp} of ${health.maxHp} HP${health.tempHp ? `, ${health.tempHp} temporary` : ''}`);
  if (STATE_WORD[state]) parts.push(STATE_WORD[state]!);
  if (state === 'dying' || state === 'stable')
    parts.push(`death saves ${health.deathSaves.successes} successes, ${health.deathSaves.failures} failures`);
  for (const c of health.conditions) parts.push(conditionInfo(c).name);
  if (health.exhaustion) parts.push(`Exhaustion ${health.exhaustion}`);
  if (opts.turn) parts.push(`number ${opts.turn.position} in the turn order`);
  return parts.join(', ');
}

/** F9: the current card says whose turn it is in words, not only with its glow. */
export const turnText = (name: string, mine: boolean) => (mine ? 'Your turn' : `${name}’s turn`);

export interface TurnInfo {
  position: number;
  current: boolean;
}

/** Each member's spot in the fight (F9), or an empty map outside a fight. */
export function turnsFor(fight: Fight | null): Map<string, TurnInfo> {
  const out = new Map<string, TurnInfo>();
  if (!fight) return out;
  const now = currentTurnId(fight);
  for (const e of fight.order) out.set(e.id, { position: e.position, current: e.id === now });
  return out;
}

/** Same seats with the same content? (The members listener also fires for metadata-only changes.) */
export function sameSeats(a: Seat[] | null, b: Seat[] | null): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  return a.every((s, i) => s.id === b[i].id && JSON.stringify(s.member) === JSON.stringify(b[i].member));
}

export interface SlotRow {
  key: string;
  label: string;
  used: number;
  /** Slots of that level at the character's class level, when the rules data knows it. */
  total: number | null;
}

/** Spell slots for the details: every level the class has (from the rules data) plus any spent one. */
export function slotRows(m: MemberDoc, data: RulesData | null): SlotRow[] {
  const rows: SlotRow[] = [];
  let cast: ReturnType<typeof casting> | undefined;
  try {
    cast = data && m.classId in CLASS_LABELS ? casting(data.rules, m.classId as ClassId, m.level, undefined, m.subclassId ?? undefined) : undefined;
  } catch {
    cast = undefined;
  }
  const pact = cast?.kind === 'pact';
  for (const s of cast?.slots ?? []) {
    const key = pact ? 'pact' : String(s.level);
    rows.push({ key, label: pact ? `Pact slots (level ${s.level})` : `Level ${s.level}`, used: m.slotsSpent[key as keyof MemberDoc['slotsSpent']] ?? 0, total: s.count });
  }
  for (const [key, used] of Object.entries(m.slotsSpent)) {
    if (!used || rows.some((r) => r.key === key)) continue;
    rows.push({ key, label: key === 'pact' ? 'Pact slots' : `Level ${key}`, used, total: null });
  }
  return rows.sort((a, b) => (a.key === 'pact' ? 10 : Number(a.key)) - (b.key === 'pact' ? 10 : Number(b.key)));
}

export interface UseRow {
  id: string;
  name: string;
  used: number;
}

/** Spent uses (Wild Shape, Focus Points…), named from the card data when it has loaded. */
export function useRows(m: MemberDoc, data: RulesData | null): UseRow[] {
  return Object.entries(m.resourcesSpent)
    .filter(([, used]) => used > 0)
    .map(([id, used]) => ({ id, name: data?.cards.get(id)?.name ?? prettyId(id), used }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function speciesLabel(speciesId: string, data: RulesData | null): string {
  return data?.rules.species.find((s) => s.id === speciesId)?.name ?? prettyId(speciesId);
}

export function subclassLabel(subclassId: string | null, data: RulesData | null): string | null {
  if (!subclassId) return null;
  return data?.rules.subclasses.find((s) => s.id === subclassId)?.name ?? prettyId(subclassId);
}

export const conditionNames = (ids: string[]) => ids.map((c) => conditionInfo(c as ConditionId));
