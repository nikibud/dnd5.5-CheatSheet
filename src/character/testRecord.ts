// Test helper: a saved character with every field filled in (export/import tests, #13).
import { buildRecord, emptyDraft } from './rules.ts';
import type { CharacterRecord } from './schema.ts';
import { data } from './testData.ts';
import { SAMPLE_CARDS } from '../data/sampleCards.ts';

/** A character with every field filled in, including a #7-style PIN hash. */
export function fullRecord(name = 'Mira Thornbloom', id = 'id-mira'): CharacterRecord {
  const base = buildRecord(
    data,
    {
      ...emptyDraft(),
      name,
      classId: 'druid',
      level: 3,
      subclassId: 'circle-of-the-land',
      speciesId: 'elf',
      backgroundId: 'sage',
      choices: { ...emptyDraft().choices, species: { 'species-elf-elven-lineage': 'Wood Elf' }, classOrders: { 'feature-druid-primal-order': 'Magician' } },
      spells: { cantrips: ['spell-druidcraft', 'spell-guidance'], prepared: ['spell-cure-wounds'], extra: [] },
    },
    { id, now: new Date('2026-12-19T10:00:00.000Z') },
  );
  return {
    ...base,
    pin: { algorithm: 'PBKDF2-SHA256', salt: 'c2FsdA==', iterations: 600000, hash: 'aGFzaA==' },
    resources: { 'feature-druid-wild-shape': { spent: 1 }, 'slots:1': { spent: 2 } },
    levelHistory: [{ level: 3, at: '2026-12-19T10:00:00.000Z', gained: ['feature-druid-wild-shape'] }],
    inventory: [
      { id: 'inv-1', name: 'Rope (50 ft)', quantity: 1, notes: 'hemp', equipped: false },
      { id: 'inv-2', name: 'Healing potion', quantity: 3, notes: '', equipped: true },
    ],
    customCards: [{ ...SAMPLE_CARDS[0], id: 'custom-moon-blessing', source: 'Custom', name: 'Moon Blessing' }],
  };
}

