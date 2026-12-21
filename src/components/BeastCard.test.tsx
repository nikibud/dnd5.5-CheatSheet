import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import beastsRaw from '../../public/data/beasts.json?raw';
import type { BeastFile } from '../data/beastSchema';
import { BeastCard, modifier, sensesText, speedText, tempHpText, wildShapeText } from './BeastCard';

afterEach(cleanup);

const beasts = (JSON.parse(beastsRaw) as BeastFile).beasts;
const get = (name: string) => beasts.find((b) => b.name === name)!;

describe('BeastCard', () => {
  it('shows AC, HP and speed on the front', () => {
    const { container } = render(<BeastCard beast={get('Brown Bear')} />);
    const card = container.querySelector('article.card--beast')!;
    expect(card.getAttribute('data-face')).toBe('front');
    const vitals = container.querySelector('.beast-vitals')!.textContent;
    expect(vitals).toContain('AC11');
    expect(vitals).toContain('HP22');
    expect(vitals).toContain('CR1');
    expect(card.textContent).toContain('40 ft., Climb 30 ft.');
    expect(card.textContent).toContain('Darkvision 60 ft., Passive Perception 13');
    expect(card.textContent).toContain('Druid 8+ · Moon Druid 3+');
    expect(card.textContent).toContain('Large Beast');
    // Attacks are on the back only.
    expect(card.textContent).not.toContain('Multiattack');
  });

  it('flips to attacks and traits, and back', () => {
    const { container } = render(<BeastCard beast={get('Wolf')} />);
    const button = screen.getByRole('button', { name: 'Wolf' });
    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    const card = container.querySelector('article.card')!;
    expect(card.getAttribute('data-face')).toBe('back');
    expect(screen.getByRole('region', { name: 'Traits' }).textContent).toContain('Pack Tactics.');
    expect(screen.getByRole('region', { name: 'Actions' }).textContent).toContain('Bite.');
    expect(card.textContent).toContain('Perception +5');
    expect(card.textContent).toContain('SRD 5.2');
    fireEvent.click(button);
    expect(card.getAttribute('data-face')).toBe('front');
  });

  it('labels hand-written beasts as our own summary', () => {
    const { container } = render(<BeastCard beast={get('Giant Squid')} defaultFlipped />);
    expect(container.querySelector('.card-tag--custom')?.textContent).toBe('MM 2025');
    expect(container.textContent).toContain('MM 2025 (our own summary)');
    expect(screen.getByRole('region', { name: 'Reactions' }).textContent).toContain('Ink Cloud (1/Day).');
  });

  it('formats speeds, senses, modifiers and Wild Shape levels', () => {
    expect(speedText(get('Owl'))).toBe('5 ft., Fly 60 ft.');
    expect(sensesText(get('Bat'))).toBe('Blindsight 60 ft., Passive Perception 11');
    expect([1, 8, 10, 17].map(modifier)).toEqual(['−5', '−1', '+0', '+3']);
    expect(wildShapeText(get('Wolf'))).toBe('Druid 2+');
    expect(wildShapeText(get('Owl'))).toBe('Druid 8+');
    expect(wildShapeText(get('Giant Squid'))).toBe('Moon Druid 18+ only');
    expect(wildShapeText(get('Tyrannosaurus Rex'))).toBe('Too strong for Wild Shape');
  });
});

describe('Wild Shape temp HP', () => {
  it('shows the rule when no Druid level is picked', () => {
    expect(tempHpText(get('Wolf'))).toBe('Druid level (Moon: 3 × Druid level)');
  });
  it('shows level or 3 × level for Moon on the card front', () => {
    expect(tempHpText(get('Wolf'), { level: 5, moon: false })).toBe('+5 (Druid 5)');
    const { container } = render(<BeastCard beast={get('Brown Bear')} wildShape={{ level: 5, moon: true }} />);
    const box = container.querySelector('.beast-vitals-temp')!;
    expect(box.textContent).toContain('Temp HP+15Moon Lv 5');
    expect(container.querySelector('.beast-vitals')!.textContent).not.toContain('HP22');
  });
  it('says when the beast is not a form for that druid', () => {
    expect(tempHpText(get('Brown Bear'), { level: 5, moon: false })).toBe('Not a form for Druid 5');
  });
});
