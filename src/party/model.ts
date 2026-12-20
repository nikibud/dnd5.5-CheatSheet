// The party's Firestore documents as TypeScript, plus the pure helpers around them (no
// Firebase import here, so this file is cheap to import anywhere). The limits below mirror
// firestore.rules: a write outside them is refused by the server — and a refused offline write
// is silently dropped — so always pass numbers through cleanNumbers()/cleanSummary() first.

import type { CharacterRecord } from '../character/schema.ts';

export const MAX_MEMBER_DEVICES = 8;
/** Characters per party (spec default, fits the table layout). Joining (#33) checks it. */
export const MAX_PARTY_CHARACTERS = 8;
export const MAX_DM_DEVICES = 10;
export const MAX_ORDER = 20;
export const MAX_PARTY_NAME = 40;
export const MAX_HP = 999;
export const MAX_EXHAUSTION = 6;
export const MAX_SLOTS_SPENT = 20;
export const MAX_RESOURCES = 40;
export const MAX_RESOURCE_SPENT = 999;
/** Spot in the turn order for the DM's monsters and NPCs (F9). */
export const DM_SPOT = 'dm';

/** 2024 conditions (Exhaustion is a level, kept apart). Same ids as #30's CONDITION_IDS and firestore.rules. */
export const PARTY_CONDITION_IDS = [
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

/** Keys of slotsSpent: spell levels "1".."9" and "pact" (Warlock Pact Magic). */
export const SLOT_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'pact'] as const;

export interface OrderEntry {
  /** A member's characterId, or DM_SPOT. */
  id: string;
  /** 1 goes first. */
  position: number;
}

export interface Fight {
  round: number;
  /** Sorted by position. */
  order: OrderEntry[];
  currentIndex: number;
  /** Goes up by one on every change; the rules refuse a stale "next turn". */
  turn: number;
}

/** parties/{partyId} */
export interface PartyDoc {
  name: string;
  joinCode: string;
  dmUids: string[];
  memberUids: string[];
  fight: Fight | null;
  createdAt: Date | null;
}

/** The character's public summary: changes only by its owner. */
export interface MemberSummary {
  name: string;
  speciesId: string;
  classId: string;
  subclassId: string | null;
  level: number;
}

/** The live numbers: the owner and every DM can change them. */
export interface MemberNumbers {
  hp: { current: number; max: number | null; temp: number };
  deathSaves: { successes: number; failures: number };
  conditions: string[];
  exhaustion: number;
  slotsSpent: Partial<Record<(typeof SLOT_KEYS)[number], number>>;
  /** Spent uses by resource card id (Wild Shape, Focus Points…). */
  resourcesSpent: Record<string, number>;
}

/** parties/{partyId}/members/{characterId} */
export interface MemberDoc extends MemberSummary, MemberNumbers {
  ownerUid: string;
  /** Server time of the last change (null until the server has it). */
  updatedAt: Date | null;
  updatedBy: string;
}

export const EMPTY_NUMBERS: Readonly<MemberNumbers> = Object.freeze({
  hp: { current: 0, max: null, temp: 0 },
  deathSaves: { successes: 0, failures: 0 },
  conditions: [],
  exhaustion: 0,
  slotsSpent: {},
  resourcesSpent: {},
});

const int = (v: unknown, min: number, max: number, fallback = min): number => {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : fallback;
  return Math.min(max, Math.max(min, n));
};
const text = (v: unknown, max: number, fallback: string): string => {
  const s = typeof v === 'string' ? v.trim().slice(0, max) : '';
  return s || fallback;
};
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function cleanPartyName(name: string): string {
  return name.normalize('NFKC').trim().replace(/\s+/g, ' ').slice(0, MAX_PARTY_NAME);
}

/** Numbers clamped to what firestore.rules accepts (also used to read untrusted documents). */
export function cleanNumbers(v: unknown): MemberNumbers {
  const n = isObject(v) ? v : {};
  const hp = isObject(n.hp) ? n.hp : {};
  const ds = isObject(n.deathSaves) ? n.deathSaves : {};
  const max = hp.max === null || hp.max === undefined ? null : int(hp.max, 1, MAX_HP);
  const conditions = Array.isArray(n.conditions)
    ? PARTY_CONDITION_IDS.filter((id) => (n.conditions as unknown[]).includes(id))
    : [];
  const slotsIn = isObject(n.slotsSpent) ? n.slotsSpent : {};
  const slotsSpent: MemberNumbers['slotsSpent'] = {};
  for (const k of SLOT_KEYS) {
    const spent = int(slotsIn[k], 0, MAX_SLOTS_SPENT, 0);
    if (spent > 0) slotsSpent[k] = spent;
  }
  const resIn = isObject(n.resourcesSpent) ? n.resourcesSpent : {};
  const resourcesSpent: Record<string, number> = {};
  for (const [k, value] of Object.entries(resIn)) {
    if (Object.keys(resourcesSpent).length >= MAX_RESOURCES) break;
    if (typeof value !== 'number' || k.length > 100) continue;
    resourcesSpent[k] = int(value, 0, MAX_RESOURCE_SPENT, 0);
  }
  return {
    hp: { current: int(hp.current, 0, MAX_HP, 0), max, temp: int(hp.temp, 0, MAX_HP, 0) },
    deathSaves: { successes: int(ds.successes, 0, 3, 0), failures: int(ds.failures, 0, 3, 0) },
    conditions,
    exhaustion: int(n.exhaustion, 0, MAX_EXHAUSTION, 0),
    slotsSpent,
    resourcesSpent,
  };
}

