import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearCardCache, dataUrl, loadCards } from './loadCards.ts';

const ok = (body: unknown) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })) as unknown as typeof fetch;

afterEach(() => clearCardCache());

describe('loadCards', () => {
  it('builds the URL from the base path', () => {
    expect(dataUrl('spells', '/dnd5.5-CheatSheet/')).toBe('/dnd5.5-CheatSheet/data/spells.json');
    expect(dataUrl('spells', '/app')).toBe('/app/data/spells.json');
  });

  it('fetches once and caches the cards', async () => {
    const fetchFn = ok({ schemaVersion: 1, attribution: ['x'], cards: [{ id: 'a' }] });
    const first = await loadCards('spells', fetchFn);
    const second = await loadCards('spells', fetchFn);
    expect(first).toEqual([{ id: 'a' }]);
    expect(second).toBe(first);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('rejects unknown formats and lets a failed load be retried', async () => {
    await expect(loadCards('spells', ok({ schemaVersion: 99, cards: [] }))).rejects.toThrow(
      'unsupported format',
    );
    const failing = vi.fn(async () => new Response('', { status: 404 })) as unknown as typeof fetch;
    await expect(loadCards('spells', failing)).rejects.toThrow('HTTP 404');
    const good = ok({ schemaVersion: 1, attribution: ['x'], cards: [] });
    await expect(loadCards('spells', good)).resolves.toEqual([]);
  });
});
