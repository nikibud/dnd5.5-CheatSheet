// #33: Join party / Party table / Leave party on the character page, and "Removed from …".
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { useState } from 'preact/hooks';
import type { PartyClient } from './index';
import type { CharacterRecord } from '../character/schema';

const state = vi.hoisted(() => ({ enabled: true, load: vi.fn() }));
vi.mock('./index', () => ({
  get partyEnabled() {
    return state.enabled;
  },
  loadParty: state.load,
}));

import { NO_PARTY, PartyJoinPanel } from './PartyJoinPanel';
import { CharacterTakenError, PartyFullError } from './api';
import { addCharacter, closeCharacterDb, getCharacter } from '../character/store';
import { fullRecord } from '../character/testRecord';
import { numbersFromRecord } from './fromRecord';

type Snap = { value: unknown; fromCache: boolean; pending: boolean };

function fakeApi(over: Record<string, unknown> = {}) {
  const listeners = { member: null as null | ((s: Snap) => void), memberError: null as null | ((e: unknown) => void), party: null as null | ((s: Snap) => void) };
  const unsubMember = vi.fn();
  const api = {
    joinWithCode: vi.fn().mockResolvedValue({ partyId: 'party-1', name: 'Friday group' }),
    leaveWithCharacter: vi.fn().mockResolvedValue(undefined),
    whyGone: vi.fn().mockResolvedValue('removed'),
    watchMember: vi.fn((_db, _p, _c, onChange: (s: Snap) => void, onError: (e: unknown) => void) => {
      listeners.member = onChange;
      listeners.memberError = onError;
      return unsubMember;
    }),
    watchParty: vi.fn((_db, _p, onChange: (s: Snap) => void) => {
      listeners.party = onChange;
      return () => {};
    }),
    ...over,
  };
  return { api, listeners, unsubMember };
}

const client = (api: unknown) => ({ db: {}, uid: 'u1', api }) as unknown as PartyClient;
const setOnline = (v: boolean) => Object.defineProperty(navigator, 'onLine', { value: v, configurable: true });

/** The panel inside a tiny stand-in for the character page's live record. */
function Page({ initial }: { initial: CharacterRecord }) {
  const [record, setRecord] = useState(initial);
  return <PartyJoinPanel record={record} onChange={(change) => setRecord((r) => change(r))} />;
}

async function saved(party?: CharacterRecord['party']) {
  const r = { ...fullRecord(), health: { maxHp: 31, hp: 24, tempHp: 5, deathSaves: { successes: 0, failures: 0 }, conditions: ['poisoned' as const], exhaustion: 1 } };
  if (party) r.party = party;
  await addCharacter(r);
  return r;
}

const typeCode = (code: string) => {
  fireEvent.click(screen.getByRole('button', { name: 'Join party' }));
  fireEvent.input(screen.getByLabelText('Join code'), { target: { value: code } });
  fireEvent.click(screen.getByRole('button', { name: 'Join' }));
};

afterEach(async () => {
  cleanup();
  await closeCharacterDb();
  globalThis.indexedDB = new IDBFactory();
});
beforeEach(() => {
  state.enabled = true;
  state.load.mockReset();
  setOnline(true);
});

