import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, act } from '@testing-library/preact';
import type { PartyDoc } from './model';
import type { PartyClient } from './index';

const state = vi.hoisted(() => ({ enabled: true, load: vi.fn() }));
vi.mock('./index', () => ({
  get partyEnabled() {
    return state.enabled;
  },
  loadParty: state.load,
}));

vi.mock('../character/useRulesData', () => ({ useRulesData: () => ({ status: 'loading' }) }));

import { PartyScreen, PartyView } from './PartyScreen';
import { setFlash, takeFlash } from './links';

const friday: PartyDoc = {
  name: 'Friday group',
  joinCode: 'ABCDEF',
  dmUids: ['dm-1'],
  memberUids: ['player-1'],
  fight: null,
  createdAt: new Date(),
};
const boris = {
  ownerUid: 'player-1',
  name: 'Boris',
  speciesId: 'species-dwarf',
  classId: 'fighter',
  subclassId: null,
  level: 3,
};

function fakeApi(over: Record<string, unknown> = {}) {
  let partyListener: ((p: { value: PartyDoc | null }) => void) | null = null;
  const api = {
    watchParty: vi.fn((_db, _id, onChange: (p: { value: PartyDoc | null }) => void) => {
      partyListener ??= onChange; // the screen's own listener (#37's banner adds a second)
      onChange({ value: friday });
      return () => {};
    }),
    watchMembers: vi.fn((_db, _id, onChange: (m: unknown) => void) => {
      onChange({ value: [{ id: 'c1', member: boris }] });
      return () => {};
    }),
    readDmCode: vi.fn().mockResolvedValue('ABCDE23456'),
    renameParty: vi.fn().mockResolvedValue(undefined),
    deleteParty: vi.fn().mockResolvedValue(undefined),
    ...over,
  };
  return { api, emit: (p: PartyDoc | null) => partyListener?.({ value: p }) };
}

const client = (uid: string, api: unknown) => ({ db: {}, uid, api }) as unknown as PartyClient;
const setOnline = (v: boolean) => Object.defineProperty(navigator, 'onLine', { value: v, configurable: true });

afterEach(cleanup);
beforeEach(() => {
  state.enabled = true;
  state.load.mockReset();
  setOnline(true);
  takeFlash();
  location.hash = '#/party/p1';
});

