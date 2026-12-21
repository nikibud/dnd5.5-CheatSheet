// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Card, CardFile } from '../src/data/cardSchema.ts';
import type { RulesFile } from '../src/data/rulesSchema.ts';
import { isRulesFile, validateRulesFile } from '../src/data/validateRules.ts';

const read = <T>(name: string) =>
  JSON.parse(readFileSync(new URL(`../public/data/${name}`, import.meta.url), 'utf8')) as T;
const rules = read<RulesFile>('rules.json');
const cards: Card[] = ['class-features.json', 'species.json', 'backgrounds.json', 'feats.json', 'weapon-mastery.json'].flatMap(
  (f) => read<CardFile>(f).cards,
);
const copy = (): RulesFile => structuredClone(rules);

describe('validateRulesFile', () => {
  it('accepts the committed rules.json', () => {
    expect(isRulesFile(rules)).toBe(true);
    expect(isRulesFile({ cards: [] })).toBe(false);
    expect(validateRulesFile(rules, cards)).toEqual([]);
  });

  it('reports missing classes, short level tables and wrong proficiency bonus', () => {
    const r = copy();
    r.classes = r.classes.filter((c) => c.id !== 'monk');
    r.classes[0].levels.pop();
    const errors = validateRulesFile(r);
    expect(errors).toContain('class "monk" is missing');
    expect(errors).toContain('class barbarian: "levels" must have 20 rows');
    const pb = copy();
    pb.classes[0].levels[4].proficiencyBonus = 2;
    expect(validateRulesFile(pb).join()).toContain('proficiencyBonus should be 3');
  });

  it('reports card ids that do not exist', () => {
    const r = copy();
    r.classes[0].levels[0].features.push('feature-nope');
    r.species[0].traits.push('species-nope');
    const errors = validateRulesFile(r, cards).join('\n');
    expect(errors).toContain('unknown card "feature-nope"');
    expect(errors).toContain('unknown card "species-nope"');
  });

  it('reports a pool card whose uses disagree with its table column', () => {
    const r = copy();
    const druid = r.classes.find((c) => c.id === 'druid')!;
    druid.levels[1].resources = { wildShape: 3 };
    expect(validateRulesFile(r, cards).join()).toContain('feature-druid-wild-shape gives 2 uses but the Wild Shape column says 3');
  });

  it('reports subclass feature levels that do not match the class table', () => {
    const r = copy();
    delete r.classes.find((c) => c.id === 'monk')!.levels[5].subclassFeature;
    expect(validateRulesFile(r).join()).toContain('subclass "warrior-of-the-open-hand" has features at 3, 6, 11, 17');
  });

  it('checks spell slot shape, species tags and backgrounds', () => {
    const r = copy();
    r.classes.find((c) => c.id === 'wizard')!.levels[0].spellSlots = [2];
    r.species.find((s) => s.source === 'SRD 5.1 (2014)')!.tags = [];
    r.backgrounds[0].abilityScores = ['str'];
    const errors = validateRulesFile(r).join('\n');
    expect(errors).toContain('"spellSlots" must be 9 integers');
    expect(errors).toContain('the "2014" tag');
    expect(errors).toContain('"abilityScores" must list three abilities');
  });
});
