import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { useState } from 'preact/hooks';
import { Inventory } from './Inventory.tsx';
import type { InventoryItem } from './schema.ts';
import { addCharacter, closeCharacterDb, getCharacter } from './store.ts';
import { fullRecord } from './testRecord.ts';

afterEach(async () => {
  cleanup();
  await closeCharacterDb();
  globalThis.indexedDB = new IDBFactory();
});

let seq = 0;
function Harness({ initial }: { initial: InventoryItem[] }) {
  const [items, setItems] = useState(initial);
  return <Inventory characterId="id-mira" items={items} onChange={setItems} newId={() => `new-${++seq}`} />;
}

async function setup(initial: InventoryItem[] = []) {
  await addCharacter({ ...fullRecord(), inventory: initial });
  render(<Harness initial={initial} />);
}

const stored = async () => (await getCharacter('id-mira'))!.inventory;
const type = (label: RegExp, value: string) => fireEvent.input(screen.getByLabelText(label), { target: { value } });

describe('Inventory tab', () => {
  it('empty state, then add an item that is saved', async () => {
    await setup();
    expect(screen.getByText('No items yet')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Add item/ }));
    const form = screen.getByRole('form', { name: 'New item' });
    expect(document.activeElement).toBe(screen.getByLabelText('Name'));
    // Name is required.
    fireEvent.submit(form);
    expect(screen.getByRole('alert').textContent).toMatch(/Type a name/);
    type(/^Name/, '  Rope (50 ft) ');
    type(/^Quantity/, '2');
    type(/^Notes/, 'hemp');
    fireEvent.click(within(form).getByLabelText(/Equipped/));
    fireEvent.submit(form);
    const item = screen.getByRole('article', { name: 'Rope (50 ft)' });
    expect(within(item).getByText('Equipped', { selector: '.inv-badge' })).toBeTruthy();
    expect(within(item).getByText('hemp')).toBeTruthy();
    expect(screen.queryByText('No items yet')).toBeNull();
    await waitFor(async () =>
      expect(await stored()).toEqual([{ id: 'new-1', name: 'Rope (50 ft)', quantity: 2, notes: 'hemp', equipped: true }]),
    );
  });

  it('quantity +/- buttons, never below 0 (item kept, greyed)', async () => {
    await setup([{ id: 'p', name: 'Potion', quantity: 1, notes: '', equipped: false }]);
    const item = screen.getByRole('article', { name: 'Potion' });
    fireEvent.click(screen.getByRole('button', { name: 'One more Potion' }));
    expect(within(item).getByText('2')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'One less Potion' }));
    fireEvent.click(screen.getByRole('button', { name: 'One less Potion' }));
    expect(within(item).getByText('0')).toBeTruthy();
    expect(item.classList.contains('is-empty')).toBe(true);
    expect((screen.getByRole('button', { name: 'One less Potion' }) as HTMLButtonElement).disabled).toBe(true);
    await waitFor(async () => expect((await stored())[0].quantity).toBe(0));
  });

  it('Equipped toggle', async () => {
    await setup([{ id: 'p', name: 'Shield', quantity: 1, notes: '', equipped: false }]);
    const btn = screen.getByRole('button', { name: /Equipped: Shield/ });
    expect(btn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-pressed')).toBe('true');
    await waitFor(async () => expect((await stored())[0].equipped).toBe(true));
  });

  it('edit an item; Cancel changes nothing', async () => {
    await setup([{ id: 'r', name: 'Rope', quantity: 1, notes: '', equipped: false }]);
    fireEvent.click(screen.getByRole('button', { name: 'Edit Rope' }));
    type(/^Name/, 'Changed');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('article', { name: 'Rope' })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Edit Rope' }));

    fireEvent.click(screen.getByRole('button', { name: 'Edit Rope' }));
    const form = screen.getByRole('form', { name: 'Edit Rope' });
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Rope');
    type(/^Name/, 'Silk Rope');
    fireEvent.click(within(form).getByRole('button', { name: 'One more' }));
    type(/^Notes/, '50 ft');
    fireEvent.submit(form);
    const item = screen.getByRole('article', { name: 'Silk Rope' });
    expect(within(item).getByText('2')).toBeTruthy();
    await waitFor(async () => expect(await stored()).toEqual([{ id: 'r', name: 'Silk Rope', quantity: 2, notes: '50 ft', equipped: false }]));
  });

  it('delete asks first', async () => {
    await setup([
      { id: 'r', name: 'Rope', quantity: 1, notes: '', equipped: false },
      { id: 't', name: 'Torch', quantity: 5, notes: '', equipped: false },
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Delete Rope' }));
    const confirm = screen.getByRole('group', { name: 'Delete Rope?' });
    expect(document.activeElement?.textContent).toBe('Keep it');
    fireEvent.click(within(confirm).getByRole('button', { name: 'Keep it' }));
    expect(screen.getByRole('article', { name: 'Rope' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Delete Rope' }));
    fireEvent.click(within(screen.getByRole('group', { name: 'Delete Rope?' })).getByRole('button', { name: 'Delete' }));
    expect(screen.queryByRole('article', { name: 'Rope' })).toBeNull();
    await waitFor(async () => expect((await stored()).map((i) => i.id)).toEqual(['t']));
  });
});
