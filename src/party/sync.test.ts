// #34: the live-sync merge (sync.ts) — no echo loops, no clobbering, last write wins per
// field, offline + app closed — and what goes online (only the listed fields).
import { describe, expect, it } from 'vitest';
import { EMPTY_NUMBERS, cleanNumbers, type MemberNumbers } from './model';
import { NumbersSync, changedUnits, fromUnits, numbersPatch, patchFor, toUnits, type SnapshotIn } from './sync';
import { applyUnitsToRecord, memberFromRecord, numbersFromRecord } from './fromRecord';
import { fullRecord } from '../character/testRecord';
import { readHealth } from '../character/hp';

const nums = (over: Partial<MemberNumbers> = {}): MemberNumbers =>
  cleanNumbers({ ...EMPTY_NUMBERS, hp: { current: 30, max: 31, temp: 0 }, ...over });
const withHp = (n: MemberNumbers, current: number) => ({ ...n, hp: { ...n.hp, current } });
const server = (value: MemberNumbers): SnapshotIn => ({ value, pending: false, fromCache: false });
const pending = (value: MemberNumbers): SnapshotIn => ({ value, pending: true, fromCache: false });
const cached = (value: MemberNumbers): SnapshotIn => ({ value, pending: false, fromCache: true });

describe('units', () => {
  it('numbers ↔ units round-trip', () => {
    const n = nums({ conditions: ['poisoned', 'prone'], exhaustion: 2, slotsSpent: { '1': 2, pact: 1 }, resourcesSpent: { 'wild-shape': 1, 'zero': 0 } });
    expect(fromUnits(toUnits(n))).toEqual({ ...n, resourcesSpent: { 'wild-shape': 1 } });
  });
  it('a missing condition, slot or use equals off / 0', () => {
    expect(changedUnits(toUnits(nums({ resourcesSpent: { a: 0 } })), toUnits(nums()))).toEqual([]);
    expect(changedUnits(toUnits(nums({ slotsSpent: { '2': 1 } })), toUnits(nums()))).toEqual(['slot:2']);
  });
});

describe('patchFor / numbersPatch (also for the DM controls, #36)', () => {
  it('writes only what changed, as field paths', () => {
    const before = nums({ slotsSpent: { '1': 1 }, resourcesSpent: { 'wild-shape': 1 } });
    const after = nums({ hp: { current: 23, max: 31, temp: 0 }, slotsSpent: { '1': 2 }, resourcesSpent: {} });
    expect(numbersPatch(before, after)).toEqual([
      { path: ['hp'], set: { current: 23, max: 31, temp: 0 } },
      { path: ['resourcesSpent', 'wild-shape'], delete: true },
      { path: ['slotsSpent', '1'], set: 2 },
    ]);
  });
  it('conditions: arrayUnion / arrayRemove, or the whole list when one write does both', () => {
    expect(numbersPatch(nums(), nums({ conditions: ['poisoned'] }))).toEqual([{ path: ['conditions'], add: ['poisoned'] }]);
    expect(numbersPatch(nums({ conditions: ['poisoned'] }), nums())).toEqual([{ path: ['conditions'], remove: ['poisoned'] }]);
    expect(numbersPatch(nums({ conditions: ['poisoned'] }), nums({ conditions: ['prone'] }))).toEqual([{ path: ['conditions'], set: ['prone'] }]);
  });
  it('nothing changed → empty patch', () => {
    expect(numbersPatch(nums(), nums())).toEqual([]);
  });
  it('never writes a slot key the rules refuse', () => {
    expect(patchFor(['slot:10'], { 'slot:10': 3 })).toEqual([]);
  });
});

