import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import spells from '../../public/data/spells.json?raw';
import classFeatures from '../../public/data/class-features.json?raw';
import species from '../../public/data/species.json?raw';
import backgrounds from '../../public/data/backgrounds.json?raw';
import feats from '../../public/data/feats.json?raw';
import beasts from '../../public/data/beasts.json?raw';
import weaponMastery from '../../public/data/weapon-mastery.json?raw';
import { clearCardCache } from '../data/loadCards';
import { SHOW_2014_KEY } from '../data/visibility';
import { Library, PAGE_SIZE, sectionFromHash } from './Library';

const files: Record<string, string> = {
  'spells.json': spells,
  'class-features.json': classFeatures,
  'species.json': species,
  'backgrounds.json': backgrounds,
  'feats.json': feats,
  'beasts.json': beasts,
  'weapon-mastery.json': weaponMastery,
};

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const name = String(url).split('/').pop()!;
      return files[name] ? new Response(files[name]) : new Response('', { status: 404 });
    }),
  );
});

afterEach(() => {
  cleanup();
  clearCardCache();
  vi.unstubAllGlobals();
});

const cardNames = () => screen.queryAllByRole('button', { expanded: false }).map((b) => b.textContent);
const count = () => screen.getByRole('status').textContent;

async function renderLoaded() {
  const view = render(<Library />);
  await screen.findByRole('status');
  return view;
}

