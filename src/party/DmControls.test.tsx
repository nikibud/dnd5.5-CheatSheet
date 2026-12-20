// #36 (F7): the DM's tools in a card's details.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';

vi.mock('../character/useRulesData', async () => {
  const { data } = await import('../character/testData');
  return { useRulesData: () => ({ status: 'ready', value: data }) };
});

import { DmControls } from './DmControls';
import { EMPTY_NUMBERS, type MemberDoc } from './model';
import type { PartyClient } from './index';

const mira: MemberDoc = {
  ...EMPTY_NUMBERS,
  hp: { current: 24, max: 31, temp: 5 },
  name: 'Mira',
  speciesId: 'elf',
  classId: 'druid',
  subclassId: null,
  level: 5,
  ownerUid: 'u1',
  updatedAt: null,
  updatedBy: 'u1',
};
const boris: MemberDoc = { ...mira, name: 'Boris', classId: 'fighter', ownerUid: 'u2' };

const setup = (over: Partial<PartyClient['api']> = {}, member = mira) => {
  const patchNumbers = vi.fn().mockResolvedValue(undefined);
  const removeMember = vi.fn().mockResolvedValue(undefined);
  const api = { patchNumbers, removeMember, ...over } as unknown as PartyClient['api'];
  const client = { db: {}, uid: 'dm-1', api } as unknown as PartyClient;
  const seats = [
    { id: 'c1', member },
    { id: 'c2', member: boris },
  ];
  const view = render(<DmControls partyId="p1" characterId="c1" member={member} client={client} seats={seats} />);
  return { ...view, patchNumbers, removeMember, client, seats };
};

afterEach(cleanup);

describe('DmControls', () => {
  it('damage takes temp HP first and writes only HP, as the DM', () => {
    const { patchNumbers } = setup();
    expect(screen.getByRole('group', { name: 'HP of Mira' })).toBeTruthy();
    fireEvent.input(screen.getByLabelText('Amount of HP'), { target: { value: '8' } });
    fireEvent.click(screen.getByRole('button', { name: 'Damage' }));
    expect(patchNumbers).toHaveBeenCalledWith({}, 'dm-1', 'p1', 'c1', [{ path: ['hp'], set: { current: 21, max: 31, temp: 0 } }]);
    expect(screen.getAllByRole('status')[0].textContent).toContain('Took 8 damage (5 from temporary HP). 21/31 HP.');
  });

  it('healing stops at the max', () => {
    const { patchNumbers } = setup();
    fireEvent.input(screen.getByLabelText('Amount of HP'), { target: { value: '50' } });
    fireEvent.click(screen.getByRole('button', { name: 'Heal' }));
    expect(patchNumbers).toHaveBeenCalledWith({}, 'dm-1', 'p1', 'c1', [{ path: ['hp'], set: { current: 31, max: 31, temp: 5 } }]);
  });

  it('adds and removes conditions (one at a time, so a player change to another one stays)', () => {
    const { patchNumbers } = setup();
    const poisoned = screen.getByRole('button', { name: /Poisoned/ });
    expect(poisoned.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(poisoned);
    expect(patchNumbers).toHaveBeenLastCalledWith({}, 'dm-1', 'p1', 'c1', [{ path: ['conditions'], add: ['poisoned'] }]);
    expect(screen.getByRole('button', { name: /Poisoned/ }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: /Poisoned/ }));
    expect(patchNumbers).toHaveBeenLastCalledWith({}, 'dm-1', 'p1', 'c1', [{ path: ['conditions'], remove: ['poisoned'] }]);
  });

  it('Exhaustion goes up and down within 0–6; quick taps build on each other', () => {
    const { patchNumbers } = setup();
    const more = screen.getByRole('button', { name: 'Exhaustion: one level more' });
    expect((screen.getByRole('button', { name: 'Exhaustion: one level less' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(more);
    fireEvent.click(more);
    expect(patchNumbers).toHaveBeenLastCalledWith({}, 'dm-1', 'p1', 'c1', [{ path: ['exhaustion'], set: 2 }]);
    expect(screen.getByText('Level 2 of 6')).toBeTruthy();
  });

  it('spell slots and uses: Use and Give back, capped by the class table', () => {
    const { patchNumbers } = setup();
    const slots = screen.getByRole('group', { name: 'Spell slots' });
    fireEvent.click(within(slots).getByRole('button', { name: 'Use a level 3 slot (2 of 2 left)' }));
    expect(patchNumbers).toHaveBeenLastCalledWith({}, 'dm-1', 'p1', 'c1', [{ path: ['slotsSpent', '3'], set: 1 }]);
    fireEvent.click(within(slots).getByRole('button', { name: 'Use a level 3 slot (1 of 2 left)' }));
    const none = within(slots).getByRole('button', { name: 'Use a level 3 slot (0 of 2 left)' }) as HTMLButtonElement;
    expect(none.disabled).toBe(true);
    fireEvent.click(within(slots).getByRole('button', { name: 'Give back a level 3 slot (0 of 2 left)' }));
    expect(patchNumbers).toHaveBeenLastCalledWith({}, 'dm-1', 'p1', 'c1', [{ path: ['slotsSpent', '3'], set: 1 }]);

    const uses = screen.getByRole('group', { name: 'Uses' });
    fireEvent.click(within(uses).getByRole('button', { name: 'Use one of Wild Shape (2 of 2 left)' }));
    expect(patchNumbers).toHaveBeenLastCalledWith({}, 'dm-1', 'p1', 'c1', [{ path: ['resourcesSpent', 'feature-druid-wild-shape'], set: 1 }]);
  });

  it('a refused write says so', async () => {
    setup({ patchNumbers: vi.fn().mockRejectedValue(new Error('Missing or insufficient permissions.')) });
    fireEvent.click(screen.getByRole('button', { name: /Prone/ }));
    await waitFor(() => expect(screen.getByText(/Not saved: Missing or insufficient permissions/)).toBeTruthy());
  });

  it('Remove asks first (Cancel focused), then deletes the card and takes the phone off the party', async () => {
    const { removeMember } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Mira from the party' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Remove Mira?' });
    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(removeMember).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Remove Mira from the party' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, remove' }));
    await waitFor(() => expect(removeMember).toHaveBeenCalledWith({}, 'p1', 'c1', 'u1'));
  });

  it("keeps the phone in the party when it has another character there", async () => {
    const twin = { ...boris, ownerUid: 'u1' };
    const removeMember = vi.fn().mockResolvedValue(undefined);
    const client = { db: {}, uid: 'dm-1', api: { removeMember, patchNumbers: vi.fn() } } as unknown as PartyClient;
    render(<DmControls partyId="p1" characterId="c1" member={mira} client={client} seats={[{ id: 'c1', member: mira }, { id: 'c2', member: twin }]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Mira from the party' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, remove' }));
    await waitFor(() => expect(removeMember).toHaveBeenCalledWith({}, 'p1', 'c1', undefined));
  });

  it('a failed removal shows why and keeps the dialog', async () => {
    setup({ removeMember: vi.fn().mockRejectedValue(Object.assign(new Error('x'), { code: 'permission-denied' })) });
    fireEvent.click(screen.getByRole('button', { name: 'Remove Mira from the party' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, remove' }));
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'Only a DM of this party can do that.');
    expect(screen.getByRole('alertdialog')).toBeTruthy();
  });
});
