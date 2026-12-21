// @vitest-environment node
// #63: every spell of the 2024 Player's Handbook is in the app, on the right class lists.
// data/phb-2024-spell-lists.json holds the PHB 2024 list of each spellcasting class (names only);
// this test diffs it against public/data/spells.json in both directions and prints nothing when
// the two agree. A failure lists the missing or extra spell names per class.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CardFile, ClassId } from '../src/data/cardSchema.ts';
import { validateCardFile } from '../src/data/validateCards.ts';
import { validateExtraFile, type ExtraFile } from './lib/extra-content.ts';

const read = <T>(path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')) as T;
const spells = read<CardFile>('../public/data/spells.json').cards;
const phb = read<{ classes: Record<string, Record<string, string[]>> }>('../data/phb-2024-spell-lists.json').classes;
const extra = read<ExtraFile>('../data/extra/phb-2024-spells.json');
const psion = read<ExtraFile>('../data/extra/psion.json');

const CASTERS: ClassId[] = ['bard', 'cleric', 'druid', 'paladin', 'ranger', 'sorcerer', 'warlock', 'wizard'];

/** "level: name" for each spell of a class, so a wrong level shows up as a missing + extra pair. */
const appList = (cls: ClassId) => spells.filter((c) => c.classes.includes(cls)).map((c) => `${c.level}: ${c.name}`).sort();
const phbList = (cls: ClassId) =>
  Object.entries(phb[cls] ?? {})
    .flatMap(([level, names]) => names.map((n) => `${level}: ${n}`))
    .sort();

describe('PHB 2024 spell coverage (#63)', () => {
  it('has a list for every spellcasting class', () => {
    expect(Object.keys(phb).sort()).toEqual(CASTERS);
  });

  it.each(CASTERS)('%s: no PHB 2024 spell is missing, and none is extra', (cls) => {
    const app = new Set(appList(cls));
    const book = new Set(phbList(cls));
    expect({ missing: [...book].filter((s) => !app.has(s)), extra: [...app].filter((s) => !book.has(s)) }).toEqual({
      missing: [],
      extra: [],
    });
  });

  it('knows all 392 PHB 2024 spells (339 SRD 5.2 + 53 PHB-only)', () => {
    const names = new Set(CASTERS.flatMap((cls) => phbList(cls).map((s) => s.replace(/^\d: /, ''))));
    expect(names.size).toBe(392);
    expect(spells.filter((c) => c.source === 'PHB 2024')).toHaveLength(53);
    // #69: plus the 18 playtest spells of the Psion (data/extra/psion.json).
    expect(spells.filter((c) => c.source === 'UA 2025')).toHaveLength(18);
    expect(spells).toHaveLength(392 + 18);
  });

  it('lets the right classes prepare Thorn Whip, Mind Sliver, Summon Beast and Cloud of Daggers', () => {
    const classesOf = (name: string) => spells.find((c) => c.name === name)?.classes;
    expect(classesOf('Thorn Whip')).toEqual(['druid']);
    expect(classesOf('Mind Sliver')).toEqual(['psion', 'sorcerer', 'warlock', 'wizard']);
    expect(classesOf('Summon Beast')).toEqual(['druid', 'ranger']);
    expect(classesOf('Cloud of Daggers')).toEqual(['bard', 'sorcerer', 'warlock', 'wizard']);
  });

  it('the new spells pass the spell validator and the data/extra rules, with summaries of our own', () => {
    expect(extra.spells).toHaveLength(51);
    expect(validateExtraFile(extra)).toEqual([]);
    expect(validateCardFile({ schemaVersion: 1, attribution: ['our own summaries'], cards: extra.spells ?? [] })).toEqual([]);
    for (const c of extra.spells ?? []) {
      expect(c.source, c.id).toBe('PHB 2024');
      expect(c.fullText.includes(c.summary), c.id).toBe(false);
      // Damage cantrips say how they scale; upcastable leveled spells use the SRD heading.
      if (c.level === 0 && /\d+d\d+/.test(c.fullText)) expect(c.fullText, c.id).toContain('**Cantrip Upgrade.**');
    }
  });
});

// #69: the Psion's list (October 2025 playtest) lives in data/extra/psion.json as names by level.
describe('Psion spell list (#69, playtest)', () => {
  const list = Object.entries(psion.spellList ?? {})
    .flatMap(([level, names]) => names.map((n) => `${level}: ${n}`))
    .sort();

  it('puts exactly the listed spells on the Psion list', () => {
    expect(list).toHaveLength(143);
    const app = new Set(appList('psion'));
    expect({ missing: list.filter((s) => !app.has(s)), extra: [...app].filter((s) => !list.includes(s)) }).toEqual({ missing: [], extra: [] });
  });

  it('has the 18 playtest spells only on the Psion list, with summaries of our own', () => {
    expect(psion.spells).toHaveLength(18);
    expect(validateExtraFile(psion)).toEqual([]);
    expect(validateCardFile({ schemaVersion: 1, attribution: ['our own summaries'], cards: psion.spells ?? [] })).toEqual([]);
    for (const c of psion.spells ?? []) {
      expect(c.source, c.id).toBe('UA 2025');
      expect(c.classes, c.id).toEqual(['psion']);
      expect(c.fullText.includes(c.summary), c.id).toBe(false);
      if (c.level === 0 && /\d+d\d+/.test(c.fullText)) expect(c.fullText, c.id).toContain('**Cantrip Upgrade.**');
    }
  });

  it('leaves the subclass-only Psykinetic spells off the Psion list', () => {
    const classesOf = (name: string) => spells.find((c) => c.name === name)?.classes;
    expect(classesOf('Cloud of Daggers')).not.toContain('psion');
    expect(classesOf('Wall of Force')).not.toContain('psion');
    expect(classesOf('Telekinesis')).toContain('psion');
  });
});
