import { describe, expect, it } from 'vitest';
import { REPLACED_CARD_IDS, currentCardId, currentCardIds, withCurrentKeys } from './idMigrations.ts';
import { migrate, type CharacterRecord } from '../character/schema.ts';
import { exportJson, parseExport, unknownIds } from '../character/exportImport.ts';
import { fullRecord } from '../character/testRecord.ts';
import { data } from '../character/testData.ts';
import { validateEditions } from './validateCards.ts';
import type { Card } from './cardSchema.ts';

describe('REPLACED_CARD_IDS (#60)', () => {
  it('renames old ids, leaves others alone, and drops duplicates a rename makes', () => {
    expect(currentCardId('feat-dueling-2014')).toBe('feat-dueling');
    expect(currentCardId('spell-fireball')).toBe('spell-fireball');
    expect(currentCardId('toString')).toBe('toString');
    const list = ['spell-fireball'];
    expect(currentCardIds(list)).toBe(list);
    expect(currentCardIds(['feature-warlock-invocation-pact-of-the-tome', 'feature-warlock-invocation-book-of-ancient-secrets-2014'])).toEqual([
      'feature-warlock-invocation-pact-of-the-tome',
    ]);
  });

  it('renames object keys without letting "__proto__" set the prototype', () => {
    const plain = { a: 1 };
    expect(withCurrentKeys(plain)).toBe(plain);
    const odd = JSON.parse('{"__proto__": 1, "spell-branding-smite-2014": {"spent": 1}}') as Record<string, unknown>;
    const out = withCurrentKeys(odd);
    expect(Object.keys(out)).toEqual(['__proto__', 'spell-branding-smite']);
    expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
  });

  it('every new id is a real card and no old id is one', () => {
    for (const [old, now] of Object.entries(REPLACED_CARD_IDS)) {
      expect(data.cards.has(old), old).toBe(false);
      expect(data.cards.has(now), now).toBe(true);
    }
  });
});

describe('a saved character holding replaced 2014 ids (#60)', () => {
  const old = (): CharacterRecord => {
    const r = fullRecord();
    return {
      ...r,
      classId: 'paladin',
      features: [...r.features, 'feat-dueling-2014'],
      choices: { ...r.choices, classOptions: { 'feature-paladin-fighting-style': ['feat-protection-2014'] } },
      spells: { cantrips: [], prepared: ['spell-branding-smite-2014', 'spell-bless'], extra: [] },
      resources: { ...r.resources, 'spell-branding-smite-2014': { spent: 1 } },
      levelHistory: [
        {
          level: 2,
          at: r.createdAt,
          gained: ['feat-dueling-2014'],
          undo: { level: 1, subclassId: null, rulesVersion: 1, choices: r.choices, spells: { cantrips: [], prepared: ['spell-feeblemind-2014'], extra: [] }, features: ['feat-protection-2014'] },
        },
      ],
    };
  };

  it('loads with the 2024 cards everywhere', () => {
    const r = migrate(old());
    expect(r.features).toContain('feat-dueling');
    expect(r.features).not.toContain('feat-dueling-2014');
    expect(r.choices.classOptions).toEqual({ 'feature-paladin-fighting-style': ['feat-protection'] });
    expect(r.spells.prepared).toEqual(['spell-branding-smite', 'spell-bless']);
    expect(r.resources['spell-branding-smite']).toEqual({ spent: 1 });
    expect(r.levelHistory[0].gained).toEqual(['feat-dueling']);
    expect(r.levelHistory[0].undo?.spells.prepared).toEqual(['spell-befuddlement']);
    expect(r.levelHistory[0].undo?.features).toEqual(['feat-protection']);
    expect(unknownIds(r, data)).toEqual([]);
  });

  it('an old export file imports with the 2024 cards', () => {
    const r = parseExport(exportJson(old()));
    expect(r.spells.prepared).toEqual(['spell-branding-smite', 'spell-bless']);
    expect(r.choices.classOptions['feature-paladin-fighting-style']).toEqual(['feat-protection']);
  });

  it('a character without old ids comes back unchanged', () => {
    const r = fullRecord();
    expect(migrate(r)).toEqual(r);
  });
});

describe('validateEditions (#60)', () => {
  const card = (over: Partial<Card>): Card => ({
    id: 'x',
    category: 'spell',
    name: 'X',
    type: 'spell',
    actionCost: 'action',
    concentration: false,
    classes: [],
    level: 1,
    summary: 's',
    fullText: 't',
    source: 'SRD 5.2',
    tags: [],
    ...over,
  });
  const now = Object.values(REPLACED_CARD_IDS).map((id) => card({ id, name: id }));

  it('passes when every replaced id points to a card and no 2014 twin is left', () => {
    expect(validateEditions(now)).toEqual([]);
  });

  it('flags a 2014 card with a 2024 version, a replacedBy, and a replaced id that is still a card', () => {
    const errors = validateEditions([
      ...now,
      card({ id: 'spell-thing', name: 'Thing' }),
      card({ id: 'spell-thing-2014', name: 'Thing', source: 'SRD 5.1 (2014)', tags: ['2014'] }),
      card({ id: 'spell-old-2014', name: 'Old', source: 'SRD 5.1 (2014)', tags: ['2014'], replacedBy: 'spell-thing' }),
      card({ id: 'feat-dueling-2014', name: 'Dueling 2014', category: 'feat' }),
    ]);
    expect(errors).toEqual([
      'spell-thing-2014: 2014 card has a 2024 version (spell-thing); remove it and add it to REPLACED_CARD_IDS',
      'spell-old-2014: replaced by spell-thing; remove it and add it to REPLACED_CARD_IDS',
      'REPLACED_CARD_IDS: feat-dueling-2014 is still a card',
    ]);
  });

  it('does not compare species traits by name (Half-Elf Darkvision is not a version of Elf Darkvision)', () => {
    const traits = [
      card({ id: 'species-elf-darkvision', name: 'Darkvision', category: 'species-trait', type: 'passive' }),
      card({ id: 'species-half-elf-darkvision-2014', name: 'Darkvision', category: 'species-trait', type: 'passive', source: 'SRD 5.1 (2014)', tags: ['2014'] }),
    ];
    expect(validateEditions([...now, ...traits])).toEqual([]);
  });
});
