import { afterEach, describe, expect, it, vi } from 'vitest';
import { offlineMessage, partyErrorMessage, SlowConnectionError, withTimeout } from './errors';
import { partyHref, partyIdFromHash, setFlash, takeFlash } from './links';

const setOnline = (v: boolean) => Object.defineProperty(navigator, 'onLine', { value: v, configurable: true });
afterEach(() => {
  setOnline(true);
  vi.useRealTimers();
});

describe('partyErrorMessage', () => {
  it.each([
    [{ code: 'unavailable' }, 'create', /You're offline. Creating a party needs a connection/],
    [{ code: 'auth/network-request-failed' }, 'connect', /needs a connection the first time/],
    [{ code: 'permission-denied' }, 'claim', /at most 10 DM devices/],
    [{ code: 'permission-denied' }, 'open', /You're not in this party/],
    [{ code: 'permission-denied' }, 'delete', /Only a DM/],
    [{ code: 'permission-denied' }, 'connect', /rules are not published/],
    [{ code: 'auth/admin-restricted-operation' }, 'create', /Anonymous sign-in is turned off/],
    [new SlowConnectionError(), 'create', /If the party gets through, it shows up in your list/],
    [new SlowConnectionError(), 'claim', /too slow/],
    [new Error('Type a name for the party.'), 'create', /Type a name/],
    [{ code: 'internal' }, 'create', /Could not connect \(internal\)/],
  ] as const)('%o while %s', (e, action, re) => {
    expect(partyErrorMessage(e, action)).toMatch(re);
  });
  it('offline wins over the raw error', () => {
    setOnline(false);
    expect(partyErrorMessage({ code: 'internal', message: 'boom' }, 'delete')).toBe(offlineMessage('delete'));
  });
});

describe('withTimeout', () => {
  it('passes the result through', async () => {
    await expect(withTimeout(Promise.resolve(3), 100)).resolves.toBe(3);
  });
  it('rejects when the server is too slow', async () => {
    vi.useFakeTimers();
    const p = withTimeout(new Promise(() => {}), 100);
    vi.advanceTimersByTime(101);
    await expect(p).rejects.toMatchObject({ code: 'deadline-exceeded' });
  });
});

describe('party links', () => {
  it('round-trips the party id', () => {
    expect(partyIdFromHash(partyHref('AbC123xyz'))).toBe('AbC123xyz');
    expect(partyIdFromHash('#/party/AbC?x=1')).toBe('AbC');
    expect(partyIdFromHash('#party/AbC')).toBe('AbC');
  });
  it.each(['#/parties', '#/party/', '#/party/..', '#/party/%2F', '#/party/%E0%A4%A', '#/'])('%s → null', (h) => {
    expect(partyIdFromHash(h)).toBeNull();
  });
  it('a flash is shown once', () => {
    setFlash({ kind: 'deleted', name: 'X' });
    expect(takeFlash()).toEqual({ kind: 'deleted', name: 'X' });
    expect(takeFlash()).toBeNull();
  });
});
