import { describe, expect, it } from 'vitest';
import { href, parseHash } from './router';

describe('parseHash', () => {
  it.each([
    ['', 'home'],
    ['#', 'home'],
    ['#/', 'home'],
    ['#/library', 'library'],
    ['#/new', 'new'],
    ['#/about', 'about'],
    ['#about', 'about'],
    ['#/library/fireball', 'library'],
    ['#/cards-preview', 'cards-preview'],
    ['#/parties', 'parties'],
    ['#/party/AbC123xyz', 'party'],
    ['#/nope', 'home'],
  ])('%s -> %s', (hash, route) => {
    expect(parseHash(hash)).toBe(route);
  });

  it('round-trips href()', () => {
    for (const r of ['home', 'library', 'new', 'about'] as const) {
      expect(parseHash(href(r))).toBe(r);
    }
  });
});