export function cleanSummary(v: unknown): MemberSummary {
  const s = isObject(v) ? v : {};
  const sub = typeof s.subclassId === 'string' && s.subclassId.trim() ? s.subclassId.trim().slice(0, 64) : null;
  return {
    name: text(s.name, 40, '?'),
    speciesId: text(s.speciesId, 64, '?'),
    classId: text(s.classId, 32, '?'),
    subclassId: sub,
    level: int(s.level, 1, 20, 1),
  };
}

/** The public summary of a saved character (nothing else from the record goes online). */
export function summaryFromRecord(r: Pick<CharacterRecord, 'name' | 'speciesId' | 'classId' | 'subclassId' | 'level'>): MemberSummary {
  return cleanSummary({ name: r.name, speciesId: r.speciesId, classId: r.classId, subclassId: r.subclassId, level: r.level });
}

/**
 * Spent slots and uses from the record's `resources` (#9): "slots:<level>" → slotsSpent[level],
 * "pact-slots" → slotsSpent.pact, every other key → resourcesSpent. Only spent counts go online.
 */
export function spentFromResources(resources: CharacterRecord['resources']): Pick<MemberNumbers, 'slotsSpent' | 'resourcesSpent'> {
  const slotsSpent: Record<string, number> = {};
  const resourcesSpent: Record<string, number> = {};
  for (const [key, { spent }] of Object.entries(resources ?? {})) {
    const slot = /^slots:([1-9])$/.exec(key);
    if (slot) slotsSpent[slot[1]] = spent;
    else if (key === 'pact-slots') slotsSpent.pact = spent;
    else resourcesSpent[key] = spent;
  }
  const clean = cleanNumbers({ slotsSpent, resourcesSpent });
  return { slotsSpent: clean.slotsSpent, resourcesSpent: clean.resourcesSpent };
}

/** A member document read from Firestore, made safe to show (null if it isn't one). */
export function readMember(data: unknown): MemberDoc | null {
  if (!isObject(data) || typeof data.ownerUid !== 'string') return null;
  return {
    ...cleanSummary(data),
    ...cleanNumbers(data),
    ownerUid: data.ownerUid,
    updatedAt: toDate(data.updatedAt),
    updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : '',
  };
}

function toDate(v: unknown): Date | null {
  if (v instanceof Date) return v;
  if (isObject(v) && typeof v.toDate === 'function') return (v.toDate as () => Date)();
  return null;
}

export function readParty(data: unknown): PartyDoc | null {
  if (!isObject(data) || typeof data.name !== 'string') return null;
  const strings = (l: unknown) => (Array.isArray(l) ? l.filter((x): x is string => typeof x === 'string') : []);
  return {
    name: data.name,
    joinCode: typeof data.joinCode === 'string' ? data.joinCode : '',
    dmUids: strings(data.dmUids),
    memberUids: strings(data.memberUids),
    fight: readFight(data.fight),
    createdAt: toDate(data.createdAt),
  };
}

// ---- fight and turn order (F9) -------------------------------------------------------------

export function readFight(v: unknown): Fight | null {
  if (!isObject(v) || !Array.isArray(v.order)) return null;
  const order = v.order
    .filter((e): e is OrderEntry => isObject(e) && typeof e.id === 'string' && typeof e.position === 'number')
    .map((e) => ({ id: e.id, position: e.position }));
  if (!order.length) return null;
  return {
    round: int(v.round, 1, 100000, 1),
    order,
    currentIndex: int(v.currentIndex, 0, order.length - 1, 0),
    turn: int(v.turn, 0, 100000000, 0),
  };
}

