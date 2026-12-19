import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, describe, expect, it } from 'vitest';
import {
  EMPTY_DRAFT,
  MAX_ITEM_NAME,
  MAX_QUANTITY,
  addItem,
  changeQuantity,
  cleanItemName,
  draftOf,
  draftProblems,
  inventorySummary,
  itemFromDraft,
  parseQuantity,
  removeItem,
  replaceItem,
  toggleEquipped,
} from './inventory.ts';
import type { InventoryItem } from './schema.ts';
import { addCharacter, closeCharacterDb, getCharacter, saveImportedCharacter, updateInventory } from './store.ts';
import { exportJson, parseExport } from './exportImport.ts';
import { fullRecord } from './testRecord.ts';

afterEach(async () => {
  await closeCharacterDb();
  globalThis.indexedDB = new IDBFactory();
});

const rope: InventoryItem = { id: 'a', name: 'Rope', quantity: 1, notes: '', equipped: false };
const potion: InventoryItem = { id: 'b', name: 'Potion of Healing', quantity: 2, notes: '2d4+2', equipped: false };

describe('inventory helpers', () => {
  it('validates the form: name required and ≤80, quantity a whole number 0–9999', () => {
    expect(draftProblems({ ...EMPTY_DRAFT, name: 'Rope' })).toEqual({});
    expect(draftProblems(EMPTY_DRAFT).name).toMatch(/Type a name/);
    expect(draftProblems({ ...EMPTY_DRAFT, name: '   ' }).name).toMatch(/Type a name/);
    expect(draftProblems({ ...EMPTY_DRAFT, name: 'x'.repeat(MAX_ITEM_NAME) }).name).toBeUndefined();
    expect(draftProblems({ ...EMPTY_DRAFT, name: 'x'.repeat(MAX_ITEM_NAME + 1) }).name).toMatch(/80/);
    for (const q of ['', '-1', '1.5', 'abc', String(MAX_QUANTITY + 1)])
      expect(draftProblems({ ...EMPTY_DRAFT, name: 'R', quantity: q }).quantity, q).toBeDefined();
    expect(parseQuantity(' 0 ')).toBe(0);
    expect(parseQuantity('20')).toBe(20);
    expect(draftProblems({ ...EMPTY_DRAFT, name: 'R', notes: 'x'.repeat(2001) }).notes).toBeDefined();
  });

  it('builds a tidy item from the form and back', () => {
    const it = itemFromDraft({ name: '  Rope   (50 ft) ', quantity: '03', notes: 'hemp\nknotted\n\n', equipped: true }, 'id1');
    expect(it).toEqual({ id: 'id1', name: 'Rope (50 ft)', quantity: 3, notes: 'hemp\nknotted', equipped: true });
    expect(draftOf(it)).toEqual({ name: 'Rope (50 ft)', quantity: '3', notes: 'hemp\nknotted', equipped: true });
    expect(cleanItemName(' a  b ')).toBe('a b');
  });

  it('add, edit, delete keep the order and never change the input', () => {
    const list = [rope];
    const added = addItem(list, potion);
    expect(added.map((i) => i.id)).toEqual(['a', 'b']);
    expect(list).toHaveLength(1);
    expect(replaceItem(added, { ...rope, name: 'Silk rope' }).map((i) => i.name)).toEqual(['Silk rope', 'Potion of Healing']);
    expect(removeItem(added, 'a')).toEqual([potion]);
  });

  it('quantity +/- stays between 0 and the maximum; 0 keeps the item', () => {
    let list = [rope];
    list = changeQuantity(list, 'a', -1);
    expect(list).toEqual([{ ...rope, quantity: 0 }]);
    list = changeQuantity(list, 'a', -1);
    expect(list[0].quantity).toBe(0);
    expect(changeQuantity([{ ...rope, quantity: MAX_QUANTITY }], 'a', 1)[0].quantity).toBe(MAX_QUANTITY);
    expect(changeQuantity([rope, potion], 'b', 1).map((i) => i.quantity)).toEqual([1, 3]);
  });

  it('toggles Equipped and summarises', () => {
    const list = toggleEquipped([rope, potion], 'b');
    expect(list[1].equipped).toBe(true);
    expect(inventorySummary(list)).toBe('2 items · 1 equipped');
    expect(inventorySummary([rope])).toBe('1 item');
  });
});

describe('saving the inventory', () => {
  it('updateInventory persists across an app restart and only touches inventory', async () => {
    const r = fullRecord();
    await addCharacter(r);
    const saved = await updateInventory(r.id, [rope, potion]);
    expect(saved.inventory).toEqual([rope, potion]);
    await closeCharacterDb();
    const again = (await getCharacter(r.id))!;
    expect(again.inventory).toEqual([rope, potion]);
    expect({ ...again, inventory: r.inventory, updatedAt: r.updatedAt }).toEqual(r);
    await expect(updateInventory('nope', [])).rejects.toThrow(/not on this phone/);
  });

  it('an inventory edited in the app survives export → import on another phone', async () => {
    const r = { ...fullRecord(), inventory: [] };
    await addCharacter(r);
    const items = changeQuantity(toggleEquipped(addItem(addItem([], rope), { ...potion, quantity: 0 }), 'a'), 'b', 5);
    await updateInventory(r.id, items);
    const text = exportJson((await getCharacter(r.id))!);
    await closeCharacterDb();
    globalThis.indexedDB = new IDBFactory();
    const imported = await saveImportedCharacter(parseExport(text));
    expect(imported.inventory).toEqual(items);
    expect((await getCharacter(r.id))!.inventory).toEqual([
      { ...rope, equipped: true },
      { ...potion, quantity: 5 },
    ]);
  });
});