describe('NumbersSync: the phone writes its changes', () => {
  it('a local change writes only that unit; the same numbers again write nothing', () => {
    const s = new NumbersSync(nums());
    expect(s.local(withHp(nums(), 25))).toEqual([{ path: ['hp'], set: { current: 25, max: 31, temp: 0 } }]);
    expect(s.local(withHp(nums(), 25))).toBeNull();
  });

  it('no echo: our own write coming back (pending, then from the server) applies nothing', () => {
    const s = new NumbersSync(nums());
    const n25 = withHp(nums(), 25);
    s.local(n25);
    expect(s.remote(pending(n25), n25).apply).toBeNull();
    const r = s.remote(server(n25), n25);
    expect(r.apply).toBeNull();
    expect(r.write).toBeNull();
    expect(r.confirmed).toEqual(n25); // saved on the phone as the new base
    expect(s.local(n25)).toBeNull();
  });

  it('quick taps: the snapshots of older taps never jump the page back', () => {
    const s = new NumbersSync(nums());
    const n25 = withHp(nums(), 25);
    const n20 = withHp(nums(), 20);
    s.local(n25);
    s.local(n20);
    // Firestore sends one pending snapshot per write, then the server's word.
    expect(s.remote(pending(n25), n20).apply).toBeNull();
    expect(s.remote(pending(n20), n20).apply).toBeNull();
    expect(s.remote(server(n20), n20).apply).toBeNull();
  });

  it('snapshots from the cache are ignored (they may be old)', () => {
    const s = new NumbersSync(nums());
    expect(s.remote(cached(withHp(nums(), 3)), nums())).toEqual({ apply: null, applyKeys: [], write: null, confirmed: null });
  });
});

describe('NumbersSync: the DM changes the numbers', () => {
  it("a DM's change is applied, only the units the DM changed", () => {
    const s = new NumbersSync(nums());
    const dm = nums({ hp: { current: 24, max: 31, temp: 0 }, conditions: ['poisoned'] });
    const r = s.remote(server(dm), nums());
    expect(r.applyKeys).toEqual(['condition:poisoned', 'hp']);
    expect(r.apply).toEqual({ 'condition:poisoned': true, hp: { current: 24, max: 31, temp: 0 } });
    expect(r.confirmed).toEqual(dm);
    // After applying, the page's numbers equal the base: nothing is written back (no echo).
    expect(s.local(dm)).toBeNull();
  });

  it('different fields at once: the player spends a slot while the DM adds Poisoned — both stay', () => {
    const s = new NumbersSync(nums());
    const mine = nums({ slotsSpent: { '1': 1 } });
    s.local(mine);
    // The server got both writes: our slot and the DM's condition.
    const both = nums({ slotsSpent: { '1': 1 }, conditions: ['poisoned'] });
    expect(s.remote(pending(both), mine).apply).toBeNull();
    const r = s.remote(server(both), mine);
    expect(r.applyKeys).toEqual(['condition:poisoned']);
    expect(s.local({ ...mine, conditions: ['poisoned'] })).toBeNull();
  });

  it('same field, the DM wrote last → the DM wins on the phone', () => {
    const s = new NumbersSync(nums());
    s.local(withHp(nums(), 20)); // player
    const r = s.remote(server(withHp(nums(), 15)), withHp(nums(), 20)); // DM's write arrived after
    expect(r.applyKeys).toEqual(['hp']);
    expect(r.apply).toEqual({ hp: { current: 15, max: 31, temp: 0 } });
  });

  it('same field, the player wrote last → the phone keeps its value', () => {
    const s = new NumbersSync(nums());
    s.local(withHp(nums(), 20));
    expect(s.remote(server(withHp(nums(), 20)), withHp(nums(), 20)).apply).toBeNull();
  });

  it('a DM removes a condition and gives back a use', () => {
    const start = nums({ conditions: ['poisoned', 'prone'], resourcesSpent: { 'wild-shape': 2 } });
    const s = new NumbersSync(start);
    const r = s.remote(server(nums({ conditions: ['prone'], resourcesSpent: { 'wild-shape': 1 } })), start);
    expect(r.apply).toEqual({ 'condition:poisoned': false, 'res:wild-shape': 1 });
  });
});

