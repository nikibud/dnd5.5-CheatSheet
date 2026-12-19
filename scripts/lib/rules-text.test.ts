import { describe, expect, it } from 'vitest';
import {
  changePoints,
  extractSection,
  numbersIn,
  slashTablesToMarkdown,
  similarity,
  slug,
  splitHeadingSections,
  toCardBlocks,
  toCardText,
  underscoreItalics,
} from './rules-text.ts';

describe('rules text helpers', () => {
  it('slugs names', () => {
    expect(slug("Monk's Focus")).toBe('monks-focus');
    expect(slug('Improved Brutal Strike (Enhanced)')).toBe('improved-brutal-strike-enhanced');
  });

  it('converts the source Markdown into card blocks', () => {
    const md = [
      'Intro line.',
      'Second line, own paragraph.',
      '',
      'Table: Beast Shapes',
      '',
      '|Druid Level|Known Forms|',
      '|---|---|',
      '|2|4|',
      '',
      '- **Temporary Hit Points.** You gain *some*.',
      '- Second item',
      '> ### Sidebar Title',
      '> Sidebar text with *Spell Scroll*.',
    ].join('\n');
    expect(toCardBlocks(md)).toEqual([
      'Intro line.',
      'Second line, own paragraph.',
      '**Beast Shapes**',
      '| Druid Level | Known Forms |\n| --- | --- |\n| 2 | 4 |',
      '- **Temporary Hit Points.** You gain _some_.\n- Second item',
      '**Sidebar Title**',
      'Sidebar text with _Spell Scroll_.',
    ]);
    expect(toCardText('|a|b|\n|1|2|')).toBe('| a | b |\n| --- | --- |\n| 1 | 2 |');
    expect(underscoreItalics('**Bold.** and *italic* and **bold**')).toBe('**Bold.** and _italic_ and **bold**');
  });

  it('splits option lists and run-in sections', () => {
    expect(splitHeadingSections('Intro\n### One\n*Cost: 1*\nText\n### **Two**\nMore')).toEqual([
      { name: 'One', body: '*Cost: 1*\nText' },
      { name: 'Two', body: 'More' },
    ]);
    const blocks = ['Pool text.', '**Divine Spark.** Heal or harm.', 'Extra dice later.', '**Turn Undead.** Scare.'];
    expect(extractSection(blocks, 'Divine Spark')).toEqual(['**Divine Spark.** Heal or harm.', 'Extra dice later.']);
    expect(extractSection(blocks, 'Turn Undead')).toEqual(['**Turn Undead.** Scare.']);
    expect(extractSection(blocks, 'Nope')).toBeUndefined();
  });

  it('turns 5e-bits slash tables into Markdown tables', () => {
    const text = 'Intro.\nNature\'s Ward\nLand Type / Resistance\nArid / Fire\nPolar / Cold';
    expect(toCardText(slashTablesToMarkdown(text))).toBe(
      "Intro.\n\n**Nature's Ward**\n\n| Land Type | Resistance |\n| --- | --- |\n| Arid | Fire |\n| Polar | Cold |",
    );
  });

  it('compresses a level column to change points', () => {
    expect(changePoints([undefined, 2, 2, 2, 2, 3, 3])).toEqual({ 2: 2, 6: 3 });
  });

  it('compares texts from two sources', () => {
    const a = 'You gain this feature again at Rogue levels 8, 10, 12, and 16.';
    const b = 'You gain this feature again at Rogue levels 8, 12, and 16.';
    expect(similarity(a, a.replace(/,/g, ''))).toBe(1);
    expect(similarity('one two three four', 'five six seven eight')).toBe(0);
    expect(numbersIn(a)).not.toBe(numbersIn(b));
    expect(numbersIn('Table: 2 / 4')).toBe('2,4');
  });
});
