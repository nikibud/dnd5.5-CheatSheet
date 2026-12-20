// #38 (F9): the fight bar above the table, the order dialog and the turn notice on the character page.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import { FightBar } from './FightBar';
import { TurnNotice } from './TurnNotice';
import { DM_SPOT, EMPTY_NUMBERS, newFight, type Fight, type MemberDoc } from './model';
import type { PartyClient } from './index';
import type { Seat } from './tableModel';

const member = (name: string, ownerUid: string): MemberDoc => ({
  ...EMPTY_NUMBERS,
  hp: { current: 20, max: 20, temp: 0 },
  name,
  speciesId: 'dwarf',
  classId: 'fighter',
  subclassId: null,
  level: 3,
  ownerUid,
  updatedAt: null,
  updatedBy: '',
});
const seats: Seat[] = [
  { id: 'c1', member: member('Boris', 'u1') },
  { id: 'c2', member: member('Mira', 'u2') },
];
// Mira (u2) first, then the DM, then Boris (u1).
const fight: Fight = newFight([
  { id: 'c2', position: 1 },
  { id: DM_SPOT, position: 2 },
  { id: 'c1', position: 3 },
]);

function setup(props: { uid: string; isDm: boolean; fight: Fight | null }, over: Partial<PartyClient['api']> = {}) {
  const api = {
    startFight: vi.fn().mockResolvedValue(undefined),
    nextTurn: vi.fn().mockResolvedValue(undefined),
    reorder: vi.fn().mockResolvedValue(undefined),
    endFight: vi.fn().mockResolvedValue(undefined),
    ...over,
  };
  const client = { db: {}, uid: props.uid, api } as unknown as PartyClient;
  const view = render(<FightBar fight={props.fight} seats={seats} uid={props.uid} isDm={props.isDm} partyId="p1" client={client} />);
  return { ...view, api };
}

afterEach(cleanup);

