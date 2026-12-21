// Test helper (#10): a valid saved character of any class and level, spells filled from the class list.
import type { ClassId } from '../data/cardSchema.ts';
import { buildRecord, casting, emptyDraft, masteryCount, masteryWeapons, spellOptions, type Draft } from './rules.ts';
import type { CharacterRecord } from './schema.ts';
import { data } from './testData.ts';

/** A valid saved character of any class and level, with spells filled from the class list. */
export function character(classId: ClassId, level: number, over: Partial<Draft> = {}): CharacterRecord {
  const d: Draft = { ...emptyDraft(), name: `Test ${classId}`, classId, level, speciesId: 'human', backgroundId: 'soldier', ...over };
  const cast = casting(data.rules, classId, level, d.choices, d.subclassId);
  if (cast && !over.spells) {
    const opts = spellOptions(data.spells, cast.list, cast.maxSpellLevel, false);
    d.spells = { cantrips: opts.cantrips.slice(0, cast.cantrips).map((s) => s.id), prepared: opts.spells.slice(0, cast.prepared).map((s) => s.id), extra: [] };
  }
  // #70: the first weapons of the class's mastery list, unless the test sets its own.
  const mastery = masteryCount(data.rules, classId, level);
  if (mastery && !over.choices?.weaponMasteries)
    d.choices = { ...d.choices, weaponMasteries: masteryWeapons(data.rules, classId).slice(0, mastery).map((w) => w.id) };
  return buildRecord(data, d, { id: `id-${classId}-${level}`, now: new Date('2026-12-01T10:00:00.000Z') });
}