describe('PartyScreen', () => {
  it('opens the party in the hash after signing in', async () => {
    const { api } = fakeApi();
    state.load.mockResolvedValue(client('dm-1', api));
    render(<PartyScreen />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Friday group' })).toBeTruthy();
    expect(api.watchParty).toHaveBeenCalledWith({}, 'p1', expect.any(Function), expect.any(Function));
  });

  it('a stranger gets a friendly "not in this party"', async () => {
    const { api } = fakeApi({
      watchParty: vi.fn((_db, _id, _ok, onError: (e: unknown) => void) => {
        onError({ code: 'permission-denied' });
        return () => {};
      }),
    });
    render(<PartyView partyId="p1" client={client('stranger', api)} />);
    expect((await screen.findByRole('alert')).textContent).toMatch(/You're not in this party/);
  });
});

describe('PartyView (player)', () => {
  it("the back link goes to the player's own character page", async () => {
    const { api } = fakeApi();
    render(<PartyView partyId="p1" client={client('player-1', api)} />);
    const back = await screen.findByRole('link', { name: 'Back to Boris' });
    expect(back.getAttribute('href')).toBe('#/character/c1');
    expect(back.textContent).toBe('‹ Boris');
  });

  it('falls back to Home when none of my characters sit at the table', async () => {
    const { api } = fakeApi();
    render(<PartyView partyId="p1" client={client('player-2', api)} />);
    expect((await screen.findByRole('link', { name: 'Back to Home' })).getAttribute('href')).toBe('#/');
  });
});

describe('PartyView (DM)', () => {
  it('shows the join code and DM code, each with Copy, and who has joined', async () => {
    const { api } = fakeApi();
    render(<PartyView partyId="p1" client={client('dm-1', api)} />);
    expect(screen.getByText('ABCDEF')).toBeTruthy();
    expect(await screen.findByText('ABCDE-23456')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Copy join code' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Copy dm code' })).toBeTruthy();
    expect(screen.getByText(/^1 of 8 characters/)).toBeTruthy();
    expect(screen.getByText('Boris')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to Parties' }).getAttribute('href')).toBe('#/parties');
  });

  it('right after Create party, uses the codes it got and says so', async () => {
    const { api } = fakeApi();
    setFlash({ kind: 'created', partyId: 'p1', dmCode: 'ZZZZZ22222' });
    render(<PartyView partyId="p1" client={client('dm-1', api)} />);
    expect(screen.getByText(/Party created/)).toBeTruthy();
    expect(screen.getByText('ZZZZZ-22222')).toBeTruthy();
    expect(api.readDmCode).not.toHaveBeenCalled();
  });

  it('copies a code', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { api } = fakeApi();
    render(<PartyView partyId="p1" client={client('dm-1', api)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy join code' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('ABCDEF'));
    expect(await screen.findByText('Join code copied.')).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Copy dm code' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('ABCDE23456'));
  });

  it('when copying is not allowed, selects the code instead', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) }, configurable: true });
    const { api } = fakeApi();
    render(<PartyView partyId="p1" client={client('dm-1', api)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy join code' }));
    expect(await screen.findByText(/copy it by hand/)).toBeTruthy();
  });

  it('renames the party (without waiting for the server)', async () => {
    const { api } = fakeApi();
    render(<PartyView partyId="p1" client={client('dm-1', api)} />);
    const input = screen.getByLabelText('Party name');
    fireEvent.input(input, { target: { value: 'Saturday crew' } });
    fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
    expect(api.renameParty).toHaveBeenCalledWith({}, 'p1', 'Saturday crew');
    expect(screen.getByText(/Name saved/)).toBeTruthy();
  });

  it('will not rename to an empty name', () => {
    const { api } = fakeApi();
    render(<PartyView partyId="p1" client={client('dm-1', api)} />);
    fireEvent.input(screen.getByLabelText('Party name'), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
    expect(screen.getByRole('alert').textContent).toMatch(/Type a name/);
    expect(api.renameParty).not.toHaveBeenCalled();
  });

  it('deletes only after confirming, then goes back to Parties', async () => {
    const { api } = fakeApi();
    location.hash = '#/party/p1';
    render(<PartyView partyId="p1" client={client('dm-1', api)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Delete party' }));
    expect(api.deleteParty).not.toHaveBeenCalled();
    expect(screen.getByText(/online numbers in this party are deleted/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText(/online numbers in this party are deleted/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Delete party' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete' }));
    await waitFor(() => expect(location.hash).toBe('#/parties'));
    expect(api.deleteParty).toHaveBeenCalledWith({}, 'p1');
    expect(takeFlash()).toEqual({ kind: 'deleted', name: 'Friday group' });
  });

  it('delete keeps showing the party while the local cache already dropped it, and shows errors', async () => {
    let fail: (e: unknown) => void = () => {};
    const { api, emit } = fakeApi({ deleteParty: vi.fn(() => new Promise((_, rej) => (fail = rej))) });
    render(<PartyView partyId="p1" client={client('dm-1', api)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Delete party' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete' }));
    act(() => emit(null)); // latency compensation: the party disappears locally at once
    expect(screen.getByRole('button', { name: 'Deleting…' })).toBeTruthy();
    await act(async () => {
      fail({ code: 'unavailable' });
    });
    act(() => emit(friday)); // the refused delete is rolled back
    expect((await screen.findByRole('alert')).textContent).toMatch(/Deleting a party needs a connection/);
  });

  it('offline: delete says it needs a connection', () => {
    setOnline(false);
    const { api } = fakeApi();
    render(<PartyView partyId="p1" client={client('dm-1', api)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Delete party' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete' }));
    expect(screen.getByRole('alert').textContent).toMatch(/Deleting a party needs a connection/);
    expect(api.deleteParty).not.toHaveBeenCalled();
  });

  it('shows "This party was closed" when another DM deletes it', () => {
    const { api, emit } = fakeApi();
    render(<PartyView partyId="p1" client={client('dm-1', api)} />);
    act(() => emit(null));
    expect(screen.getByText(/This party was closed/)).toBeTruthy();
  });
});

