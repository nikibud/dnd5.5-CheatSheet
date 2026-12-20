import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import type { PartyDoc } from './model';

const state = vi.hoisted(() => ({ enabled: true, load: vi.fn() }));
vi.mock('./index', () => ({
  get partyEnabled() {
    return state.enabled;
  },
  loadParty: state.load,
}));

import { PartiesScreen } from './PartiesScreen';
import { takeFlash, setFlash } from './links';

const party = (name: string, joinCode: string): PartyDoc => ({
  name,
  joinCode,
  dmUids: ['dm-1'],
  memberUids: [],
  fight: null,
  createdAt: new Date(),
});

function fakeApi(over: Record<string, unknown> = {}) {
  return {
    watchMyParties: vi.fn((_db, _uid, onChange: (l: unknown) => void) => {
      onChange([{ id: 'p1', party: party('Friday group', 'ABCDEF') }]);
      return () => {};
    }),
    createParty: vi.fn().mockResolvedValue({ partyId: 'p2', joinCode: 'GHJKLM', dmCode: 'ABCDE23456' }),
    claimDm: vi.fn().mockResolvedValue('p3'),
    checkConnection: vi.fn().mockResolvedValue(undefined),
    ...over,
  };
}

const setOnline = (v: boolean) => Object.defineProperty(navigator, 'onLine', { value: v, configurable: true });

afterEach(cleanup);
beforeEach(() => {
  state.enabled = true;
  state.load.mockReset();
  setOnline(true);
  location.hash = '#/parties';
  takeFlash();
});

describe('PartiesScreen', () => {
  it('says party play is off when there is no config, and does not connect', () => {
    state.enabled = false;
    render(<PartiesScreen />);
    expect(screen.getByText(/not available in this version/)).toBeTruthy();
    expect(state.load).not.toHaveBeenCalled();
  });

  it("lists the DM's parties, each linking to its table", async () => {
    const api = fakeApi();
    state.load.mockResolvedValue({ db: {}, uid: 'dm-1', api });
    render(<PartiesScreen />);
    const link = await screen.findByRole('link', { name: /Friday group/ });
    expect(link.getAttribute('href')).toBe('#/party/p1');
    expect(link.textContent).toContain('ABCDEF');
    expect(api.watchMyParties).toHaveBeenCalledWith({}, 'dm-1', expect.any(Function), expect.any(Function));
  });

  it('shows an empty list', async () => {
    const api = fakeApi({
      watchMyParties: vi.fn((_db, _uid, onChange: (l: unknown) => void) => {
        onChange([]);
        return () => {};
      }),
    });
    state.load.mockResolvedValue({ db: {}, uid: 'dm-1', api });
    render(<PartiesScreen />);
    expect(await screen.findByText(/No parties yet/)).toBeTruthy();
  });

  it('creates a party and opens it, passing the codes on', async () => {
    const api = fakeApi();
    state.load.mockResolvedValue({ db: {}, uid: 'dm-1', api });
    render(<PartiesScreen />);
    await screen.findByRole('link', { name: /Friday group/ });
    fireEvent.input(screen.getByLabelText('Party name'), { target: { value: '  Saturday   crew ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create party' }));
    await waitFor(() => expect(location.hash).toBe('#/party/p2'));
    expect(api.createParty).toHaveBeenCalledWith({}, 'dm-1', 'Saturday crew');
    expect(takeFlash()).toEqual({ kind: 'created', partyId: 'p2', dmCode: 'ABCDE23456' });
  });

  it('needs a name', async () => {
    const api = fakeApi();
    state.load.mockResolvedValue({ db: {}, uid: 'dm-1', api });
    render(<PartiesScreen />);
    fireEvent.click(screen.getByRole('button', { name: 'Create party' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Type a name/);
    expect(api.createParty).not.toHaveBeenCalled();
  });

  it('offline: says creating a party needs a connection and tries nothing', async () => {
    const api = fakeApi();
    state.load.mockResolvedValue({ db: {}, uid: 'dm-1', api });
    setOnline(false);
    render(<PartiesScreen />);
    expect(screen.getByText(/You’re offline. Your parties still open/)).toBeTruthy();
    fireEvent.input(screen.getByLabelText('Party name'), { target: { value: 'Friday' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create party' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/You're offline. Creating a party needs a connection/);
    expect(api.createParty).not.toHaveBeenCalled();
  });

  it('a network error while creating is friendly', async () => {
    const api = fakeApi({ createParty: vi.fn().mockRejectedValue({ code: 'unavailable', message: 'Failed to get document because the client is offline.' }) });
    state.load.mockResolvedValue({ db: {}, uid: 'dm-1', api });
    render(<PartiesScreen />);
    fireEvent.input(screen.getByLabelText('Party name'), { target: { value: 'Friday' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create party' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/needs a connection/);
    expect(alert.textContent).not.toMatch(/client is offline/);
    expect(location.hash).toBe('#/parties');
  });

  it("I'm the DM: the right code opens the party", async () => {
    const api = fakeApi();
    state.load.mockResolvedValue({ db: {}, uid: 'dm-2', api });
    render(<PartiesScreen />);
    await screen.findByRole('link', { name: /Friday group/ });
    fireEvent.input(screen.getByLabelText('DM code'), { target: { value: 'abcde-23456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Become DM' }));
    await waitFor(() => expect(location.hash).toBe('#/party/p3'));
    expect(api.claimDm).toHaveBeenCalledWith({}, 'dm-2', 'ABCDE-23456');
  });

  it("I'm the DM: a wrong code shows an error and stays here", async () => {
    const api = fakeApi({ claimDm: vi.fn().mockResolvedValue(null) });
    state.load.mockResolvedValue({ db: {}, uid: 'dm-2', api });
    render(<PartiesScreen />);
    await screen.findByRole('link', { name: /Friday group/ });
    fireEvent.input(screen.getByLabelText('DM code'), { target: { value: 'ZZZZZ99999' } });
    fireEvent.click(screen.getByRole('button', { name: 'Become DM' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/doesn't match any party/);
    expect(location.hash).toBe('#/parties');
  });

  it("I'm the DM: offline says it needs a connection", async () => {
    const api = fakeApi();
    state.load.mockResolvedValue({ db: {}, uid: 'dm-2', api });
    setOnline(false);
    render(<PartiesScreen />);
    fireEvent.input(screen.getByLabelText('DM code'), { target: { value: 'ABCDE23456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Become DM' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Becoming the DM of a party needs a connection/);
    expect(api.claimDm).not.toHaveBeenCalled();
  });

  it('first use with no signal: friendly error and Try again', async () => {
    state.load.mockRejectedValueOnce({ code: 'auth/network-request-failed' });
    render(<PartiesScreen />);
    expect((await screen.findByRole('alert')).textContent).toMatch(/needs a connection the first time/);
    state.load.mockResolvedValue({ db: {}, uid: 'dm-1', api: fakeApi() });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: /Friday group/ })).toBeTruthy();
  });

  it('keeps Test connection reachable', async () => {
    state.load.mockResolvedValue({ db: {}, uid: 'dm-1', api: fakeApi() });
    render(<PartiesScreen />);
    expect(screen.getByRole('button', { name: 'Test connection' })).toBeTruthy();
  });

  it('shows "Deleted" after a party was deleted', async () => {
    state.load.mockResolvedValue({ db: {}, uid: 'dm-1', api: fakeApi() });
    setFlash({ kind: 'deleted', name: 'Old group' });
    render(<PartiesScreen />);
    expect(screen.getByText(/Deleted Old group/)).toBeTruthy();
  });
});