describe('NumbersSync: no signal, app closed, opened again', () => {
  it('changes made offline are written again when the page opens; the DM’s other changes are applied', () => {
    // Last confirmed by the server (record.party.synced): 30 HP.
    const synced = nums();
    // On the phone, with no signal: took damage and spent a slot. The app was closed.
    const phone = nums({ hp: { current: 18, max: 31, temp: 0 }, slotsSpent: { '2': 1 } });
    const s = new NumbersSync(synced);
    // Opening the page: write what differs (even if Firestore's own queue also has it).
    expect(s.local(phone)).toEqual([
      { path: ['hp'], set: { current: 18, max: 31, temp: 0 } },
      { path: ['slotsSpent', '2'], set: 1 },
    ]);
    // While the phone was closed, the DM added Prone. Our writes arrive after it.
    const onServer = { ...phone, conditions: ['prone'] };
    const r = s.remote(server(onServer), phone);
    expect(r.applyKeys).toEqual(['condition:prone']);
    expect(r.confirmed).toEqual(onServer);
  });

  it('nothing changed offline → nothing written on opening', () => {
    expect(new NumbersSync(nums()).local(nums())).toBeNull();
  });

  it('a link from before #34 (no synced numbers): waits for the server, then the phone wins', () => {
    const s = new NumbersSync(undefined);
    expect(s.ready).toBe(false);
    expect(s.local(withHp(nums(), 10))).toBeNull();
    const r = s.remote(server(nums()), withHp(nums(), 10));
    expect(r.apply).toBeNull();
    expect(r.write).toEqual([{ path: ['hp'], set: { current: 10, max: 31, temp: 0 } }]);
    expect(s.ready).toBe(true);
  });
});

describe('applyUnitsToRecord: a DM change in the local record', () => {
  it('HP, conditions, exhaustion, slots and uses; counters keep their max; nothing else changes', () => {
    const r = { ...fullRecord(), resources: { 'slots:1': { spent: 2 }, 'feature-bard-bardic-inspiration': { spent: 1, max: 3 } } };
    const units = {
      hp: { current: 12, max: 20, temp: 4 },
      'condition:poisoned': true,
      exhaustion: 2,
      'slot:1': 0,
      'slot:pact': 1,
      'res:feature-bard-bardic-inspiration': 2,
    };
    const next = applyUnitsToRecord(r, units, Object.keys(units));
    expect(readHealth(next)).toMatchObject({ maxHp: 20, hp: 12, tempHp: 4, conditions: ['poisoned'], exhaustion: 2 });
    expect(next.resources).toEqual({
      'slots:1': { spent: 0 },
      'pact-slots': { spent: 1 },
      'feature-bard-bardic-inspiration': { spent: 2, max: 3 },
    });
    expect(next.inventory).toBe(r.inventory);
    expect(next.pin).toBe(r.pin);
    expect(numbersFromRecord(next)).toMatchObject({ hp: { current: 12, max: 20, temp: 4 }, conditions: ['poisoned'], slotsSpent: { pact: 1 } });
  });
  it('a removed condition goes, a zero for an unused counter adds nothing', () => {
    const r = { ...fullRecord(), health: { maxHp: 10, hp: 5, tempHp: 0, deathSaves: { successes: 0, failures: 0 }, conditions: ['prone' as const], exhaustion: 0 } };
    const next = applyUnitsToRecord(r, { 'condition:prone': false, 'res:new': 0 }, ['condition:prone', 'res:new']);
    expect(readHealth(next).conditions).toEqual([]);
    expect(next.resources).toEqual(r.resources);
  });
});

describe('only the listed fields go online (no PIN, inventory, notes, spells, features)', () => {
  const ALLOWED_NUMBERS = ['hp', 'deathSaves', 'conditions', 'exhaustion', 'slotsSpent', 'resourcesSpent'];
  const r = {
    ...fullRecord(),
    health: { maxHp: 31, hp: 24, tempHp: 5, deathSaves: { successes: 1, failures: 0 }, conditions: ['poisoned' as const], exhaustion: 1 },
  };
  const secrets = [r.pin!.hash, r.pin!.salt, 'Rope (50 ft)', 'hemp', 'Healing potion', 'spell-druidcraft', 'spell-cure-wounds', 'Moon Blessing', 'Wood Elf', 'Magician'];

  it('the numbers written on join and on every change hold only the listed fields', () => {
    const n = numbersFromRecord(r);
    expect(Object.keys(n).sort()).toEqual([...ALLOWED_NUMBERS].sort());
    const { summary, numbers } = memberFromRecord(r);
    expect(Object.keys(summary).sort()).toEqual(['classId', 'level', 'name', 'speciesId', 'subclassId']);
    const patch = numbersPatch(EMPTY_NUMBERS, numbers);
    for (const op of patch) expect(ALLOWED_NUMBERS).toContain(op.path[0]);
    const online = JSON.stringify({ summary, numbers, patch });
    for (const s of secrets) expect(online, s).not.toContain(s);
    expect(online).not.toMatch(/pin|inventory|notes|spells|features|customCards|choices/i);
  });
});
