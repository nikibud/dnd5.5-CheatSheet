import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { validateCard } from '../data/validateCards.ts';
import { CharacterView } from './CharacterView.tsx';
import { addCharacter, closeCharacterDb, getCharacter, updateCustomCards, updateInventory, updateResources } from './store.ts';
import { cardUse, derivePools, findPool, shortRest } from './resources.ts';
import { hashPin } from './pin.ts';
import { clearCardCache } from '../data/loadCards.ts';
import { clearRulesDataCache } from './useRulesData.ts';
import { data, dataFetch } from './testData.ts';
import { druid5, monk5 } from './testCharacters.ts';
import { cardsByTab, characterCards, spellsByLevel } from './characterTabs.ts';
import { exportJson, parseExport, unknownIds } from './exportImport.ts';
import {
  cardFromDraft,
  draftFromCard,
  emptyCustomDraft,
  newCustomId,
  withCustomCard,
  withoutCustomCard,
  type CustomCardDraft,
} from './customCards.ts';
import type { CharacterRecord } from './schema.ts';

window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;

beforeEach(() => {
  vi.stubGlobal('fetch', dataFetch());
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(async () => {
  cleanup();
  clearCardCache();
  clearRulesDataCache();
  vi.unstubAllGlobals();
  await closeCharacterDb();
  globalThis.indexedDB = new IDBFactory();
  location.hash = '';
});

const draft = (d: Partial<CustomCardDraft>): CustomCardDraft => ({ ...emptyCustomDraft(), ...d });

const bonusDraft = draft({
  name: 'Shadow Step',
  type: 'bonus-action',
  kind: 'subclass-feature',
  range: '60 feet',
  usesMax: '2',
  recharge: 'short-rest',
  summary: 'Teleport from one dim spot to another you can see.',
});

const spellDraft = draft({
  name: 'Frost Fingers',
  type: 'spell',
  spellLevel: 2,
  school: 'evocation',
  range: 'Self (15-foot cone)',
  duration: 'Instantaneous',
  components: ['V', 'S', 'M'],
  material: 'a drop of water',
  summary: 'A cone of frost hits creatures in front of you.',
  fullText: 'Each creature in a 15-foot cone makes a **Constitution** saving throw.\n\n- Fail: 2d8 Cold damage.',
});

const build = (d: CustomCardDraft, id = 'custom-test') => cardFromDraft(d, { id, level: 5 });

describe('building a custom card', () => {
  it('a bonus action feature passes the shared card validator', () => {
    const { card, problems } = build(bonusDraft);
    expect(problems).toEqual({});
    expect(validateCard(card)).toEqual([]);
    expect(card).toMatchObject({
      source: 'Custom',
      category: 'subclass-feature',
      type: 'bonus-action',
      actionCost: 'bonus-action',
      level: 5,
      range: '60 feet',
      uses: { max: 2, recharge: 'short-rest' },
      fullText: bonusDraft.summary, // no full text: the back repeats the summary
      tags: [],
    });
    expect(card.duration).toBeUndefined();
  });

  it('a spell gets level, school (for the art), components and concentration in its duration', () => {
    const { card, problems } = build({ ...spellDraft, concentration: true, duration: 'Up to 1 minute' });
    expect(problems).toEqual({});
    expect(validateCard(card)).toEqual([]);
    expect(card).toMatchObject({
      category: 'spell',
      type: 'spell',
      level: 2,
      castingTime: 'Action',
      actionCost: 'action',
      duration: 'Concentration, Up to 1 minute',
      concentration: true,
      spell: { school: 'evocation', ritual: false, components: ['V', 'S', 'M'], material: 'a drop of water' },
    });
  });

  it('passive cards cost nothing; long casts keep their wording', () => {
    expect(build(draft({ name: 'Tough Hide', type: 'passive', summary: 'x' })).card.actionCost).toBe('none');
    const long = build({ ...spellDraft, spellCost: 'longer', longerTime: '10 minutes', ritual: true }).card;
    expect(long).toMatchObject({ actionCost: 'longer', castingTime: '10 minutes', spell: { ritual: true } });
  });

  it('names the missing fields in plain words', () => {
    expect(Object.keys(build(emptyCustomDraft()).problems).sort()).toEqual(['name', 'summary']);
    const spell = build(draft({ name: 'X', type: 'spell', summary: 'y', components: ['M'], spellCost: 'longer' })).problems;
    expect(Object.keys(spell).sort()).toEqual(['duration', 'longerTime', 'material', 'range']);
    expect(build({ ...bonusDraft, usesMax: '0' }).problems.usesMax).toMatch(/whole number/);
    expect(build({ ...bonusDraft, usesMax: '1.5' }).problems.usesMax).toMatch(/whole number/);
    expect(build({ ...bonusDraft, summary: 'a'.repeat(221) }).problems.summary).toMatch(/220/);
  });

  it('still builds a preview card while fields are missing', () => {
    const { card } = build(draft({ type: 'spell' }));
    expect(card.name).toBe('New spell');
    expect(card.summary).toMatch(/summary/);
  });

  it('a saved card loads back into the same form', () => {
    for (const d of [bonusDraft, { ...spellDraft, concentration: true, duration: '1 minute' }]) {
      const { card } = build(d);
      expect(build(draftFromCard(card)).card).toEqual(card);
    }
  });

  it('ids are custom-<uuid>, valid card ids', () => {
    const id = newCustomId(() => '1B9D6BCD-BBFD-4B2D-9B5D-AB8DFBBD4BED');
    expect(id).toBe('custom-1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed');
    expect(validateCard({ ...build(bonusDraft).card, id: newCustomId() })).toEqual([]);
  });
});

describe('custom cards on a character', () => {
  const withBoth = (r: CharacterRecord) =>
    withCustomCard(withCustomCard(r, build(bonusDraft, 'custom-bonus').card), build(spellDraft, 'custom-spell').card);

  it('a custom bonus action is in Bonus Actions, a custom spell in Spells at its level', () => {
    const record = withBoth(druid5(data));
    const tabs = cardsByTab(characterCards(record, data));
    expect(tabs.bonus.map((c) => c.id)).toContain('custom-bonus');
    expect(tabs.spells.map((c) => c.id)).toContain('custom-spell');
    expect(tabs.features.map((c) => c.id)).not.toContain('custom-bonus');
    const level2 = spellsByLevel(tabs.spells).find((g) => g.level === 2)!;
    expect(level2.spells.map((c) => c.name)).toContain('Frost Fingers');
  });

  it('editing replaces the card in place; deleting removes it and its spent uses', () => {
    let record = withBoth(druid5(data));
    record = withCustomCard(record, { ...build(bonusDraft, 'custom-bonus').card, type: 'reaction', actionCost: 'reaction' });
    expect(record.customCards.map((c) => c.id)).toEqual(['custom-bonus', 'custom-spell']);
    expect(cardsByTab(characterCards(record, data)).reactions.map((c) => c.id)).toEqual(['custom-bonus']);
    record = { ...record, resources: { ...record.resources, 'custom-bonus': { spent: 1 } }, features: [...record.features, 'custom-bonus'] };
    record = withoutCustomCard(record, 'custom-bonus');
    expect(record.customCards.map((c) => c.id)).toEqual(['custom-spell']);
    expect(record.resources['custom-bonus']).toBeUndefined();
    expect(record.features).not.toContain('custom-bonus');
  });

  it('export → import keeps custom cards exactly, without an "unknown card" warning', () => {
    const record = withBoth(druid5(data));
    const back = parseExport(exportJson(record));
    expect(back.customCards).toEqual(record.customCards);
    expect(unknownIds(back, data)).toEqual([]);
    // Even when a list refers to the custom card's id.
    expect(unknownIds({ ...back, features: [...back.features, 'custom-bonus'] }, data)).toEqual([]);
    expect(cardsByTab(characterCards(back, data)).bonus.map((c) => c.id)).toContain('custom-bonus');
  });

  it('updateCustomCards saves on the stored record and keeps what was saved meanwhile', async () => {
    await addCharacter(druid5(data));
    const r = await getCharacter('druid5');
    // e.g. #9 saved a spent use after the page loaded
    await updateCustomCards('druid5', (x) => ({ ...x, resources: { 'slots:1': { spent: 1 } } }));
    const next = await updateCustomCards('druid5', (x) => withCustomCard(x, build(bonusDraft, 'custom-bonus').card));
    expect(next.updatedAt >= r!.updatedAt).toBe(true);
    const saved = await getCharacter('druid5');
    expect(saved?.customCards.map((c) => c.id)).toEqual(['custom-bonus']);
    expect(saved?.resources).toEqual({ 'slots:1': { spent: 1 } });
    await expect(updateCustomCards('nobody', (x) => x)).rejects.toThrow(/not on this phone/);
  });
});

describe('custom cards and use tracking (#9 + #12)', () => {
  const withBonus = (r: CharacterRecord) => withCustomCard(r, build(bonusDraft, 'custom-bonus').card);

  it('a custom card with uses gets its own pool, keyed by the card id, with its recharge', () => {
    const record = withBonus(monk5(data));
    const pools = derivePools(record, data, { 'custom-bonus': { spent: 2 } });
    const p = findPool(pools, 'custom-bonus');
    expect(p).toMatchObject({ kind: 'card', title: 'Shadow Step', max: 2, used: 2, left: 0, shortRest: 2 });
    expect(cardUse(build(bonusDraft, 'custom-bonus').card, pools)?.spends[0].pool.key).toBe('custom-bonus');
    // A short-rest custom card comes back on a Short Rest.
    expect(shortRest({ 'custom-bonus': { spent: 2 } }, pools).counters['custom-bonus']).toBeUndefined();
    // Without uses: no pool.
    const plain = withCustomCard(monk5(data), build({ ...bonusDraft, usesMax: '' }, 'custom-plain').card);
    expect(findPool(derivePools(plain, data), 'custom-plain')).toBeUndefined();
  });

  it('saving counters, custom cards and the inventory at the same moment keeps all (each writes only its field)', async () => {
    await addCharacter(monk5(data));
    await Promise.all([
      updateResources('monk5', { 'feature-monk-monks-focus': { spent: 2 } }),
      updateCustomCards('monk5', (x) => withBonus(x)),
      updateInventory('monk5', [{ id: 'i1', name: 'Rope', quantity: 1, notes: '', equipped: false }]),
    ]);
    let saved = (await getCharacter('monk5'))!;
    expect(saved.resources).toEqual({ 'feature-monk-monks-focus': { spent: 2 } });
    expect(saved.customCards.map((c) => c.id)).toEqual(['custom-bonus']);
    expect(saved.inventory.map((i) => i.name)).toEqual(['Rope']);
    // And the other way round.
    await Promise.all([
      updateCustomCards('monk5', (x) => withoutCustomCard(x, 'custom-bonus')),
      updateResources('monk5', { 'feature-monk-monks-focus': { spent: 3 } }),
    ]);
    saved = (await getCharacter('monk5'))!;
    expect(saved.resources).toEqual({ 'feature-monk-monks-focus': { spent: 3 } });
    expect(saved.customCards).toEqual([]);
    expect(saved.inventory.map((i) => i.name)).toEqual(['Rope']);
  });
});

// ---------- The page ----------

async function openUnlocked(record: CharacterRecord) {
  await addCharacter({ ...record, pin: await hashPin('1234') });
  sessionStorage.setItem('dnd55.unlocked', JSON.stringify([record.id]));
  location.hash = `#/character/${record.id}`;
  render(<CharacterView />);
  return screen.findByRole('tablist', { name: 'Character sections' });
}

const type = (label: RegExp | string, value: string) => fireEvent.input(screen.getByLabelText(label), { target: { value } });
const choose = (label: RegExp | string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('Custom cards on the character page', () => {
  it('create → shows in its tab with the Custom tag → edit → delete with confirmation', async () => {
    await openUnlocked(monk5(data));
    fireEvent.click(screen.getByRole('button', { name: /Add custom card/ }));
    expect(screen.getByRole('heading', { name: 'New custom card' })).toBeTruthy();
    expect(screen.queryByRole('tablist')).toBeNull();

    // Saving an empty form names the missing fields and saves nothing.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Add card' }));
    });
    expect(screen.getByText('Give the card a name.')).toBeTruthy();
    expect(screen.getByLabelText('Name').getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(screen.getByLabelText('Name'));

    type('Name', 'Shadow Step');
    choose('Type', 'bonus-action');
    expect(screen.getByText('Goes in the Bonus Actions tab.')).toBeTruthy();
    choose('What is it?', 'subclass-feature');
    type(/^Range/, '60 feet');
    type(/^Uses/, '2');
    choose('Comes back after', 'short-rest');
    type('Summary', 'Teleport from one dim spot to another you can see.');

    // Live preview with the real card, already tagged Custom.
    const preview = screen.getByRole('region', { name: 'Preview' });
    expect(within(preview).getByRole('button', { name: 'Shadow Step' })).toBeTruthy();
    expect(within(preview).getByText('Custom')).toBeTruthy();
    expect(within(preview).getByText('2 times per Short or Long Rest')).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Add card' }));
    });
    await screen.findByRole('tablist', { name: 'Character sections' });
    expect(document.getElementById('char-tab-bonus')?.getAttribute('aria-selected')).toBe('true');
    const panel = screen.getByRole('tabpanel');
    const card = within(panel).getByRole('button', { name: 'Shadow Step' }).closest('article')!;
    expect(within(card).getByText('Custom')).toBeTruthy();
    const saved = (await getCharacter('monk5'))!;
    expect(saved.customCards).toHaveLength(1);
    expect(saved.customCards[0]).toMatchObject({ name: 'Shadow Step', source: 'Custom', type: 'bonus-action' });
    expect(saved.customCards[0].id).toMatch(/^custom-[0-9a-f-]{36}$/);
    // SRD cards have no Edit button.
    expect(within(panel).getAllByRole('button', { name: /^Edit/ })).toHaveLength(1);

    // Edit: becomes a reaction, moves to Reactions.
    fireEvent.click(within(panel).getByRole('button', { name: 'Edit Shadow Step' }));
    expect(screen.getByRole('heading', { name: 'Edit custom card' })).toBeTruthy();
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Shadow Step');
    choose('Type', 'reaction');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    });
    await screen.findByRole('tablist', { name: 'Character sections' });
    expect(document.getElementById('char-tab-reactions')?.getAttribute('aria-selected')).toBe('true');
    expect(within(screen.getByRole('tabpanel')).getByRole('button', { name: 'Shadow Step' })).toBeTruthy();
    expect((await getCharacter('monk5'))!.customCards.map((c) => c.type)).toEqual(['reaction']);

    // Delete asks first; Cancel keeps it.
    const reactions = screen.getByRole('tabpanel');
    fireEvent.click(within(reactions).getByRole('button', { name: 'Delete Shadow Step' }));
    const confirm = within(reactions).getByRole('alertdialog');
    expect(confirm.textContent).toMatch(/Delete “Shadow Step”\?/);
    fireEvent.click(within(confirm).getByRole('button', { name: 'Cancel' }));
    expect(within(reactions).getByRole('button', { name: 'Shadow Step' })).toBeTruthy();
    fireEvent.click(within(reactions).getByRole('button', { name: 'Delete Shadow Step' }));
    await act(async () => {
      fireEvent.click(within(reactions).getByRole('button', { name: 'Yes, delete' }));
    });
    await waitFor(() => expect(within(reactions).queryByRole('button', { name: 'Shadow Step' })).toBeNull());
    expect((await getCharacter('monk5'))!.customCards).toEqual([]);
  });

  it('a custom spell on a Monk (no spellcasting) brings up the Spells tab; Cancel saves nothing', async () => {
    await openUnlocked(monk5(data));
    expect(document.getElementById('char-tab-spells')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Add custom card/ }));
    type('Name', 'Nope');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await screen.findByRole('tablist', { name: 'Character sections' });
    expect((await getCharacter('monk5'))!.customCards).toEqual([]);

    fireEvent.click(screen.getByRole('button', { name: /Add custom card/ }));
    type('Name', 'Frost Fingers');
    choose('Type', 'spell');
    choose('Level', '2');
    choose('School', 'evocation');
    type(/^Range/, 'Self');
    type(/^Duration/, 'Instantaneous');
    type('Summary', 'A cone of frost.');
    const preview = screen.getByRole('region', { name: 'Preview' });
    expect(within(preview).getByText('Level 2 Evocation')).toBeTruthy();
    expect(preview.querySelector('[data-art="evocation"]')).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Add card' }));
    });
    await screen.findByRole('tablist', { name: 'Character sections' });
    expect(document.getElementById('char-tab-spells')?.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('heading', { name: /Level 2/ })).toBeTruthy();
    expect(within(screen.getByRole('tabpanel')).getByRole('button', { name: 'Frost Fingers' })).toBeTruthy();
  });

  it('uses of a custom card are tracked on the page; deleting it drops them for good', async () => {
    await openUnlocked(withCustomCard(monk5(data), build(bonusDraft, 'custom-bonus').card));
    const uses = () => screen.getByRole('region', { name: /Uses & rests/ });
    const row = (key: string) => uses().querySelector(`[data-pool="${key}"]`) as HTMLElement;
    const useBtn = (key: string) => within(row(key)).getByRole('button', { name: /^Use / });
    expect(useBtn('custom-bonus').getAttribute('aria-label')).toMatch(/Shadow Step.*2 of 2 left/);
    fireEvent.click(useBtn('custom-bonus'));
    await waitFor(async () => expect((await getCharacter('monk5'))!.resources).toEqual({ 'custom-bonus': { spent: 1 } }));

    // The card's own Use button (Card `action`) sits inside the custom wrapper with Edit / Delete.
    fireEvent.click(screen.getByRole('tab', { name: /Bonus/ }));
    const wrapper = document.getElementById('card-custom-bonus')!;
    expect(within(wrapper).getByRole('button', { name: 'Edit Shadow Step' })).toBeTruthy();
    expect(within(wrapper).getAllByRole('button', { name: /^Use .*Shadow Step/ }).length).toBeGreaterThan(0);

    fireEvent.click(within(wrapper).getByRole('button', { name: 'Delete Shadow Step' }));
    await act(async () => {
      fireEvent.click(within(wrapper).getByRole('button', { name: 'Yes, delete' }));
    });
    await waitFor(() => expect(row('custom-bonus')).toBeNull());
    // A later counter save doesn't bring the deleted card's uses back.
    fireEvent.click(useBtn('feature-monk-monks-focus'));
    await waitFor(async () => expect((await getCharacter('monk5'))!.resources).toEqual({ 'feature-monk-monks-focus': { spent: 1 } }));
    expect((await getCharacter('monk5'))!.customCards).toEqual([]);
  });
});

