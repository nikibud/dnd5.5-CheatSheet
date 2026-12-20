// #35 (PR 45): the player's own HP change at the table keeps the phone's record and the card
// online consistent with #34's sync engine (no echo, no re-write over a later DM change).
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { addCharacter, closeCharacterDb, getCharacter } from '../character/store';
import { fullRecord } from '../character/testRecord';
import { readHealth } from '../character/hp';
import type { PartyClient } from './index';
import { numbersFromRecord } from './fromRecord';
import { NumbersSync, type SnapshotIn } from './sync';
import { writeTableNumbers } from './tableWrite';
import type { MemberNumbers } from './model';

afterEach(async () => {
  await closeCharacterDb();
  globalThis.indexedDB = new IDBFactory();
});

const server = (value: MemberNumbers): SnapshotIn => ({ value, pending: false, fromCache: false });
const withHp = (n: MemberNumbers, current: number, temp = n.hp.temp): MemberNumbers => ({ ...n, hp: { ...n.hp, current, temp } });

async function joined() {
  const r = fullRecord();
  const base = { ...r, health: { ...readHealth(r), maxHp: 31, hp: 31 } };
  const synced = numbersFromRecord(base);
  await addCharacter({ ...base, party: { partyId: 'p1', name: 'Friday', joinedAt: '2026-12-20T10:00:00.000Z', synced } });
  return { id: r.id, synced };
}

function fakeClient(patch = vi.fn().mockResolvedValue(undefined)) {
  return { client: { db: {}, uid: 'u1', api: { patchNumbers: patch } } as unknown as PartyClient, patch };
}

describe('writeTableNumbers', () => {
  it('writes only the changed units, then saves them in the record and as the sync base', async () => {
    const { id, synced } = await joined();
    const { client, patch } = fakeClient();
    const after = withHp(synced, 24);
    await writeTableNumbers(client, 'p1', id, synced, after, { own: true });
    expect(patch).toHaveBeenCalledWith({}, 'u1', 'p1', id, [{ path: ['hp'], set: { current: 24, max: 31, temp: 0 } }]);
    const saved = (await getCharacter(id))!;
    expect(readHealth(saved).hp).toBe(24);
    expect(saved.party?.synced?.hp.current).toBe(24);
    // Slots and uses on the phone are untouched.
    expect(saved.resources).toEqual(fullRecord().resources);

    // The character page opens later: nothing to write again, and the server's copy is no change.
    const engine = new NumbersSync(saved.party!.synced);
    expect(engine.local(numbersFromRecord(saved))).toBeNull();
    expect(engine.remote(server(after), numbersFromRecord(saved)).apply).toBeNull();
    // A DM change made after it is still applied.
    expect(engine.remote(server(withHp(after, 10)), numbersFromRecord(saved)).applyKeys).toEqual(['hp']);
  });

  it('nothing changed: nothing is written', async () => {
    const { id, synced } = await joined();
    const { client, patch } = fakeClient();
    await writeTableNumbers(client, 'p1', id, synced, { ...synced }, { own: true });
    expect(patch).not.toHaveBeenCalled();
  });

  it('refused by the rules: the record stays as it was', async () => {
    const { id, synced } = await joined();
    const { client } = fakeClient(vi.fn().mockRejectedValue(Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' })));
    await expect(writeTableNumbers(client, 'p1', id, synced, withHp(synced, 5), { own: true })).rejects.toThrow(/permissions/);
    expect(readHealth((await getCharacter(id))!).hp).toBe(31);
  });

  it('not yet confirmed (app closed offline): the character page applies it from the server as an incoming change', async () => {
    const { id, synced } = await joined();
    const { client } = fakeClient(vi.fn(() => new Promise<void>(() => undefined)));
    void writeTableNumbers(client, 'p1', id, synced, withHp(synced, 20), { own: true });
    const saved = (await getCharacter(id))!;
    expect(readHealth(saved).hp).toBe(31);
    const engine = new NumbersSync(saved.party!.synced);
    expect(engine.local(numbersFromRecord(saved))).toBeNull(); // the page doesn't write the old HP back
    expect(engine.remote(server(withHp(synced, 20)), numbersFromRecord(saved)).applyKeys).toEqual(['hp']);
  });

  it("not the player's own (a DM's change, #36) or another party's: the phone's record is not touched", async () => {
    const { id, synced } = await joined();
    const { client } = fakeClient();
    await writeTableNumbers(client, 'p1', id, synced, withHp(synced, 3), { own: false });
    await writeTableNumbers(client, 'p2', id, synced, withHp(synced, 3), { own: true });
    expect(readHealth((await getCharacter(id))!).hp).toBe(31);
  });
});
