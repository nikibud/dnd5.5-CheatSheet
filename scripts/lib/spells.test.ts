// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Bits2014Spell, Bits2024Spell, Open5eSpell } from './spells.ts';
import {
  actionCostOf,
  applyLabels,
  boldLabels,
  boldLeadingHeading,
  buildSpellCards,
  formatDuration,
  fullText2024,
  normalizeCastingTime,
  splitBullets,
  toBlocks,
} from './spells.ts';

const ref = (index: string) => ({ index, name: index });

const s2024 = (over: Partial<Bits2024Spell> = {}): Bits2024Spell => ({
  index: 'test-bolt',
  name: 'Test Bolt',
  level: 1,
  school: ref('evocation'),
  classes: [ref('wizard')],
  casting_time: 'Action',
  ritual: false,
  range: '60 feet',
  components: ['V', 'S'],
  duration: 'Instantaneous',
  concentration: false,
  description: 'A bolt.',
  ...over,
});

const o5e = (index: string, over: Partial<Open5eSpell['fields']> = {}): Open5eSpell => ({
  pk: `srd-2024_${index}`,
  fields: {
    name: 'Test Bolt',
    desc: 'A bolt.',
    level: 1,
    ritual: false,
    concentration: false,
    classes: ['srd-2024_wizard'],
    ...over,
  },
});

const s2014 = (over: Partial<Bits2014Spell> = {}): Bits2014Spell => ({
  index: 'old-smite',
  name: 'Old Smite',
  level: 2,
  school: ref('evocation'),
  classes: [ref('paladin')],
  casting_time: '1 bonus action',
  ritual: false,
  range: 'Self',
  components: ['V'],
  duration: 'Up to 1 minute',
  concentration: true,
  desc: ['Smite.'],
  higher_level: ['More smite.'],
  ...over,
});

describe('field helpers', () => {
  it('maps casting times to action costs', () => {
    expect(actionCostOf('Action')).toBe('action');
    expect(actionCostOf('Bonus Action, which you take immediately after hitting')).toBe('bonus-action');
    expect(actionCostOf('Reaction, which you take when you fall')).toBe('reaction');
    expect(actionCostOf('Action (Overgrowth) or 8 hours (Enrichment)')).toBe('action');
    expect(actionCostOf('1 minute')).toBe('longer');
    expect(actionCostOf('1 bonus action')).toBe('bonus-action');
  });

  it('normalises 2014 casting times and restores "Concentration," in durations', () => {
    expect(normalizeCastingTime('1 bonus action')).toBe('Bonus Action');
    expect(normalizeCastingTime('1 reaction, which you take when…')).toBe('Reaction, which you take when…');
    expect(normalizeCastingTime('10 minutes')).toBe('10 minutes');
    expect(formatDuration('up to 1 minute', true)).toBe('Concentration, up to 1 minute');
    expect(formatDuration('Up to 1 hour', true)).toBe('Concentration, up to 1 hour');
    expect(formatDuration('Up to 1 hour', false)).toBe('Up to 1 hour');
  });
});

describe('text formatting', () => {
  it('splits paragraphs and builds Markdown tables', () => {
    expect(toBlocks('One.\n  Two.\n1d4 | Effect\n1 | Hot\n2 | Cold\nAfter.')).toEqual([
      'One.',
      'Two.',
      '| 1d4 | Effect |\n| --- | --- |\n| 1 | Hot |\n| 2 | Cold |',
      'After.',
    ]);
  });

  it('turns flattened bullets into a list', () => {
    expect(splitBullets('Pick one: • A thing • B thing')).toEqual(['Pick one:', '- A thing\n- B thing']);
  });

  it('bolds sub-headings taken from Open5e markup', () => {
    const labels = boldLabels('Intro:\n\n**Audible Alarm.** Bell.\n\n**_Mental Alarm._** Ping.');
    expect(labels).toEqual(['Audible Alarm.', 'Mental Alarm.']);
    expect(applyLabels(['Choose: Audible Alarm. Bell. Mental Alarm. Ping.'], labels)).toEqual([
      'Choose:',
      '**Audible Alarm.** Bell.',
      '**Mental Alarm.** Ping.',
    ]);
    // Not split in the middle of a sentence.
    expect(applyLabels(['You gain Resistance. to x'], ['Resistance.'])).toEqual(['You gain Resistance. to x']);
  });

  it('bolds a leading Title Case heading only', () => {
    expect(boldLeadingHeading('Aquatic Adaptation. You sprout gills.')).toBe(
      '**Aquatic Adaptation.** You sprout gills.',
    );
    expect(boldLeadingHeading('You sprout gills. Then more.')).toBe('You sprout gills. Then more.');
  });

  it('adds the higher-level heading and formats stat blocks', () => {
    const text = fullText2024(
      s2024({
        description: 'Summon a thing. Using a Higher-Level Spell Slot. Bigger.',
        higher_level:
          'Use the slot level.\nThing\nLarge Beast, Unaligned\nAC 12\nHP 10\nActions\nBite. Melee Attack Roll: +3. Claw. Melee Attack Roll: +2.',
      }),
    );
    expect(text).toContain('Summon a thing.\n\n**Using a Higher-Level Spell Slot.** Bigger.');
    expect(text).toContain('**Using a Higher-Level Spell Slot.** Use the slot level.');
    expect(text).toContain('**Thing**\n\n_Large Beast, Unaligned_\n\n**AC** 12');
    expect(text).toContain('_**Bite.**_ Melee Attack Roll: +3.\n\n_**Claw.**_ Melee Attack Roll: +2.');
    expect(fullText2024(s2024({ level: 0, higher_level: 'More at level 5.' }))).toContain(
      '**Cantrip Upgrade.** More at level 5.',
    );
  });
});

describe('buildSpellCards', () => {
  const summaries = {
    'spell-test-bolt': 'Zap.',
    'spell-old-smite-2014': 'Old.',
    'spell-test-strike': 'Strike.',
  };

  it('builds 2024 cards and adds 2014 cards only for spells missing from 2024', () => {
    const result = buildSpellCards({
      bits2024: [s2024()],
      open5e2024: [o5e('test-bolt')],
      bits2014: [s2014(), s2014({ index: 'test-bolt', name: 'Test bolt' })],
      summaries,
    });
    expect(result.errors).toEqual([]);
    expect(result.count2024).toBe(1);
    expect(result.count2014).toBe(1);
    const [bolt, smite] = result.file.cards;
    expect(bolt).toMatchObject({ id: 'spell-test-bolt', source: 'SRD 5.2', tags: [], summary: 'Zap.' });
    expect(smite).toMatchObject({
      id: 'spell-old-smite-2014',
      source: 'SRD 5.1 (2014)',
      tags: ['2014'],
      castingTime: 'Bonus Action',
      actionCost: 'bonus-action',
      duration: 'Concentration, up to 1 minute',
    });
    expect(smite.fullText).toBe('Smite.\n\n**At Higher Levels.** More smite.');
    expect(result.unusedSummaries).toEqual(['spell-test-strike']);
  });

  it('reports disagreements between the two 2024 sources and missing summaries', () => {
    const result = buildSpellCards({
      bits2024: [s2024()],
      open5e2024: [o5e('test-bolt', { level: 2, classes: ['srd-2024_cleric'] })],
      bits2014: [],
      summaries: {},
    });
    expect(result.errors).toEqual([
      'Test Bolt: level differs (2)',
      'Test Bolt: classes differ (cleric)',
      'spell-test-bolt: no summary in data/summaries/spells.json',
    ]);
    expect(result.missingSummaries).toEqual(['spell-test-bolt']);
  });
});