describe('PartyView (player)', () => {
  it('shows the join code but no DM code and no DM tools', () => {
    const { api } = fakeApi();
    render(<PartyView partyId="p1" client={client('player-1', api)} />);
    expect(screen.getByText('ABCDEF')).toBeTruthy();
    expect(screen.queryByText(/DM code/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete party' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Rename' })).toBeNull();
    expect(api.readDmCode).not.toHaveBeenCalled();
  });

  it("sees the others' cards on the table, with no DM tools in their details", () => {
    const { api } = fakeApi();
    render(<PartyView partyId="p1" client={client('player-2', api)} />);
    fireEvent.click(screen.getByRole('button', { name: /^Boris, Fighter level 3/ }));
    expect(screen.getByRole('dialog', { name: /Boris/ })).toBeTruthy();
    expect(screen.queryByText('DM tools')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Open my character' })).toBeNull();
  });

  it("their own card links to their character page", () => {
    const { api } = fakeApi();
    render(<PartyView partyId="p1" client={client('player-1', api)} />);
    fireEvent.click(screen.getByRole('button', { name: /^Boris \(you\)/ }));
    expect(screen.getByRole('link', { name: 'Open my character' }).getAttribute('href')).toBe('#/character/c1');
    expect(screen.queryByText('DM tools')).toBeNull();
  });
});

describe('PartyView (the table)', () => {
  it('the DM sees the DM tools in a card\'s details', () => {
    const { api } = fakeApi();
    render(<PartyView partyId="p1" client={client('dm-1', api)} />);
    fireEvent.click(screen.getByRole('button', { name: /^Boris/ }));
    expect(screen.getByRole('region', { name: 'DM tools' })).toBeTruthy();
  });

  it('a metadata-only snapshot (same content) keeps the same list', () => {
    let emit: (v: unknown) => void = () => {};
    const { api } = fakeApi({
      watchMembers: vi.fn((_db, _id, onChange: (m: unknown) => void) => {
        emit = (v) => onChange({ value: v });
        emit([{ id: 'c1', member: boris }]);
        return () => {};
      }),
    });
    render(<PartyView partyId="p1" client={client('dm-1', api)} />);
    const card = screen.getByRole('button', { name: /^Boris/ });
    act(() => emit([{ id: 'c1', member: { ...boris } }]));
    expect(screen.getByRole('button', { name: /^Boris/ })).toBe(card);
    act(() => emit([{ id: 'c1', member: { ...boris, hp: { current: 0, max: 30, temp: 0 } } }]));
    expect(screen.getByRole('button', { name: /^Boris.*Dying/ })).toBeTruthy();
  });

  it('#38: the DM’s phone drops a character who left from the fight order; a player sees the fight but no DM buttons', () => {
    const fight = { round: 1, order: [{ id: 'gone', position: 1 }, { id: 'c1', position: 2 }, { id: 'dm', position: 3 }], currentIndex: 0, turn: 2 };
    const syncRoster = vi.fn().mockResolvedValue(undefined);
    const { api } = fakeApi({
      syncRoster,
      watchParty: vi.fn((_db, _id, onChange: (p: { value: PartyDoc | null }) => void) => {
        onChange({ value: { ...friday, fight } });
        return () => {};
      }),
    });
    render(<PartyView partyId="p1" client={client('dm-1', api)} />);
    expect(syncRoster).toHaveBeenCalledWith({}, 'p1', fight, ['c1']);
    expect(screen.getByRole('button', { name: 'Next turn' })).toBeTruthy();
    cleanup();
    syncRoster.mockClear();
    render(<PartyView partyId="p1" client={client('player-1', api)} />);
    expect(syncRoster).not.toHaveBeenCalled();
    expect(screen.getByText('Round 1')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Next turn' })).toBeNull();
    expect(screen.getByRole('group', { name: /^DM, monsters and NPCs/ })).toBeTruthy();
  });
});
