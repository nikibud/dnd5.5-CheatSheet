import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import spellsRaw from '../../public/data/spells.json?raw';
import { SPELL_SCHOOLS, type Card as CardData, type CardFile } from '../data/cardSchema';
import { SAMPLE_CARDS } from '../data/sampleCards';
import { Card } from './Card';
import { CardArt, artKey } from './cardArt';

afterEach(cleanup);

const spells = (JSON.parse(spellsRaw) as CardFile).cards;

describe('card art', () => {
  it.each(SPELL_SCHOOLS)('draws a %s medallion on a spell of that school', (school) => {
    const card = spells.find((c) => c.spell?.school === school) as CardData;
    const { container } = render(<Card card={card} />);
    const svg = container.querySelector('svg.card-art');
    expect(svg?.getAttribute('data-art')).toBe(school);
    expect(svg?.getAttribute('aria-hidden')).toBe('true');
    expect(svg?.querySelectorAll('path, circle, ellipse').length).toBeGreaterThan(2);
  });

  it('gives every school different art', () => {
    const drawings = SPELL_SCHOOLS.map((school) => {
      const { container } = render(<CardArt card={{ type: 'spell', name: 'x', spell: { school } as CardData['spell'] }} />);
      const html = container.querySelector('g')!.innerHTML;
      cleanup();
      return html;
    });
    expect(new Set(drawings).size).toBe(SPELL_SCHOOLS.length);
  });

  it.each(['action', 'bonus-action', 'reaction', 'passive'] as const)('falls back to the %s type art', (type) => {
    const { container } = render(<CardArt card={{ type, name: 'Some Feature' }} />);
    expect(container.querySelector('svg')?.getAttribute('data-art')).toBe(type);
    expect(container.querySelector('g')?.children.length).toBeGreaterThan(0);
  });

  it('uses signature art for a few features, matched by name', () => {
    expect(artKey({ type: 'bonus-action', name: 'Wild Shape' })).toBe('wild-shape');
    expect(artKey({ type: 'bonus-action', name: 'Rage' })).toBe('rage');
    expect(artKey({ type: 'action', name: 'Channel Divinity: Turn Undead' })).toBe('channel-divinity');
    expect(artKey({ type: 'bonus-action', name: 'Flurry of Blows' })).toBe('focus');
    expect(artKey({ type: 'passive', name: 'Monk’s Focus Points' })).toBe('focus');
    expect(artKey({ type: 'passive', name: 'Darkvision' })).toBe('darkvision');
    // Not a whole-word match: no override.
    expect(artKey({ type: 'passive', name: 'Storage' })).toBe('passive');
    // Spells always go by school, even when the name matches a feature.
    expect(artKey({ type: 'spell', name: 'Rage of the Wild', spell: { school: 'evocation' } as CardData['spell'] })).toBe(
      'evocation',
    );
    // A spell without school data still gets art.
    expect(artKey({ type: 'spell', name: 'Odd' })).toBe('spell');
  });

  it('is on the front only and is not announced', () => {
    const card = SAMPLE_CARDS.find((c) => c.id === 'sample-wild-shape')!;
    const { container } = render(<Card card={card} />);
    expect(container.querySelector('.card-art')?.getAttribute('data-art')).toBe('wild-shape');
    expect(container.querySelector('.card-crest .card-art')).toBeTruthy();
    // The button name is still just the card name.
    const button = screen.getByRole('button', { name: 'Wild Shape' });
    fireEvent.click(button);
    expect(container.querySelector('.card-art')).toBeNull();
  });
});
