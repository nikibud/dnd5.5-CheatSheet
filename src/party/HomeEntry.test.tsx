// Home › Parties entry (#32): only when party play is set up, and it never connects by itself.
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/preact';

const state = vi.hoisted(() => ({ enabled: true, load: vi.fn() }));
vi.mock('../party/index', () => ({
  get partyEnabled() {
    return state.enabled;
  },
  loadParty: state.load,
}));

import { Home } from '../screens/Home';

afterEach(cleanup);

describe('Home › Parties', () => {
  it('links to Parties when party play is set up, without connecting', () => {
    state.enabled = true;
    render(<Home />);
    expect(screen.getByRole('link', { name: /Parties/ }).getAttribute('href')).toBe('#/parties');
    expect(state.load).not.toHaveBeenCalled();
  });
  it('has no Parties entry without a Firebase config', () => {
    state.enabled = false;
    render(<Home />);
    expect(screen.queryByRole('link', { name: /Parties/ })).toBeNull();
  });
});
