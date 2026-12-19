import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/preact';
import spellsRaw from '../../public/data/spells.json?raw';
import type { CardFile } from '../data/cardSchema';
import { RulesText, parseBlocks } from './RulesText';

afterEach(cleanup);

describe('parseBlocks', () => {
  it('splits paragraphs, bullet lists and tables', () => {
    const blocks = parseBlocks(
      'First line\nsame paragraph.\n\n- one\n- two\n\n| A | B |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |',
    );
    expect(blocks).toEqual([
      { kind: 'p', text: 'First line same paragraph.' },
      { kind: 'ul', items: ['one', 'two'] },
      { kind: 'table', head: ['A', 'B'], rows: [['1', '2'], ['3', '4']] },
    ]);
  });
});

describe('RulesText', () => {
  it('renders bold, italic and nested emphasis as elements, not markup', () => {
    const { container } = render(
      <RulesText text={'**Bold.** plain _italic_ and _**Both.**_ keep snake_case_word'} />,
    );
    expect(container.querySelector('p > strong')?.textContent).toBe('Bold.');
    expect(container.querySelector('p > em')?.textContent).toBe('italic');
    expect(container.querySelector('em > strong')?.textContent).toBe('Both.');
    expect(container.textContent).toContain('snake_case_word');
    expect(container.textContent).not.toContain('**');
  });

  it('does not render HTML from the text', () => {
    const { container } = render(<RulesText text={'<img src=x onerror=alert(1)> hi'} />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toContain('<img');
  });

  it('renders tables in a focusable, labelled scroll region', () => {
    const { container } = render(<RulesText label="Teleport" text={'| A | B |\n| --- | --- |\n| 1 | 2 |'} />);
    const region = container.querySelector('[role="region"]');
    expect(region?.getAttribute('aria-label')).toBe('Table in Teleport');
    expect(region?.getAttribute('tabindex')).toBe('0');
    expect(container.querySelectorAll('th[scope="col"]')).toHaveLength(2);
    expect(container.querySelectorAll('tbody td')).toHaveLength(2);
  });

  it('renders every spell without leftover Markdown syntax', () => {
    const { cards } = JSON.parse(spellsRaw) as CardFile;
    expect(cards.length).toBeGreaterThan(300);
    for (const card of cards) {
      const { container, unmount } = render(<RulesText text={card.fullText} />);
      const text = container.textContent ?? '';
      expect(text, card.id).not.toMatch(/\*\*|\|\s*---|^\s*- /m);
      expect(text.includes(' _') || text.startsWith('_'), `${card.id} has a stray underscore`).toBe(false);
      unmount();
    }
  });
});
