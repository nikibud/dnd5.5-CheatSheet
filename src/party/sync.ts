// Live sync of a character's numbers (F5, #34): the two-way merge between the player's local
// record and its card at the party table. Pure: no Firebase, no IndexedDB, no Preact. The
// Firestore write is in api.patchNumbers(), the wiring in useNumbersSync.ts.
//
// How it avoids echo loops and clobbering (design note on issue #34):
// - The numbers are split into small *units*: hp, deathSaves, exhaustion, one per condition,
//   one per spell-slot level, one per resource. Only changed units are written (field paths),
//   so a player spending a slot and a DM adding Poisoned at the same time both stick.
// - `base` is what both sides last agreed on. A local change writes the units where
//   local ≠ base, then base takes those values. A server snapshot applies the units where
//   server ≠ base (someone else changed them), then base becomes the server's values. Our own
//   writes come back equal to base, so they are never applied again (no echo).
// - Snapshots with pending writes (our own, not yet on the server) or from the cache are
//   ignored: Firestore sends one per quick tap (25, then 20…), and applying those would jump
//   the page back to an older tap. The server's word follows once all our writes are in.
// - Last write wins per unit, in the order the server receives them (a queued offline write
//   arrives late and wins; the spec accepts a rare lost update).
// - The last numbers confirmed by the server are kept on the phone (record.party.synced). When
//   the page opens, units where local ≠ that are written again (same value, harmless if
//   Firestore's own offline queue already sent them), so a change made with no signal syncs
//   even if the app was closed in between.
import { cleanNumbers, SLOT_KEYS, type MemberNumbers } from './model.ts';

/** A unit's value: a number, a boolean (condition on/off) or a small object (hp, deathSaves). */
export type UnitValue = number | boolean | { [k: string]: number | null };
/** The numbers as units. Missing condition/slot/resource units mean off / 0. */
export type Units = Record<string, UnitValue>;

const COND = 'condition:';
const SLOT = 'slot:';
const RES = 'res:';

/** Splits numbers into units (only "on" conditions and non-zero slots/uses are listed). */
export function toUnits(n: MemberNumbers): Units {
  const c = cleanNumbers(n);
  const u: Units = {
    hp: { current: c.hp.current, max: c.hp.max, temp: c.hp.temp },
    deathSaves: { successes: c.deathSaves.successes, failures: c.deathSaves.failures },
    exhaustion: c.exhaustion,
  };
  for (const id of c.conditions) u[COND + id] = true;
  for (const [k, v] of Object.entries(c.slotsSpent)) if (v) u[SLOT + k] = v;
  for (const [k, v] of Object.entries(c.resourcesSpent)) if (v) u[RES + k] = v;
  return u;
}

/** Joins units back into numbers. */
export function fromUnits(u: Units): MemberNumbers {
  const n: { [k: string]: unknown } = { hp: u.hp, deathSaves: u.deathSaves, exhaustion: u.exhaustion };
  const conditions: string[] = [];
  const slotsSpent: Record<string, number> = {};
  const resourcesSpent: Record<string, number> = {};
  for (const [k, v] of Object.entries(u)) {
    if (k.startsWith(COND) && v === true) conditions.push(k.slice(COND.length));
    else if (k.startsWith(SLOT) && typeof v === 'number') slotsSpent[k.slice(SLOT.length)] = v;
    else if (k.startsWith(RES) && typeof v === 'number') resourcesSpent[k.slice(RES.length)] = v;
  }
  return cleanNumbers({ ...n, conditions, slotsSpent, resourcesSpent });
}

const fallback = (key: string): UnitValue | undefined => (key.startsWith(COND) ? false : key.startsWith(SLOT) || key.startsWith(RES) ? 0 : undefined);
/** A unit's value, with the default (off / 0) for a missing condition, slot or resource. */
export const unitValue = (u: Units, key: string): UnitValue | undefined => (key in u ? u[key] : fallback(key));
const same = (a: UnitValue | undefined, b: UnitValue | undefined) => JSON.stringify(a) === JSON.stringify(b);

/** Keys of the units that differ between a and b. */
export function changedUnits(a: Units, b: Units): string[] {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].filter((k) => !same(unitValue(a, k), unitValue(b, k))).sort();
}

/** `into` with the given units taken from `from` (missing ones removed, i.e. back to off / 0). */
export function withUnits(into: Units, from: Units, keys: string[]): Units {
  const out = { ...into };
  for (const k of keys) {
    const v = unitValue(from, k);
    if (v === undefined || v === false || v === 0) {
      if (fallback(k) !== undefined) delete out[k];
      else if (v !== undefined) out[k] = v;
    } else out[k] = v;
  }
  return out;
}

// ---- the write: a Firestore-free description of an updateDoc ------------------------------