describe('one live record on the character page (#9 + #11 + #12)', () => {
  it('counters, custom cards and the inventory all reach the tab count, storage and Export', async () => {
    const shared: File[] = [];
    Object.assign(navigator, {
      canShare: () => true,
      share: async (d: { files: File[] }) => void shared.push(...d.files),
    });
    try {
      await openUnlocked(withCustomCard(monk5(data), build(bonusDraft, 'custom-bonus').card));
      const uses = () => screen.getByRole('region', { name: /Uses & rests/ });
      const useBtn = (key: string) => within(uses().querySelector(`[data-pool="${key}"]`) as HTMLElement).getByRole('button', { name: /^Use / });
      fireEvent.click(useBtn('custom-bonus'));
      fireEvent.click(useBtn('feature-monk-monks-focus'));

      fireEvent.click(screen.getByRole('tab', { name: /Inventory/ }));
      fireEvent.click(screen.getByRole('button', { name: /Add item/ }));
      fireEvent.input(screen.getByLabelText(/^Name/), { target: { value: 'Rope' } });
      fireEvent.submit(screen.getByRole('form', { name: 'New item' }));
      expect(screen.getByRole('tab', { name: /Inventory/ }).textContent).toBe('1Inventory');

      await waitFor(async () => {
        const saved = (await getCharacter('monk5'))!;
        expect(saved.resources).toEqual({ 'custom-bonus': { spent: 1 }, 'feature-monk-monks-focus': { spent: 1 } });
        expect(saved.inventory.map((i) => i.name)).toEqual(['Rope']);
        expect(saved.customCards.map((c) => c.id)).toEqual(['custom-bonus']);
      });

      // Export gets the live record with every change.
      fireEvent.click(screen.getByRole('button', { name: /Export/ }));
      await waitFor(() => expect(shared).toHaveLength(1));
      const exported = parseExport(await shared[0].text());
      expect(exported.resources).toEqual({ 'custom-bonus': { spent: 1 }, 'feature-monk-monks-focus': { spent: 1 } });
      expect(exported.inventory.map((i) => i.name)).toEqual(['Rope']);
      expect(exported.customCards.map((c) => c.id)).toEqual(['custom-bonus']);
    } finally {
      delete (navigator as Partial<Navigator>).share;
      delete (navigator as Partial<Navigator>).canShare;
    }
  });
});
