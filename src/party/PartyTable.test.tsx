import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';

vi.mock('../character/useRulesData', async () => {
  const { data } = await import('../character/testData');
  return { useRulesData: () => ({ status: 'ready', value: data }) };
});

import { PartyTable } from './PartyTable';
import { EMPTY_NUMBERS, type MemberDoc } from './model';
import type { Seat } from './tableModel';

const member = (name: string, over: Partial<MemberDoc> = {}): MemberDoc => ({
  ...EMPTY_NUMBERS,
  hp: { current: 24, max: 31, temp: 0 },
  name,
  speciesId: 'dwarf',
  classId: 'fighter',
  subclassId: null,
  level: 3,
  ownerUid: `uid-${name}`,
  updatedAt: null,
  updatedBy: '',
  ...over,
});
const NAMES = ['Boris', 'Mira', 'Kael', 'Sera', 'Tok', 'Elowen', 'Grum', 'Ys'];
const seats = (n: number): Seat[] => NAMES.slice(0, n).map((name, i) => ({ id: `c${i}`, member: member(name) }));

afterEach(cleanup);

describe('PartyTable', () => {
  it('deals one card per character (up to 8), each with name, HP and condition icons only', () => {
    const list = seats(8);
    list[1] = { id: 'c1', member: member('Mira', { conditions: ['poisoned', 'prone'], hp: { current: 24, max: 31, temp: 5 }, slotsSpent: { '1': 2 }, resourcesSpent: { x: 1 } }) };
    render(<PartyTable seats={list} uid="me" />);
    const cards = screen.getAllByRole('button', { name: /level 3/ });
    expect(cards).toHaveLength(8);
    expect(screen.getByRole('list', { name: '8 of 8 characters at the table' })).toBeTruthy();
    const mira = screen.getByRole('button', { name: /^Mira/ });
    expect(mira.getAttribute('aria-label')).toBe('Mira, Fighter level 3, 24 of 31 HP, 5 temporary, Poisoned, Prone');
    expect(mira.textContent).toContain('24');
    expect(mira.textContent).toContain('/ 31');
    expect(mira.textContent).toContain('+5');
    expect(mira.textContent).toContain('🤢');
    expect(mira.textContent).not.toMatch(/slot|use/i);
    expect(mira.querySelector('.ptable-bar-fill')?.getAttribute('style')).toMatch(/width: 77%/);
  });

  it('shows at most 4 condition icons, then +N, and Exhaustion with its level', () => {
    const conditions = ['blinded', 'charmed', 'deafened', 'frightened', 'grappled', 'prone'];
    render(<PartyTable seats={[{ id: 'c0', member: member('Boris', { conditions, exhaustion: 2 }) }]} uid="me" />);
    const card = screen.getByRole('button', { name: /^Boris/ });
    expect(card.querySelectorAll('.ptable-conds > span[title]')).toHaveLength(5); // 4 + exhaustion
    expect(card.textContent).toContain('+2');
    expect(card.textContent).toContain('🥱2');
  });

  it('a character at 0 HP is tilted and greyed, with death saves on the card', () => {
    const down = member('Boris', { hp: { current: 0, max: 31, temp: 0 }, deathSaves: { successes: 1, failures: 2 } });
    render(<PartyTable seats={[{ id: 'c0', member: down }, ...seats(3).slice(1)]} uid="me" />);
    const card = screen.getByRole('button', { name: /^Boris/ });
    expect(card.className).toContain('ptable-card--down');
    expect(card.className).toContain('ptable-card--dying');
    expect(card.textContent).toContain('Dying');
    expect(card.querySelectorAll('.ptable-saves-row--successes .ptable-pip--on')).toHaveLength(1);
    expect(card.querySelectorAll('.ptable-saves-row--failures .ptable-pip--on')).toHaveLength(2);
    expect(card.getAttribute('aria-label')).toMatch(/Dying, death saves 1 successes, 2 failures/);
    expect(screen.getByRole('button', { name: /^Mira/ }).className).not.toContain('down');
  });

  it('8 HP or less: the low look from #30', () => {
    render(<PartyTable seats={[{ id: 'c0', member: member('Boris', { hp: { current: 8, max: 31, temp: 0 } }) }]} uid="me" />);
    expect(screen.getByRole('button', { name: /^Boris/ }).className).toContain('ptable-card--low');
  });

  it('nobody yet: an empty table with a hint', () => {
    render(<PartyTable seats={[]} uid="me" />);
    expect(screen.getByText(/Nobody has joined yet/)).toBeTruthy();
  });

  it('tapping a card opens all its details; closing returns to the table and the card', async () => {
    const m = member('Mira', {
      classId: 'wizard',
      subclassId: 'evoker',
      level: 3,
      hp: { current: 0, max: 18, temp: 3 },
      deathSaves: { successes: 2, failures: 1 },
      conditions: ['poisoned'],
      exhaustion: 1,
      slotsSpent: { '1': 3 },
      resourcesSpent: { 'feature-druid-wild-shape': 1 },
    });
    render(<PartyTable seats={[{ id: 'c0', member: m }]} uid="me" />);
    const card = screen.getByRole('button', { name: /^Mira/ });
    fireEvent.click(card);
    const sheet = screen.getByRole('dialog', { name: /Mira/ });
    const t = sheet.textContent!;
    expect(t).toContain('Wizard 3');
    expect(t).toContain('Dwarf');
    expect(t).toContain('0 of 18');
    expect(within(sheet).getByText('Temp HP').nextElementSibling?.textContent).toBe('3');
    expect(within(sheet).getByRole('img', { name: 'Successes: 2 of 3' })).toBeTruthy();
    expect(within(sheet).getByRole('img', { name: 'Failures: 1 of 3' })).toBeTruthy();
    expect(t).toContain('Poisoned');
    expect(t).toContain('Disadvantage on attack rolls');
    expect(t).toContain('Exhaustion 1 of 6');
    expect(within(sheet).getByText('Level 1').nextElementSibling?.textContent).toBe('1 of 4 left');
    expect(within(sheet).getByText('Level 2').nextElementSibling?.textContent).toBe('2 of 2 left');
    expect(within(sheet).getByText('Wild Shape').nextElementSibling?.textContent).toBe('1 used');
    expect(within(sheet).queryByText('DM tools')).toBeNull();

    fireEvent.click(within(sheet).getByRole('button', { name: 'Close details' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(card));
  });

  it('Esc (the dialog\'s cancel) and a tap on the backdrop close it too', () => {
    render(<PartyTable seats={seats(2)} uid="me" />);
    fireEvent.click(screen.getByRole('button', { name: /^Boris/ }));
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Mira/ }));
    const d = screen.getByRole('dialog');
    d.getBoundingClientRect = () => ({ left: 0, right: 300, top: 400, bottom: 800 }) as DOMRect;
    fireEvent.click(d, { clientX: 150, clientY: 500 }); // inside: stays open
    expect(screen.queryByRole('dialog')).toBeTruthy();
    fireEvent.click(d, { clientX: 150, clientY: 100 }); // on the backdrop
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('only gets DM tools when the screen passes them (DMs only)', () => {
    const renderDm = vi.fn((s: Seat) => <section aria-label="DM tools">{s.member.name}</section>);
    const { rerender } = render(<PartyTable seats={seats(2)} uid="me" renderDm={renderDm} />);
    fireEvent.click(screen.getByRole('button', { name: /^Mira/ }));
    expect(screen.getByRole('region', { name: 'DM tools' }).textContent).toBe('Mira');
    rerender(<PartyTable seats={seats(2)} uid="me" />);
    expect(screen.queryByRole('region', { name: 'DM tools' })).toBeNull();
  });

  it('your own card says "you" and its details link to your character page', () => {
    render(<PartyTable seats={seats(2)} uid="uid-Mira" />);
    const mine = screen.getByRole('button', { name: /^Mira \(you\)/ });
    expect(mine.textContent).toContain('you');
    fireEvent.click(mine);
    expect(screen.getByRole('link', { name: 'Open my character' }).getAttribute('href')).toBe('#/character/c1');
    fireEvent.click(screen.getByRole('button', { name: 'Close details' }));
    fireEvent.click(screen.getByRole('button', { name: /^Boris/ }));
    expect(screen.queryByRole('link', { name: 'Open my character' })).toBeNull();
  });

  it('a player sees their own card first, on its own row and larger; the DM sees the table order', () => {
    render(<PartyTable seats={seats(4)} uid="uid-Kael" />);
    const cards = screen.getAllByRole('button', { name: /level 3/ });
    expect(cards[0].getAttribute('aria-label')).toMatch(/^Kael/);
    expect(cards[0].classList.contains('ptable-card--mine')).toBe(true);
    expect(cards[0].closest('li')?.classList.contains('ptable-seat--mine')).toBe(true);
    expect(cards.slice(1).map((c) => c.getAttribute('aria-label')?.split(',')[0])).toEqual(['Boris', 'Mira', 'Sera']);
    expect(cards.slice(1).some((c) => c.classList.contains('ptable-card--mine'))).toBe(false);
    cleanup();
    render(<PartyTable seats={seats(4)} uid="dm-uid" />);
    const dm = screen.getAllByRole('button', { name: /level 3/ });
    expect(dm.map((c) => c.getAttribute('aria-label')?.split(',')[0])).toEqual(['Boris', 'Mira', 'Kael', 'Sera']);
    expect(document.querySelector('.ptable-card--mine')).toBeNull();
  });

  it('open details update live, and say so when the character leaves', () => {
    const { rerender } = render(<PartyTable seats={seats(2)} uid="me" />);
    fireEvent.click(screen.getByRole('button', { name: /^Mira/ }));
    rerender(<PartyTable seats={[seats(2)[0], { id: 'c1', member: member('Mira', { hp: { current: 5, max: 31, temp: 0 } }) }]} uid="me" />);
    expect(screen.getByRole('dialog').textContent).toContain('5 of 31');
    act(() => rerender(<PartyTable seats={seats(1)} uid="me" />));
    expect(screen.getByRole('dialog').textContent).toContain('Mira has left the table.');
  });

  it('in a fight (#38) each card shows its number, and the current one glows and says whose turn it is', () => {
    const fight = { round: 1, order: [{ id: 'c1', position: 1 }, { id: 'c0', position: 2 }], currentIndex: 0, turn: 0 };
    render(<PartyTable seats={seats(2)} uid="me" fight={fight} />);
    const mira = screen.getByRole('button', { name: /^Mira, Mira’s turn/ });
    expect(mira.className).toContain('ptable-card--turn');
    expect(mira.textContent).toContain('Mira’s turn');
    expect(mira.querySelector('.ptable-turn-no')?.textContent).toBe('1');
    expect(screen.getByRole('button', { name: /^Boris/ }).className).not.toContain('turn');
  });
});

describe('PartyTable: own HP controls (PR 45)', () => {
  it("renderMine puts the controls on the player's own card, outside its details button; the details point there", async () => {
    const renderMine = vi.fn(() => <button type="button">Damage</button>);
    render(<PartyTable seats={seats(3)} uid="uid-Mira" renderMine={renderMine} />);
    const open = screen.getByRole('button', { name: /^Mira \(you\)/ });
    const card = open.closest('.ptable-card')!;
    expect(card.tagName).toBe('DIV');
    expect(card.classList.contains('ptable-card--mine')).toBe(true);
    expect(card.classList.contains('ptable-card--controls')).toBe(true);
    const dmg = within(card as HTMLElement).getByRole('button', { name: 'Damage' });
    expect(open.contains(dmg)).toBe(false);
    expect(renderMine).toHaveBeenCalledWith(expect.objectContaining({ id: 'c1' }));
    // other cards stay plain buttons, without controls
    const boris = screen.getByRole('button', { name: /^Boris/ });
    expect(boris.classList.contains('ptable-card')).toBe(true);
    expect(within(boris).queryByRole('button')).toBeNull();
    // details: no second set of controls, a pointer to the card instead; focus back on the card
    fireEvent.click(open);
    const sheet = screen.getByRole('dialog');
    expect(within(sheet).queryByRole('button', { name: 'Damage' })).toBeNull();
    expect(within(sheet).getByText(/Change your HP on your card at the table/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close details' }));
    await waitFor(() => expect(document.activeElement).toBe(open));
  });
});

describe('PartyTable in a fight: the DM spot (#38)', () => {
  it('is a card of its own with its number, and glows on the DM’s turn', () => {
    const fight = { round: 2, order: [{ id: 'c0', position: 1 }, { id: 'dm', position: 2 }], currentIndex: 1, turn: 3 };
    render(<PartyTable seats={seats(1)} uid="me" fight={fight} />);
    const dm = screen.getByRole('group', { name: /^DM, monsters and NPCs/ });
    expect(dm.getAttribute('aria-label')).toBe('DM, monsters and NPCs, DM’s turn, number 2 in the turn order');
    expect(dm.className).toContain('ptable-card--turn');
    expect(dm.querySelector('.ptable-turn-no')?.textContent).toBe('2');
    expect(screen.getByRole('button', { name: /^Boris/ }).className).not.toContain('ptable-card--turn');
  });
  it('no DM card outside a fight', () => {
    render(<PartyTable seats={seats(1)} uid="me" fight={null} />);
    expect(screen.queryByRole('group', { name: /^DM/ })).toBeNull();
  });
});