/** One field change of a member document. `delete`: remove the map key (0 spent). */
export type PatchOp =
  | { path: ['hp' | 'deathSaves' | 'exhaustion'] | ['conditions']; set: unknown }
  | { path: ['slotsSpent' | 'resourcesSpent', string]; set: number }
  | { path: ['slotsSpent' | 'resourcesSpent', string]; delete: true }
  | { path: ['conditions']; add: string[] }
  | { path: ['conditions']; remove: string[] };

/**
 * The field changes that turn `before` into `after` for the given unit keys. Conditions use
 * arrayUnion/arrayRemove so two people toggling different conditions don't undo each other;
 * when one write both adds and removes, the whole list is written instead.
 */
export function patchFor(keys: string[], after: Units): PatchOp[] {
  const ops: PatchOp[] = [];
  const add: string[] = [];
  const remove: string[] = [];
  for (const k of keys) {
    const v = unitValue(after, k);
    if (k === 'hp' || k === 'deathSaves' || k === 'exhaustion') ops.push({ path: [k], set: v });
    else if (k.startsWith(COND)) (v === true ? add : remove).push(k.slice(COND.length));
    else if (k.startsWith(SLOT) || k.startsWith(RES)) {
      const field = k.startsWith(SLOT) ? 'slotsSpent' : 'resourcesSpent';
      const id = k.slice((k.startsWith(SLOT) ? SLOT : RES).length);
      if (field === 'slotsSpent' && !(SLOT_KEYS as readonly string[]).includes(id)) continue;
      ops.push(typeof v === 'number' && v > 0 ? { path: [field, id], set: v } : { path: [field, id], delete: true });
    }
  }
  if (add.length && remove.length) ops.push({ path: ['conditions'], set: fromUnits(after).conditions });
  else if (add.length) ops.push({ path: ['conditions'], add });
  else if (remove.length) ops.push({ path: ['conditions'], remove });
  return ops;
}

/** The patch from one set of numbers to another (also for the DM's controls, #36). */
export const numbersPatch = (before: MemberNumbers, after: MemberNumbers): PatchOp[] => {
  const a = toUnits(after);
  return patchFor(changedUnits(toUnits(before), a), a);
};

// ---- the engine ---------------------------------------------------------------------------

export interface SnapshotIn {
  /** The card's numbers, or null when it is gone (PartyJoinPanel handles that). */
  value: MemberNumbers | null;
  pending: boolean;
  fromCache: boolean;
}

export interface RemoteResult {
  /** Units someone else changed: put them in the local record (and IndexedDB). */
  apply: Units | null;
  /** Keys of `apply`. */
  applyKeys: string[];
  /** Write these (only when the base was unknown: a link saved before #34). */
  write: PatchOp[] | null;
  /** The numbers the server confirmed: save as record.party.synced (null: unchanged). */
  confirmed: MemberNumbers | null;
}

export class NumbersSync {
  /** What both sides last agreed on, including our own writes not yet confirmed. null: unknown. */
  private base: Units | null;
  /** Last numbers confirmed by the server (what is saved on the phone). */
  private confirmed: Units | null;

  /** `saved`: record.party.synced, the last numbers the server confirmed (none for links saved before #34). */
  constructor(saved: MemberNumbers | null | undefined) {
    this.base = saved ? toUnits(saved) : null;
    this.confirmed = this.base;
  }

  /** Whether the engine knows the base yet (false until the first server snapshot, for old links). */
  get ready(): boolean {
    return this.base !== null;
  }

  /**
   * The local record changed (or the page just opened): the patch to write, or null when
   * nothing differs from what the server has (or will have once our pending writes land).
   */
  local(numbers: MemberNumbers): PatchOp[] | null {
    if (!this.base) return null;
    const now = toUnits(numbers);
    const keys = changedUnits(this.base, now);
    if (!keys.length) return null;
    this.base = withUnits(this.base, now, keys);
    return patchFor(keys, now);
  }

  /** A snapshot of the card from watchMember(); `local` is the record's numbers right now. */
  remote(snap: SnapshotIn, local: MemberNumbers): RemoteResult {
    const none: RemoteResult = { apply: null, applyKeys: [], write: null, confirmed: null };
    if (!snap.value || snap.pending || snap.fromCache) return none;
    const server = toUnits(snap.value);
    const confirmed = this.confirmed && !changedUnits(this.confirmed, server).length ? null : fromUnits(server);
    this.confirmed = server;
    if (!this.base) {
      // Link from before #34: take the server as the base, the phone wins where they differ.
      this.base = server;
      return { ...none, confirmed, write: this.local(local) };
    }
    const keys = changedUnits(this.base, server);
    this.base = server;
    if (!keys.length) return { ...none, confirmed };
    const apply: Units = {};
    for (const k of keys) {
      const v = unitValue(server, k);
      if (v !== undefined) apply[k] = v;
    }
    return { apply, applyKeys: keys, write: null, confirmed };
  }
}
