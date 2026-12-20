// #34: live sync on the character page, through PartyJoinPanel's one watchMember listener:
// the phone's changes are written, the DM's are shown and saved in IndexedDB, changes made
// with no signal are written when the page opens again.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { useState } from 'preact/hooks';
import type { PartyClient } from './index';
import type { CharacterRecord } from '../character/schema';

const state = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock('./index', () => ({ partyEnabled: true, loadParty: state.load }));

import { PartyJoinPanel } from './PartyJoinPanel';
import { addCharacter, closeCharacterDb, getCharacter } from '../character/store';
import { fullRecord } from '../character/testRecord';
import { numbersFromRecord } from './fromRecord';
import { readHealth } from '../character/hp';
import type { MemberNumbers } from './model';

type Snap = { value: unknown; fromCache: boolean; pending: boolean };

function fakeApi() {
  const listeners = { member: null as null | ((s: Snap) => void) };
  const api = {
    patchNumbers: vi.fn().mockResolvedValue(undefined),
    whyGone: vi.fn().mockResolvedValue('removed'),
    watchMember: vi.fn((_db, _p, _c, onChange: (s: Snap) => void) => {
      listeners.member = onChange;
      return () => {};
    }),
    watchParty: vi.fn(() => () => {}),
  };
  state.load.mockResolvedValue({ db: {}, uid: 'u1', api } as unknown as PartyClient);
  return { api, listeners };
}

const HEALTH = { maxHp: 31, hp: 24, tempHp: 0, deathSaves: { successes: 0, failures: 0 }, conditions: [] as never[], exhaustion: 0 };

/** The panel plus a stand-in for the HP block (the real page changes the live record the same way). */
function Page({ initial }: { initial: CharacterRecord }) {
  const [record, setRecord] = useState(initial);
  const h = readHealth(record);
  return (
    <>
      <p data-testid="hp">
        {h.hp}/{h.maxHp} {h.conditions.join(',')} slots:{record.resources['slots:1']?.spent ?? 0}
      </p>
      <button type="button" onClick={() => setRecord((r) => ({ ...r, health: { ...readHealth(r), hp: readHealth(r).hp - 7 } }))}>
        Take 7
      </button>
      <PartyJoinPanel record={record} onChange={(change) => setRecord((r) => change(r))} />
    </>
  );
}

async function joined(synced?: MemberNumbers | null, health = HEALTH) {
  const r: CharacterRecord = { ...fullRecord(), health, party: { partyId: 'party-1', name: 'Friday group', joinedAt: '2026-12-20T19:00:00.000Z' } };
  if (synced !== null) r.party!.synced = synced ?? numbersFromRecord(r);
  await addCharacter(r);
  return r;
}
const member = (n: MemberNumbers) => ({ ...n, ownerUid: 'u1', name: 'Mira', speciesId: 'elf', classId: 'druid', subclassId: null, level: 3, updatedAt: null, updatedBy: 'dm' });

afterEach(async () => {
  cleanup();
  await closeCharacterDb();
  globalThis.indexedDB = new IDBFactory();
});
beforeEach(() => state.load.mockReset());

describe('live sync on the character page (#34)', () => {
  it("opening the page writes nothing when the phone and the server agree", async () => {
    const { api } = fakeApi();
    render(<Page initial={await joined()} />);
    await waitFor(() => expect(api.watchMember).toHaveBeenCalledTimes(1));
    expect(api.patchNumbers).not.toHaveBeenCalled();
  });

  it("the player's change is written to the party (only HP)", async () => {
    const { api, listeners } = fakeApi();
    const r = await joined();
    render(<Page initial={r} />);
    await waitFor(() => expect(listeners.member).not.toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Take 7' }));
    await waitFor(() => expect(api.patchNumbers).toHaveBeenCalledTimes(1));
    expect(api.patchNumbers).toHaveBeenCalledWith({}, 'u1', 'party-1', r.id, [{ path: ['hp'], set: { current: 17, max: 31, temp: 0 } }]);
    // Its echo (pending, then confirmed) changes nothing and writes nothing more.
    const after = { ...numbersFromRecord(r), hp: { current: 17, max: 31, temp: 0 } };
    act(() => listeners.member!({ value: member(after), pending: true, fromCache: false }));
    act(() => listeners.member!({ value: member(after), pending: false, fromCache: false }));
    expect(screen.getByTestId('hp').textContent).toContain('17/31');
    expect(api.patchNumbers).toHaveBeenCalledTimes(1);
    await waitFor(async () => expect((await getCharacter(r.id))?.party?.synced?.hp.current).toBe(17));
  });

  it("the DM's change shows on the page and is saved in the phone's record", async () => {
    const { api, listeners } = fakeApi();
    const r = await joined();
    render(<Page initial={r} />);
    await waitFor(() => expect(listeners.member).not.toBeNull());
    const dm = { ...numbersFromRecord(r), hp: { current: 17, max: 31, temp: 0 }, conditions: ['poisoned'], slotsSpent: { '1': 0 } };
    act(() => listeners.member!({ value: member(dm), pending: false, fromCache: false }));
    expect(screen.getByTestId('hp').textContent).toBe('17/31 poisoned slots:0');
    await waitFor(async () => {
      const saved = await getCharacter(r.id);
      expect(saved?.health).toMatchObject({ hp: 17, conditions: ['poisoned'] });
      expect(saved?.resources['slots:1']).toEqual({ spent: 0 });
      expect(saved?.party?.synced?.conditions).toEqual(['poisoned']);
    });
    expect(api.patchNumbers).not.toHaveBeenCalled(); // no echo
  });

  it('a pending or cached snapshot is never applied', async () => {
    const { listeners } = fakeApi();
    const r = await joined();
    render(<Page initial={r} />);
    await waitFor(() => expect(listeners.member).not.toBeNull());
    const other = { ...numbersFromRecord(r), hp: { current: 3, max: 31, temp: 0 } };
    act(() => listeners.member!({ value: member(other), pending: true, fromCache: false }));
    act(() => listeners.member!({ value: member(other), pending: false, fromCache: true }));
    expect(screen.getByTestId('hp').textContent).toContain('24/31');
  });

  it('changes made with no signal (app closed in between) are written when the page opens', async () => {
    const { api } = fakeApi();
    // The server last confirmed 31/31; on the phone it is 24/31 now.
    const synced = numbersFromRecord({ health: { ...HEALTH, hp: 31 }, resources: fullRecord().resources });
    const r = await joined(synced);
    render(<Page initial={r} />);
    await waitFor(() => expect(api.patchNumbers).toHaveBeenCalledTimes(1));
    expect(api.patchNumbers.mock.calls[0][4]).toEqual([{ path: ['hp'], set: { current: 24, max: 31, temp: 0 } }]);
  });

  it('a link from before #34 sends the phone’s numbers after the first server reply', async () => {
    const { api, listeners } = fakeApi();
    const r = await joined(null);
    render(<Page initial={r} />);
    await waitFor(() => expect(listeners.member).not.toBeNull());
    expect(api.patchNumbers).not.toHaveBeenCalled();
    act(() => listeners.member!({ value: member({ ...numbersFromRecord(r), exhaustion: 3 }), pending: false, fromCache: false }));
    await waitFor(() => expect(api.patchNumbers).toHaveBeenCalledWith({}, 'u1', 'party-1', r.id, [{ path: ['exhaustion'], set: 0 }]));
    expect(screen.getByTestId('hp').textContent).toContain('24/31');
  });
});
