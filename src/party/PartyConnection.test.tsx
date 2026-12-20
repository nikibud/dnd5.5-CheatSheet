import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';

const state = vi.hoisted(() => ({ enabled: true, load: vi.fn() }));
vi.mock('./index', () => ({
  get partyEnabled() {
    return state.enabled;
  },
  loadParty: state.load,
}));

import { PartyConnection, connectionProblem } from './PartyConnection';

afterEach(cleanup);
beforeEach(() => {
  state.enabled = true;
  state.load.mockReset();
});

describe('PartyConnection', () => {
  it('shows nothing when party play is off (no config)', () => {
    state.enabled = false;
    const { container } = render(<PartyConnection />);
    expect(container.innerHTML).toBe('');
  });
  it('does not connect until tapped', () => {
    render(<PartyConnection />);
    expect(screen.getByRole('heading', { name: 'Party play (online)' })).toBeTruthy();
    expect(state.load).not.toHaveBeenCalled();
  });
  it('tests the connection', async () => {
    const checkConnection = vi.fn().mockResolvedValue(undefined);
    state.load.mockResolvedValue({ db: {}, uid: 'u', api: { checkConnection } });
    render(<PartyConnection />);
    fireEvent.click(screen.getByRole('button', { name: 'Test connection' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/Connected/));
    expect(checkConnection).toHaveBeenCalled();
  });
  it('says what to fix in the console', async () => {
    state.load.mockRejectedValue({ code: 'auth/admin-restricted-operation' });
    render(<PartyConnection />);
    fireEvent.click(screen.getByRole('button', { name: 'Test connection' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/Anonymous sign-in is turned off/));
  });
});

describe('connectionProblem', () => {
  it.each([
    ['auth/operation-not-allowed', /Anonymous sign-in/],
    ['permission-denied', /rules are not published/],
    ['unavailable', /No connection/],
    ['auth/api-key-not-valid.-please-pass-a-valid-api-key.', /API key/],
    ['not-found', /database is not created/],
    ['internal', /Could not connect \(internal\)/],
  ])('%s', (code, re) => {
    expect(connectionProblem({ code })).toMatch(re);
  });
});
