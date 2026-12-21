import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import spellsRaw from '../../public/data/spells.json?raw';
import { clearCardCache } from '../data/loadCards';
import { CardsPreview, PREVIEW_SPELLS, SCHOOL_SPELLS } from './CardsPreview';

afterEach(() => {
  cleanup();
  clearCardCache();
  vi.unstubAllGlobals();
});

describe('CardsPreview (temporary dev screen)', () => {
  it('shows sample cards of every type and the preview spells, and can start on the backs', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(spellsRaw)));
    const { container } = render(<CardsPreview />);
    for (const label of ['Action', 'Bonus Action', 'Reaction', 'Passive'])
      expect([...container.querySelectorAll('.card-type')].some((t) => t.textContent === label)).toBe(true);
    expect(await screen.findByRole('button', { name: 'Wish' })).toBeTruthy();
    expect(container.querySelectorAll('article.card--spell')).toHaveLength(PREVIEW_SPELLS.length + SCHOOL_SPELLS.length);
    // One card per school, each with its own medallion.
    const schoolArt = [...container.querySelectorAll('[data-preview="schools"] .card-art')].map((s) => s.getAttribute('data-art'));
    expect(new Set(schoolArt).size).toBe(8);
    expect(container.querySelectorAll('[data-preview="feature-art"] .card-art').length).toBeGreaterThanOrEqual(4);
    // #60: the "2022" and "Playtest" tags.
    const tags = [...container.querySelectorAll('[data-preview="source-tags"] .card-tag')].map((t) => t.textContent);
    expect(tags).toEqual(expect.arrayContaining(['2022', 'Playtest']));

    fireEvent.click(screen.getByRole('button', { name: 'Backs' }));
    const flips = container.querySelectorAll('.card-flip');
    expect([...flips].every((b) => b.getAttribute('aria-expanded') === 'true')).toBe(true);
  });
});
