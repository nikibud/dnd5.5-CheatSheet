import { describe, expect, it } from 'vitest';
import type { Card, CardFile } from './cardSchema.ts';
import { SCHEMA_VERSION } from './cardSchema.ts';
import { MAX_SUMMARY_LENGTH, validateCard, validateCardFile } from './validateCards.ts';

const spell = (): Card => ({
  id: 'spell-fire-bolt',
  category: 'spell',
  name: 'Fire Bolt',
  type: 'spell',
  actionCost: 'action',
  castingTime: 'Action',
  range: '120 feet',
  duration: 'Instantaneous',
  concentration: false,
  classes: ['sorcerer', 'wizard'],
  level: 0,
  summary: 'Throw fire.',
  fullText: 'You hurl a mote of fire.',
  source: 'SRD 5.2',
  tags: [],
  spell: { school: 'evocation', ritual: false, components: ['V', 'S'] },
});

const feature = (): Card => ({
  id: 'class-monk-focus-points',
  category: 'class-feature',
  name: "Monk's Focus",
  type: 'passive',
  actionCost: 'none',
  concentration: false,
  uses: { max: { byLevel: { '2': 2, '3': 3 } }, recharge: 'short-rest' },
  classes: ['monk'],
  level: 2,
  summary: 'You have Focus Points.',
  fullText: 'Full text.',
  source: 'SRD 5.2',
  tags: [],
  grantedBy: [{ kind: 'class', id: 'monk', level: 2 }],
});

const file = (cards: unknown[]): CardFile =>
  ({ schemaVersion: SCHEMA_VERSION, attribution: ['SRD 5.2.1, CC-BY-4.0'], cards }) as CardFile;

describe('validateCard', () => {
  it('accepts a complete spell card and a feature card with uses', () => {
    expect(validateCard(spell())).toEqual([]);
    expect(validateCard(feature())).toEqual([]);
  });

  it.each([
    'id',
    'name',
    'summary',
    'fullText',
    'category',
    'type',
    'actionCost',
    'source',
    'concentration',
    'level',
    'classes',
    'tags',
  ] as const)('fails when required field "%s" is missing', (field) => {
    const card: Record<string, unknown> = { ...spell() };
    delete card[field];
    const errors = validateCard(card);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.join('\n')).toContain(field);
  });

  it('fails on empty strings and bad enum values', () => {
    expect(validateCard({ ...spell(), summary: '  ' })).toContain(
      'spell-fire-bolt: missing required field "summary"',
    );
    expect(validateCard({ ...spell(), type: 'free-action' }).join()).toContain('"type"');
    expect(validateCard({ ...spell(), source: 'PHB' }).join()).toContain('"source"');
    expect(validateCard({ ...spell(), classes: ['necromancer'] }).join()).toContain('necromancer');
    expect(validateCard({ ...spell(), id: 'Fire Bolt' }).join()).toContain('kebab-case');
  });

  it('requires spell details for spells', () => {
    const noBlock: Record<string, unknown> = { ...spell() };
    delete noBlock.spell;
    expect(validateCard(noBlock).join()).toContain('"spell" block');
    expect(validateCard({ ...spell(), range: undefined }).join()).toContain('"range"');
    expect(validateCard({ ...spell(), level: 10 }).join()).toContain('0–9');
    expect(
      validateCard({ ...spell(), spell: { school: 'evocation', ritual: false, components: ['M'] } }).join(),
    ).toContain('material');
    expect(validateCard({ ...feature(), spell: spell().spell }).join()).toContain('only spells');
  });

  it('enforces the 2014 tag on SRD 5.1 cards, and only there', () => {
    expect(validateCard({ ...spell(), source: 'SRD 5.1 (2014)' }).join()).toContain('"2014" tag');
    expect(validateCard({ ...spell(), source: 'SRD 5.1 (2014)', tags: ['2014'] })).toEqual([]);
    expect(validateCard({ ...spell(), tags: ['2014'] }).join()).toContain('only SRD 5.1');
  });

  it('limits summary length', () => {
    const summary = 'x'.repeat(MAX_SUMMARY_LENGTH + 1);
    expect(validateCard({ ...spell(), summary }).join()).toContain('max');
  });

  it('validates uses', () => {
    const ok = (uses: unknown) => validateCard({ ...feature(), uses } as Card);
    expect(ok({ max: 1, recharge: 'long-rest', regainOnShortRest: 1 })).toEqual([]);
    expect(ok({ max: 'proficiency-bonus', recharge: 'long-rest' })).toEqual([]);
    expect(ok({ max: { abilityModifier: 'wis', min: 1 }, recharge: 'long-rest' })).toEqual([]);
    expect(ok({ max: 0, recharge: 'long-rest' }).join()).toContain('at least 1');
    expect(ok({ max: 2, recharge: 'dawn' }).join()).toContain('recharge');
    expect(ok({ max: { byLevel: { '25': 1 } }, recharge: 'long-rest' }).join()).toContain('byLevel');
    expect(ok({ recharge: 'long-rest' }).join()).toContain('uses.max');
    expect(ok({ max: 1, recharge: 'long-rest', shortRestFromLevel: 5, label: 'Bardic Inspiration' })).toEqual([]);
    expect(ok({ max: 1, recharge: 'long-rest', shortRestFromLevel: 0 }).join()).toContain('shortRestFromLevel');
    expect(ok({ max: 1, recharge: 'long-rest', label: '' }).join()).toContain('uses.label');
  });

  it('validates spends, optionOf and prerequisite', () => {
    const f = (extra: Record<string, unknown>) => validateCard({ ...feature(), ...extra });
    expect(f({ spends: [{ card: 'feature-monk-monks-focus', amount: 1 }], optionOf: ['x'], prerequisite: 'Level 5+ Warlock' })).toEqual([]);
    expect(f({ spends: [] }).join()).toContain('"spends"');
    expect(f({ spends: [{ card: 'x', amount: 0 }] }).join()).toContain('positive integer');
    expect(f({ optionOf: 'x' }).join()).toContain('"optionOf"');
    expect(f({ prerequisite: '' }).join()).toContain('"prerequisite"');
  });
});

describe('validateCardFile', () => {
  it('accepts a valid file', () => {
    expect(validateCardFile(file([spell(), feature()]))).toEqual([]);
  });

  it('fails on duplicate ids, unknown replacedBy, and bad file shape', () => {
    expect(validateCardFile(file([spell(), spell()]))).toContain('spell-fire-bolt: duplicate id');
    expect(validateCardFile(file([{ ...spell(), replacedBy: 'spell-nope' }])).join()).toContain(
      'unknown id "spell-nope"',
    );
    expect(validateCardFile({ cards: [] }).join()).toContain('schemaVersion');
    expect(validateCardFile({ ...file([]), attribution: [] }).join()).toContain('attribution');
    expect(validateCardFile(null)).toEqual(['data file must be a JSON object']);
  });

  it('checks spends/optionOf links, also against ids from other files', () => {
    const linked = { ...feature(), spends: [{ card: 'feature-pool', amount: 1 }], optionOf: ['feature-parent'] };
    const errors = validateCardFile(file([linked])).join('\n');
    expect(errors).toContain('"spends" points to unknown id "feature-pool"');
    expect(errors).toContain('"optionOf" points to unknown id "feature-parent"');
    expect(validateCardFile(file([linked]), new Set(['feature-pool', 'feature-parent']))).toEqual([]);
  });
});
