import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import spellsRaw from '../../public/data/spells.json?raw';
import featuresRaw from '../../public/data/class-features.json?raw';
import type { Card as CardData, CardFile, CardType } from '../data/cardSchema';
import { SAMPLE_CARDS } from '../data/sampleCards';
import { Card } from './Card';
import { usesText } from './cardFormat';

afterEach(cleanup);

const spells = (JSON.parse(spellsRaw) as CardFile).cards;
const spell = (id: string) => spells.find((c) => c.id === id) as CardData;
const features = (JSON.parse(featuresRaw) as CardFile).cards;
const feature = (id: string) => features.find((c) => c.id === id) as CardData;
const sample = (id: string) => SAMPLE_CARDS.find((c) => c.id === id) as CardData;

describe('Card', () => {
  it('is a button named after the card, collapsed on the front', () => {
    render(<Card card={spell('spell-fireball')} />);
    const button = screen.getByRole('button', { name: 'Fireball' });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    const body = document.getElementById(button.getAttribute('aria-controls')!);
    expect(body).toBeTruthy();
    const hint = document.getElementById(button.getAttribute('aria-describedby')!);
    expect(hint?.textContent).toContain('Tap for full rules');
    // The name is inside a heading so cards are listed in the page outline.
    expect(screen.getByRole('heading', { level: 3, name: 'Fireball' })).toBeTruthy();
  });

  it('shows name, cost, range, duration and summary on the front', () => {
    const card = spell('spell-fireball');
    const { container } = render(<Card card={card} />);
    expect(container.textContent).toContain('Level 3 Evocation');
    expect(container.textContent).toContain('150 feet');
    expect(container.textContent).toContain('Instantaneous');
    expect(screen.getByText(card.summary)).toBeTruthy();
    expect(container.textContent).not.toContain('bat guano'); // full text is on the back
  });

  it('flips to the full rules on click and back again', () => {
    const card = spell('spell-fireball');
    const { container } = render(<Card card={card} />);
    const button = screen.getByRole('button', { name: 'Fireball' });
    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelector('article')?.dataset.face).toBe('back');
    expect(container.textContent).toContain('Flammable objects in the area');
    expect(container.textContent).toContain('bat guano');
    expect(container.textContent).not.toContain(card.summary);
    expect(container.textContent).toContain('Tap for summary');
    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(screen.getByText(card.summary)).toBeTruthy();
  });

  it('flips with Enter and Space because it is a native button', () => {
    render(<Card card={spell('spell-shield')} />);
    const button = screen.getByRole('button', { name: 'Shield' });
    // A native <button type="button"> turns Enter/Space into a click in browsers; jsdom does not
    // synthesize that, so check the element type and then the click path.
    expect(button.tagName).toBe('BUTTON');
    expect(button.getAttribute('type')).toBe('button');
    button.focus();
    expect(document.activeElement).toBe(button);
    fireEvent.keyDown(button, { key: 'Enter' });
    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyUp(button, { key: ' ' });
    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(button); // focus stays put after flipping
  });

  it('can start on the back', () => {
    render(<Card card={spell('spell-wish')} defaultFlipped />);
    expect(screen.getByRole('button', { name: 'Wish' }).getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText(/mightiest spell a mortal can cast/)).toBeTruthy();
  });

  it.each<[string, CardType, string]>([
    ['spell-fireball', 'spell', 'Spell'],
    ['sample-breath-weapon', 'action', 'Action'],
    ['sample-wild-shape', 'bonus-action', 'Bonus Action'],
    ['sample-uncanny-dodge', 'reaction', 'Reaction'],
    ['sample-darkvision', 'passive', 'Passive'],
  ])('%s shows a %s label and icon, not only a colour', (id, type, label) => {
    const card = id.startsWith('spell-') ? spell(id) : sample(id);
    const { container } = render(<Card card={card} />);
    const article = container.querySelector('article')!;
    expect(article.classList.contains(`card--${type}`)).toBe(true);
    const tag = container.querySelector('.card-type')!;
    expect(tag.textContent).toBe(label);
    expect(tag.querySelector('svg[aria-hidden="true"]')).toBeTruthy();
  });

  it('shows the 2014 tag on both sides of an SRD 5.1 card', () => {
    render(<Card card={feature('feature-warlock-invocation-beast-speech-2014')} />);
    expect(screen.getByText('2014 rules')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Beast Speech' }));
    expect(screen.getByText('2014 rules')).toBeTruthy();
    expect(screen.getByText('SRD 5.1 (2014)')).toBeTruthy();
  });

  it('#60: shows a solid "2022" or "Playtest" tag for other books, and none for PHB 2024', () => {
    const base = spell('spell-fireball');
    const { container } = render(<Card card={{ ...base, source: 'MotM 2022' }} />);
    const tag2022 = container.querySelector('.card-tag')!;
    expect(tag2022.textContent).toBe('2022');
    expect(tag2022.classList.contains('card-tag--2022')).toBe(true);
    cleanup();
    const playtest = render(<Card card={{ ...base, source: 'UA 2025' }} />).container.querySelector('.card-tag')!;
    expect(playtest.textContent).toBe('Playtest');
    expect(playtest.classList.contains('card-tag--playtest')).toBe(true);
    cleanup();
    expect(render(<Card card={spell('spell-branding-smite')} />).container.querySelector('.card-tag')).toBeNull();
  });

  it('#60: lists the PHB name on the back of a spell the SRD renamed', () => {
    render(<Card card={spell('spell-arcane-hand')} defaultFlipped />);
    expect(screen.getByText('Also called')).toBeTruthy();
    expect(screen.getByText("Bigby's Hand")).toBeTruthy();
  });

  it('shows the Custom tag and no tag on SRD 5.2 cards', () => {
    render(<Card card={sample('sample-custom-lucky-coin')} />);
    expect(screen.getByText('Custom')).toBeTruthy();
    cleanup();
    const { container } = render(<Card card={spell('spell-fireball')} />);
    expect(container.querySelector('.card-tag')).toBeNull();
  });

  it('shows uses on the front', () => {
    const { container } = render(<Card card={sample('sample-wild-shape')} />);
    expect(container.textContent).toContain('2 at 2nd level, 3 at 6th level, 4 at 17th level');
  });

  it('renders tables on the back', () => {
    const { container } = render(<Card card={spell('spell-teleport')} defaultFlipped />);
    expect(container.querySelector('table')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Table in Teleport' })).toBeTruthy();
  });
});

describe('usesText', () => {
  it.each([
    [{ max: 1, recharge: 'long-rest' }, 'Once per Long Rest'],
    [{ max: 2, recharge: 'short-rest' }, '2 times per Short or Long Rest'],
    [{ max: 'proficiency-bonus', recharge: 'long-rest' }, 'Proficiency Bonus times per Long Rest'],
    [{ max: { abilityModifier: 'wis' }, recharge: 'long-rest' }, 'Wisdom modifier times (min 1) per Long Rest'],
    [
      { max: { byLevel: { '6': 3, '2': 2 } }, recharge: 'long-rest', regainOnShortRest: 1 },
      '2 at 2nd level, 3 at 6th level (per Long Rest); regain 1 on a Short Rest',
    ],
    [{ max: { byLevel: { '3': 4, '4': 5, '5': 6, '6': 7 } }, recharge: 'long-rest' }, 'level + 1 (from 3rd level) (per Long Rest)'],
    [
      { max: { byLevel: { '3': 6, '4': 8, '5': 10, '6': 12 } }, recharge: 'long-rest', plusAbilityModifier: 'int' },
      '2 × level + Intelligence modifier (from 3rd level) (per Long Rest)',
    ],
  ] as const)('%j → %s', (uses, text) => {
    expect(usesText(uses as never)).toBe(text);
  });
});