describe('FightBar', () => {
  it('only the DM sees Start fight', () => {
    setup({ uid: 'u1', isDm: false, fight: null });
    expect(screen.queryByRole('button', { name: /Start fight/ })).toBeNull();
    cleanup();
    setup({ uid: 'dm', isDm: true, fight: null });
    expect(screen.getByRole('button', { name: /Start fight/ })).toBeTruthy();
  });

  it('Start fight: everyone plus the DM spot; no start until all have different numbers', () => {
    const { api } = setup({ uid: 'dm', isDm: true, fight: null });
    fireEvent.click(screen.getByRole('button', { name: /Start fight/ }));
    const dialog = screen.getByRole('dialog', { name: 'Start fight' });
    const boxes = within(dialog).getAllByRole('textbox');
    expect(boxes).toHaveLength(3);
    expect(within(dialog).getByLabelText('Boris')).toBeTruthy();
    expect(within(dialog).getByLabelText(/^DM/)).toBeTruthy();
    const start = within(dialog).getByRole('button', { name: 'Start fight' }) as HTMLButtonElement;
    expect(start.disabled).toBe(true);
    expect(dialog.textContent).toContain('Give everyone a number');
    fireEvent.input(within(dialog).getByLabelText('Boris'), { target: { value: '2' } });
    fireEvent.input(within(dialog).getByLabelText('Mira'), { target: { value: '2' } });
    fireEvent.input(within(dialog).getByLabelText(/^DM/), { target: { value: '1' } });
    expect(start.disabled).toBe(true);
    expect(within(dialog).getByRole('alert').textContent).toBe('Two have number 2. Give each a different number.');
    expect(within(dialog).getByLabelText('Boris').getAttribute('aria-invalid')).toBe('true');
    expect(within(dialog).getByLabelText(/^DM/).getAttribute('aria-invalid')).toBeNull();
    fireEvent.input(within(dialog).getByLabelText('Mira'), { target: { value: '3' } });
    expect(start.disabled).toBe(false);
    fireEvent.click(start);
    expect(api.startFight).toHaveBeenCalledWith({}, 'p1', [
      { id: 'c1', position: 2 },
      { id: 'c2', position: 3 },
      { id: DM_SPOT, position: 1 },
    ]);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('every phone shows the round, whose turn it is and the order', () => {
    setup({ uid: 'u1', isDm: false, fight });
    expect(screen.getByText('Round 1')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Mira’s turn');
    const order = within(screen.getByRole('list', { name: 'Turn order' })).getAllByRole('listitem');
    expect(order.map((li) => li.textContent)).toEqual(['1Mira', '2DM', '3Boris']);
    expect(order[0].getAttribute('aria-current')).toBe('step');
    // not Boris's turn: no End my turn, and no DM buttons
    expect(screen.queryByRole('button', { name: 'End my turn' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Next turn' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'End fight' })).toBeNull();
  });

  it('the player whose turn it is sees End my turn; it moves on like Next turn', () => {
    const { api } = setup({ uid: 'u2', isDm: false, fight });
    expect(screen.getByRole('status').textContent).toBe('Your turn');
    fireEvent.click(screen.getByRole('button', { name: 'End my turn' }));
    expect(api.nextTurn).toHaveBeenCalledWith({}, 'p1', fight);
  });

  it('a refused turn change (someone else was first) says nothing', async () => {
    const nextTurn = vi.fn().mockRejectedValue(Object.assign(new Error('x'), { code: 'permission-denied' }));
    setup({ uid: 'dm', isDm: true, fight }, { nextTurn });
    fireEvent.click(screen.getByRole('button', { name: 'Next turn' }));
    await Promise.resolve();
    await Promise.resolve();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('DM: Next turn, Change order (filled in) and End fight after a confirmation', () => {
    const { api } = setup({ uid: 'dm', isDm: true, fight });
    fireEvent.click(screen.getByRole('button', { name: 'Next turn' }));
    expect(api.nextTurn).toHaveBeenCalledWith({}, 'p1', fight);
    fireEvent.click(screen.getByRole('button', { name: 'Change order' }));
    const dialog = screen.getByRole('dialog', { name: 'Change order' });
    expect((within(dialog).getByLabelText('Mira') as HTMLInputElement).value).toBe('1');
    expect((within(dialog).getByLabelText('Boris') as HTMLInputElement).value).toBe('3');
    fireEvent.input(within(dialog).getByLabelText('Boris'), { target: { value: '0' } });
    expect(within(dialog).getByRole('alert').textContent).toMatch(/1 up/);
    fireEvent.input(within(dialog).getByLabelText('Boris'), { target: { value: '4' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save order' }));
    expect(api.reorder).toHaveBeenCalledWith({}, 'p1', fight, expect.arrayContaining([{ id: 'c1', position: 4 }]));
    fireEvent.click(screen.getByRole('button', { name: 'End fight' }));
    expect(api.endFight).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, end fight' }));
    expect(api.endFight).toHaveBeenCalledWith({}, 'p1');
  });
});

describe('TurnNotice (character page)', () => {
  it('nothing outside a fight', () => {
    const { container } = render(<TurnNotice fight={null} characterId="c1" onEndTurn={() => undefined} />);
    expect(container.textContent).toBe('');
  });
  it('says the round and the number; on the own turn: Your turn! and End my turn', () => {
    const onEndTurn = vi.fn();
    render(<TurnNotice fight={fight} characterId="c1" onEndTurn={onEndTurn} />);
    expect(screen.getByText(/Round 1/).textContent).toContain('you’re number 3');
    expect(screen.getByRole('status').textContent).toBe('Number 1 is playing.');
    expect(screen.queryByRole('button', { name: 'End my turn' })).toBeNull();
    cleanup();
    render(<TurnNotice fight={fight} characterId="c2" onEndTurn={onEndTurn} />);
    expect(screen.getByRole('status').textContent).toBe('Your turn!');
    fireEvent.click(screen.getByRole('button', { name: 'End my turn' }));
    expect(onEndTurn).toHaveBeenCalledWith(fight);
  });
});