/** Why the DM can't start the fight yet, or null. Every spot needs a whole number ≥ 1, all different. */
export function orderProblem(entries: { id: string; position: number | null }[]): string | null {
  if (entries.length === 0) return 'Nobody is at the table yet.';
  if (entries.length > MAX_ORDER) return `At most ${MAX_ORDER} in a fight.`;
  if (entries.some((e) => e.position === null || !Number.isInteger(e.position) || e.position < 1))
    return 'Give everyone a number (1 goes first).';
  const seen = new Set<number>();
  for (const e of entries) {
    if (seen.has(e.position!)) return `Two have number ${e.position}. Give each a different number.`;
    seen.add(e.position!);
  }
  return null;
}

/** The fight as it starts: sorted by number, round 1, first in order. Throws if orderProblem(). */
export function newFight(entries: { id: string; position: number | null }[]): Fight {
  const problem = orderProblem(entries);
  if (problem) throw new Error(problem);
  // Stored as places 1..n, so every phone shows 1, 2, 3… even if the DM typed 1, 5, 10.
  const order = entries
    .map((e) => ({ id: e.id, position: e.position! }))
    .sort((a, b) => a.position - b.position)
    .map((e, i) => ({ id: e.id, position: i + 1 }));
  return { round: 1, order, currentIndex: 0, turn: 0 };
}

/** Next turn (DM's "Next turn" and the player's "End my turn"): after the last, back to 1 and round +1. */
export function advanceFight(f: Fight): Fight {
  const next = (f.currentIndex + 1) % f.order.length;
  return { ...f, currentIndex: next, round: f.round + (next === 0 ? 1 : 0), turn: f.turn + 1 };
}

/**
 * The DM changes the order mid-fight (new or removed players). The current spot keeps its
 * turn if it is still there; otherwise the turn passes to whoever now sits at its index.
 */
export function reorderFight(f: Fight, entries: { id: string; position: number | null }[]): Fight {
  const fresh = newFight(entries);
  const currentId = f.order[f.currentIndex]?.id;
  const kept = fresh.order.findIndex((e) => e.id === currentId);
  const currentIndex = kept >= 0 ? kept : Math.min(f.currentIndex, fresh.order.length - 1);
  return { ...fresh, round: f.round, currentIndex, turn: f.turn + 1 };
}

/** The id (characterId or DM_SPOT) whose turn it is. */
export const currentTurnId = (f: Fight | null): string | null => (f ? (f.order[f.currentIndex]?.id ?? null) : null);

/** Characters not yet in the order are listed after it, in the order given (F9: joined mid-fight). */
export function withLateJoiners(f: Fight, memberIds: string[]): OrderEntry[] {
  const inOrder = new Set(f.order.map((e) => e.id));
  const last = f.order.reduce((m, e) => Math.max(m, e.position), 0);
  const kept = f.order.filter((e) => e.id === DM_SPOT || memberIds.includes(e.id));
  return [...kept, ...memberIds.filter((id) => !inOrder.has(id)).map((id, i) => ({ id, position: last + i + 1 }))];
}

/**
 * The fight with the table's characters (#38): characters no longer at the table (removed by
 * the DM, left, deleted) drop out of the order, and characters who joined mid-fight are added
 * at the end (withLateJoiners). If the one whose turn it is left, the turn passes to the next
 * one still there (after the last: back to 1 and a new round). Returns null when nothing
 * changes. The DM's phone writes the result; turn goes up by one like every fight change.
 */
export function rosterFight(f: Fight, memberIds: string[]): Fight | null {
  const order = withLateJoiners(f, memberIds).map((e, i) => ({ id: e.id, position: i + 1 }));
  if (order.length === f.order.length && order.every((e, i) => e.id === f.order[i].id && e.position === f.order[i].position)) return null;
  const here = new Set(order.map((e) => e.id));
  let round = f.round;
  let currentId: string | undefined;
  // Walk forward from the current spot to the first one still at the table.
  for (let step = 0; step < f.order.length; step++) {
    const i = (f.currentIndex + step) % f.order.length;
    if (step > 0 && i === 0) round += 1;
    if (here.has(f.order[i].id)) {
      currentId = f.order[i].id;
      break;
    }
  }
  if (!order.length) return null; // nobody left at all (the DM spot always stays, so not in practice)
  const currentIndex = Math.max(0, order.findIndex((e) => e.id === currentId));
  return { round: currentId ? round : f.round, order, currentIndex, turn: f.turn + 1 };
}

/** The numbers the order dialog starts with: the current order (with late joiners), or blanks before a fight. */
export function orderDraft(f: Fight | null, ids: string[]): Record<string, number | null> {
  const out: Record<string, number | null> = {};
  const known = new Map((f ? withLateJoiners(f, ids.filter((id) => id !== DM_SPOT)) : []).map((e) => [e.id, e.position]));
  for (const id of ids) out[id] = known.get(id) ?? null;
  return out;
}