describe('PartyJoinPanel — not in a party', () => {
  it('shows nothing when party play is off', async () => {
    state.enabled = false;
    const { container } = render(<Page initial={await saved()} />);
    expect(container.innerHTML).toBe('');
  });

  it("doesn't load Firebase until Join is tapped", async () => {
    render(<Page initial={await saved()} />);
    expect(screen.getByRole('button', { name: 'Join party' })).toBeTruthy();
    expect(state.load).not.toHaveBeenCalled();
  });

  it('a wrong code shows "No party with that code" and changes nothing', async () => {
    const { api } = fakeApi({ joinWithCode: vi.fn().mockResolvedValue(null) });
    state.load.mockResolvedValue(client(api));
    const r = await saved();
    render(<Page initial={r} />);
    typeCode('zzz 222');
    expect((await screen.findByRole('alert')).textContent).toBe(NO_PARTY);
    expect(api.joinWithCode).toHaveBeenCalledWith({}, 'u1', 'ZZZ222', r.id, expect.anything(), expect.anything());
    expect((await getCharacter(r.id))?.party).toBeUndefined();
    expect(screen.queryByRole('link', { name: 'Party table' })).toBeNull();
  });

  it('a code that cannot exist gets the same answer without asking the server', async () => {
    render(<Page initial={await saved()} />);
    typeCode('O0I1!');
    expect((await screen.findByRole('alert')).textContent).toBe(NO_PARTY);
    expect(state.load).not.toHaveBeenCalled();
  });

  it('joins: writes the summary and numbers, saves the link, shows name + Party table + Leave party', async () => {
    const { api } = fakeApi();
    state.load.mockResolvedValue(client(api));
    const r = await saved();
    render(<Page initial={r} />);
    typeCode('abc-234');
    const table = await screen.findByRole('link', { name: 'Party table' });
    expect(table.getAttribute('href')).toBe('#/party/party-1');
    expect(screen.getByText('Friday group')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Leave party' })).toBeTruthy();
    const [, , code, characterId, summary, numbers] = api.joinWithCode.mock.calls[0];
    expect([code, characterId]).toEqual(['ABC234', r.id]);
    expect(summary).toEqual({ name: 'Mira Thornbloom', speciesId: 'elf', classId: 'druid', subclassId: 'circle-of-the-land', level: 3 });
    expect(numbers).toEqual(numbersFromRecord(r));
    expect(numbers).toMatchObject({ hp: { current: 24, max: 31, temp: 5 }, conditions: ['poisoned'], exhaustion: 1, slotsSpent: { '1': 2 } });
    // Nothing private goes online.
    expect(JSON.stringify([summary, numbers])).not.toMatch(/pin|inventory|Rope|spell-/i);
    await waitFor(async () => expect((await getCharacter(r.id))?.party).toMatchObject({ partyId: 'party-1', name: 'Friday group' }));
    // Now listening for a removal.
    await waitFor(() => expect(api.watchMember).toHaveBeenCalledWith({}, 'party-1', r.id, expect.any(Function), expect.any(Function)));
  });

  it('a full party says so', async () => {
    const { api } = fakeApi({ joinWithCode: vi.fn().mockRejectedValue(new PartyFullError()) });
    state.load.mockResolvedValue(client(api));
    render(<Page initial={await saved()} />);
    typeCode('ABC234');
    expect((await screen.findByRole('alert')).textContent).toMatch(/full \(8 characters\)/);
  });

  it("a character that is already at the table from another phone says so", async () => {
    const { api } = fakeApi({ joinWithCode: vi.fn().mockRejectedValue(new CharacterTakenError()) });
    state.load.mockResolvedValue(client(api));
    render(<Page initial={await saved()} />);
    typeCode('ABC234');
    expect((await screen.findByRole('alert')).textContent).toMatch(/another phone/);
  });

  it('offline: explains that joining needs a connection, sends nothing', async () => {
    setOnline(false);
    render(<Page initial={await saved()} />);
    typeCode('ABC234');
    expect((await screen.findByRole('alert')).textContent).toMatch(/offline.*Joining a party needs a connection/);
    expect(state.load).not.toHaveBeenCalled();
  });
});

describe('PartyJoinPanel — in a party', () => {
  const link = { partyId: 'party-1', name: 'Friday group', joinedAt: '2026-12-20T10:00:00.000Z' };

  it('Leave party (confirmed) deletes the online card and clears the link; the character stays', async () => {
    const { api } = fakeApi();
    state.load.mockResolvedValue(client(api));
    const r = await saved(link);
    render(<Page initial={r} />);
    fireEvent.click(screen.getByRole('button', { name: 'Leave party' }));
    expect(screen.getByText(/Your card disappears from the table/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Leave party' }));
    expect(await screen.findByText(/You left Friday group/)).toBeTruthy();
    expect(api.leaveWithCharacter).toHaveBeenCalledWith({}, 'u1', 'party-1', r.id);
    const after = await getCharacter(r.id);
    expect(after?.party).toBeUndefined();
    expect(after?.health?.hp).toBe(24);
    expect(screen.getByRole('button', { name: 'Join party' })).toBeTruthy();
  });

  it('Stay keeps the party', async () => {
    const { api } = fakeApi();
    state.load.mockResolvedValue(client(api));
    render(<Page initial={await saved(link)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Leave party' }));
    fireEvent.click(screen.getByRole('button', { name: 'Stay' }));
    expect(api.leaveWithCharacter).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: 'Party table' })).toBeTruthy();
  });

  it('leaving offline: says so and keeps the party', async () => {
    const { api } = fakeApi();
    state.load.mockResolvedValue(client(api));
    const r = await saved(link);
    render(<Page initial={r} />);
    setOnline(false);
    fireEvent.click(screen.getByRole('button', { name: 'Leave party' }));
    fireEvent.click(screen.getByRole('button', { name: 'Leave party' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Leaving a party needs a connection/);
    expect(api.leaveWithCharacter).not.toHaveBeenCalled();
    expect((await getCharacter(r.id))?.party).toEqual(link);
  });

  it('the DM removes the character: "Removed from <party>", link cleared, listening stops', async () => {
    const { api, listeners, unsubMember } = fakeApi();
    state.load.mockResolvedValue(client(api));
    const r = await saved(link);
    render(<Page initial={r} />);
    await waitFor(() => expect(listeners.member).not.toBeNull());
    // Offline with an empty cache proves nothing: still in the party.
    act(() => listeners.member!({ value: null, fromCache: true, pending: false }));
    expect(screen.getByRole('link', { name: 'Party table' })).toBeTruthy();
    act(() => listeners.member!({ value: null, fromCache: false, pending: false }));
    expect(await screen.findByText(/Removed from Friday group/)).toBeTruthy();
    expect(unsubMember).toHaveBeenCalled();
    await waitFor(async () => expect((await getCharacter(r.id))?.party).toBeUndefined());
    expect((await getCharacter(r.id))?.health?.hp).toBe(24);
    expect(screen.queryByRole('link', { name: 'Party table' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Join party' })).toBeTruthy();
  });

  it('lost access (seat removed too) also counts as removed', async () => {
    const { api, listeners } = fakeApi();
    state.load.mockResolvedValue(client(api));
    render(<Page initial={await saved(link)} />);
    await waitFor(() => expect(listeners.memberError).not.toBeNull());
    act(() => listeners.memberError!({ code: 'permission-denied' }));
    expect(await screen.findByText(/Removed from Friday group/)).toBeTruthy();
  });

  it('the DM closed the party', async () => {
    const { api, listeners } = fakeApi({ whyGone: vi.fn().mockResolvedValue('closed') });
    state.load.mockResolvedValue(client(api));
    render(<Page initial={await saved(link)} />);
    await waitFor(() => expect(listeners.party).not.toBeNull());
    act(() => listeners.party!({ value: null, fromCache: false, pending: false }));
    expect(await screen.findByText(/Friday group was closed by the DM/)).toBeTruthy();
  });

  it('a renamed party shows (and saves) its new name', async () => {
    const { api, listeners } = fakeApi();
    state.load.mockResolvedValue(client(api));
    const r = await saved(link);
    render(<Page initial={r} />);
    await waitFor(() => expect(listeners.party).not.toBeNull());
    act(() => listeners.party!({ value: { name: 'Saturday group' }, fromCache: false, pending: false }));
    expect(await screen.findByText('Saturday group')).toBeTruthy();
    await waitFor(async () => expect((await getCharacter(r.id))?.party?.name).toBe('Saturday group'));
  });

  it('#38: in a fight the page says when it is this character’s turn, with End my turn', async () => {
    const nextTurn = vi.fn().mockRejectedValue(Object.assign(new Error('moved on'), { code: 'permission-denied' }));
    const { api, listeners } = fakeApi({ nextTurn });
    state.load.mockResolvedValue(client(api));
    const r = await saved(link);
    render(<Page initial={r} />);
    await waitFor(() => expect(listeners.party).not.toBeNull());
    const fight = { round: 2, order: [{ id: 'other', position: 1 }, { id: r.id, position: 2 }], currentIndex: 0, turn: 4 };
    act(() => listeners.party!({ value: { name: 'Friday group', fight }, fromCache: false, pending: false }));
    expect((await screen.findByText(/Round 2/)).textContent).toContain('you’re number 2');
    expect(screen.queryByRole('button', { name: 'End my turn' })).toBeNull();
    const mine = { ...fight, currentIndex: 1, turn: 5 };
    act(() => listeners.party!({ value: { name: 'Friday group', fight: mine }, fromCache: false, pending: false }));
    expect(screen.getByText('Your turn!')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'End my turn' }));
    await waitFor(() => expect(nextTurn).toHaveBeenCalledWith({}, 'party-1', mine));
    expect(screen.queryByRole('alert')).toBeNull(); // refused (turn already moved): nothing to say
    act(() => listeners.party!({ value: { name: 'Friday group', fight: null }, fromCache: false, pending: false }));
    expect(screen.queryByText(/Round/)).toBeNull();
  });
});