describe('Library screen', () => {
  it('lists cards a page at a time with a "Show more" button', async () => {
    const { container } = await renderLoaded();
    expect(count()).toBe('1039 cards');
    expect(container.querySelectorAll('article.card')).toHaveLength(PAGE_SIZE);
    expect(screen.getByText(`Showing ${PAGE_SIZE} of 1039`)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show more cards' }));
    expect(container.querySelectorAll('article.card')).toHaveLength(PAGE_SIZE * 2);
  });

  it('updates results as you type', async () => {
    await renderLoaded();
    const search = screen.getByRole('searchbox', { name: 'Search by name' });
    fireEvent.input(search, { target: { value: 'fire' } });
    expect(cardNames().slice(0, 2)).toEqual(['Fire Bolt', 'Fire Shield']);
    fireEvent.input(search, { target: { value: 'fireb' } });
    expect(cardNames()).toEqual(['Fireball', 'Delayed Blast Fireball']);
    fireEvent.input(search, { target: { value: 'misty s' } });
    expect(cardNames()).toEqual(['Misty Step']);
    expect(count()).toBe('1 card');
  });

  it('combines class, spell level and type filters', async () => {
    await renderLoaded();
    fireEvent.change(screen.getByRole('combobox', { name: 'Class' }), { target: { value: 'druid' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Spell level' }), { target: { value: '1' } });
    expect(count()).toBe('18 cards');
    expect(cardNames()).toContain('Goodberry');
    expect(cardNames()).not.toContain('Magic Missile');
    fireEvent.change(screen.getByRole('combobox', { name: 'Type' }), { target: { value: 'spell' } });
    expect(count()).toBe('18 cards');
    fireEvent.change(screen.getByRole('combobox', { name: 'Spell level' }), { target: { value: '' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Type' }), { target: { value: 'bonus-action' } });
    expect(cardNames()).toContain('Wild Shape');
    expect(screen.getByText('Druid · level 2')).toBeTruthy();
  });

  it('shows "No cards found" with a button that clears the filters', async () => {
    await renderLoaded();
    fireEvent.input(screen.getByRole('searchbox'), { target: { value: 'xyzzy' } });
    expect(screen.getByRole('heading', { name: 'No cards found' })).toBeTruthy();
    expect(count()).toBe('0 cards');
    fireEvent.click(screen.getByRole('button', { name: 'Clear search and filters' }));
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('');
    expect(count()).toBe('1039 cards');
  });

  it('"Show 2014 rules" shows the Half-Elf traits, and remembers the choice', async () => {
    await renderLoaded();
    const search = screen.getByRole('searchbox');
    const toggle = screen.getByRole('switch', { name: /Show 2014 rules/ }) as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    fireEvent.input(search, { target: { value: 'fey ancestry' } });
    expect(screen.queryByText('Half-Elf trait')).toBeNull();
    expect(screen.getByText('Elf trait')).toBeTruthy();

    fireEvent.click(toggle);
    expect(localStorage.getItem(SHOW_2014_KEY)).toBe('true');
    expect(screen.getByText('Half-Elf trait')).toBeTruthy();
    const card = screen.getByText('Half-Elf trait').closest<HTMLElement>('li, article, section')!;
    expect(within(card).getByText('2014 rules')).toBeTruthy();
    // #60: Feeblemind is gone for good (Befuddlement replaced it).
    fireEvent.input(search, { target: { value: 'feeblemind' } });
    expect(screen.getByRole('heading', { name: 'No cards found' })).toBeTruthy();
    fireEvent.input(search, { target: { value: '' } });
    expect(count()).toBe('1046 cards');

    // Unmount and come back: the switch stays on.
    cleanup();
    await renderLoaded();
    expect((screen.getByRole('switch') as HTMLInputElement).checked).toBe(true);
  });

  it('#60: Branding Smite is the 2024 card, with no tag', async () => {
    await renderLoaded();
    fireEvent.input(screen.getByRole('searchbox'), { target: { value: 'branding' } });
    expect(cardNames()).toEqual(['Branding Smite']);
    const card = screen.getByRole('button', { name: 'Branding Smite' }).closest('article')!;
    expect(within(card).queryByText('2014 rules')).toBeNull();
  });

  it('#60: a search for "Bigby" finds Arcane Hand', async () => {
    await renderLoaded();
    fireEvent.input(screen.getByRole('searchbox'), { target: { value: 'Bigby' } });
    expect(cardNames()).toEqual(['Arcane Hand']);
  });

  it('tapping a card flips it', async () => {
    await renderLoaded();
    fireEvent.input(screen.getByRole('searchbox'), { target: { value: 'fireball' } });
    const button = screen.getByRole('button', { name: 'Fireball' });
    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
  });

  it('shows an error when the data cannot load', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 500 })));
    render(<Library />);
    expect((await screen.findByRole('alert')).textContent).toContain('Could not load the cards');
  });
});

describe('Library → Beasts (#71)', () => {
  async function openBeasts() {
    await renderLoaded();
    fireEvent.click(screen.getByRole('button', { name: 'Beasts' }));
    await screen.findByText(/^\d+ beasts$/);
  }
  const beastCount = () => screen.getByRole('status').textContent;

  afterEach(() => history.replaceState(null, '', '#/'));

  it('switches between rules cards and beasts', async () => {
    await renderLoaded();
    const cardsButton = screen.getByRole('button', { name: 'Rules cards' });
    expect(cardsButton.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Beasts' }));
    expect(await screen.findByText('91 beasts')).toBeTruthy();
    expect(location.hash).toBe('#/library/beasts');
    expect(screen.getByRole('button', { name: 'Beasts' }).getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelectorAll('article.card--beast')).toHaveLength(PAGE_SIZE);
    fireEvent.click(screen.getByRole('button', { name: 'Rules cards' }));
    expect(count()).toBe('1039 cards');
    expect(location.hash).toBe('#/library');
  });

  it('opens straight on Beasts from #/library/beasts', async () => {
    expect(sectionFromHash('#/library/beasts')).toBe('beasts');
    expect(sectionFromHash('#/library')).toBe('cards');
    history.replaceState(null, '', '#/library/beasts');
    render(<Library />);
    expect(await screen.findByText('91 beasts')).toBeTruthy();
  });

  it('filters by challenge rating and search', async () => {
    await openBeasts();
    fireEvent.change(screen.getByRole('combobox', { name: 'Challenge rating' }), { target: { value: '1' } });
    expect(cardNames()).toContain('Brown Bear');
    expect(cardNames()).not.toContain('Wolf');
    fireEvent.input(screen.getByRole('searchbox', { name: 'Search beasts' }), { target: { value: 'bear' } });
    expect(cardNames()).toEqual(['Brown Bear']);
  });

  it('Wild Shape at Druid level 5 with Circle of the Moon shows only allowed forms', async () => {
    await openBeasts();
    const moon = screen.getByRole('switch', { name: /Circle of the Moon/ }) as HTMLInputElement;
    expect(moon.disabled).toBe(true);
    fireEvent.change(screen.getByRole('combobox', { name: 'Wild Shape at' }), { target: { value: '5' } });
    const plain = beastCount();
    expect(screen.getByRole('note').textContent).toBe('Druid 5: CR 1/2 or lower, no Fly Speed.');
    expect(moon.disabled).toBe(false);
    fireEvent.click(moon);
    expect(screen.getByRole('note').textContent).toBe('Druid 5, Circle of the Moon: CR 1 or lower, no Fly Speed.');
    expect(Number.parseInt(beastCount()!)).toBeGreaterThan(Number.parseInt(plain!));
    fireEvent.input(screen.getByRole('searchbox', { name: 'Search beasts' }), { target: { value: 'bear' } });
    expect(cardNames()).toEqual(['Black Bear', 'Brown Bear']);
    fireEvent.input(screen.getByRole('searchbox', { name: 'Search beasts' }), { target: { value: 'owl' } });
    expect(screen.getByRole('heading', { name: 'No beasts found' })).toBeTruthy();
  });

  it('beast cards have no Transform or tracking buttons', async () => {
    await openBeasts();
    fireEvent.input(screen.getByRole('searchbox', { name: 'Search beasts' }), { target: { value: 'wolf' } });
    const card = screen.getByRole('button', { name: 'Wolf' }).closest('article')!;
    expect(within(card).getAllByRole('button')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /transform/i })).toBeNull();
  });
});
