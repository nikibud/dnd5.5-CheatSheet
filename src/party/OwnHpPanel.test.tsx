// #35 (PR 45): the player changes their own HP from the party table.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { IDBFactory } from 'fake-indexeddb';
import { addCharacter, closeCharacterDb, getCharacter } from '../character/store';
import { fullRecord } from '../character/testRecord';
import { readHealth } from '../character/hp';
import { lockCharacter, markUnlocked } from '../character/lock';
import type { PartyClient } from './index';
import { numbersFromRecord } from './fromRecord';
import { OwnHpPanel } from './OwnHpPanel';
import type { MemberDoc } from './model';

const rec = fullRecord();
const health = { ...readHealth(rec), maxHp: 31, hp: 24, tempHp: 5 };
const numbers = numbersFromRecord({ ...rec, health });
const member: MemberDoc = { ...numbers, name: rec.name, speciesId: 'elf', classId: 'druid', subclassId: null, level: 3, ownerUid: 'u1', updatedAt: null, updatedBy: 'u1' };
const seat = { id: rec.id, member };

let patch: ReturnType<typeof vi.fn>;
const client = () => ({ db: {}, uid: 'u1', api: { patchNumbers: patch } }) as unknown as PartyClient;

beforeEach(async () => {
  patch = vi.fn().mockResolvedValue(undefined);
  await addCharacter({ ...rec, health, party: { partyId: 'p1', name: 'Friday', joinedAt: '2026-12-20T10:00:00.000Z', synced: numbers } });
});
afterEach(async () => {
  cleanup();
  lockCharacter(rec.id);
  await closeCharacterDb();
  globalThis.indexedDB = new IDBFactory();
});

describe('OwnHpPanel', () => {
  it('unlocked: Damage takes temp HP first, writes the card and saves on the phone', async () => {
    markUnlocked(rec.id);
    render(<OwnHpPanel seat={seat} partyId="p1" client={client()} />);
    fireEvent.input(await screen.findByLabelText('Amount of HP'), { target: { value: '8' } });
    fireEvent.click(screen.getByRole('button', { name: 'Damage' }));
    expect(screen.getByRole('status').textContent).toContain('Took 8 damage (5 from temporary HP). 21/31 HP.');
    expect(patch).toHaveBeenCalledWith({}, 'u1', 'p1', rec.id, [{ path: ['hp'], set: { current: 21, max: 31, temp: 0 } }]);
    await waitFor(async () => expect(readHealth((await getCharacter(rec.id))!).hp).toBe(21));
  });

  it('quick taps build on each other before the table catches up; Undo goes back', async () => {
    markUnlocked(rec.id);
    render(<OwnHpPanel seat={seat} partyId="p1" client={client()} />);
    const box = await screen.findByLabelText('Amount of HP');
    fireEvent.input(box, { target: { value: '30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Heal' }));
    expect(screen.getByRole('status').textContent).toContain('Healed 7. 31/31 HP.');
    fireEvent.input(box, { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Heal' }));
    expect(screen.getByRole('status').textContent).toContain('Already at full HP.');
    fireEvent.input(box, { target: { value: '9' } });
    fireEvent.click(screen.getByRole('button', { name: 'Temp HP' }));
    expect(patch).toHaveBeenLastCalledWith({}, 'u1', 'p1', rec.id, [{ path: ['hp'], set: { current: 31, max: 31, temp: 9 } }]);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(patch).toHaveBeenLastCalledWith({}, 'u1', 'p1', rec.id, [{ path: ['hp'], set: { current: 31, max: 31, temp: 5 } }]);
  });

  it('at 0 HP: death save pips', async () => {
    markUnlocked(rec.id);
    const down = { ...seat, member: { ...member, hp: { current: 0, max: 31, temp: 0 } } };
    render(<OwnHpPanel seat={down} partyId="p1" client={client()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Success 1' }));
    expect(patch).toHaveBeenCalledWith({}, 'u1', 'p1', rec.id, [{ path: ['deathSaves'], set: { successes: 1, failures: 0 } }]);
  });

  it('a refused write says so', async () => {
    markUnlocked(rec.id);
    patch = vi.fn().mockRejectedValue(new Error('Missing or insufficient permissions.'));
    render(<OwnHpPanel seat={seat} partyId="p1" client={client()} />);
    fireEvent.input(await screen.findByLabelText('Amount of HP'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Damage' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/Not saved: Missing or insufficient permissions/));
  });

  it('locked (PIN not entered this session): no controls, unlock on the page', async () => {
    render(<OwnHpPanel seat={seat} partyId="p1" client={client()} />);
    const link = await screen.findByRole('link', { name: 'Unlock Mira Thornbloom on its page to change HP' });
    expect(link.getAttribute('href')).toBe(`#/character/${rec.id}`);
    expect(link.textContent).toBe('Unlock on its page to change HP');
    expect(screen.queryByRole('button', { name: 'Damage' })).toBeNull();
  });

  it('not on this phone (or no longer linked to this party): no controls', async () => {
    markUnlocked('other');
    render(<OwnHpPanel seat={{ ...seat, id: 'other' }} partyId="p1" client={client()} />);
    expect(await screen.findByText(/Not on this phone/)).toBeTruthy();
    cleanup();
    markUnlocked(rec.id);
    render(<OwnHpPanel seat={seat} partyId="p2" client={client()} />);
    expect(await screen.findByText(/Not on this phone/)).toBeTruthy();
  });
});
