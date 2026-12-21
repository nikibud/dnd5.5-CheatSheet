// @vitest-environment node
// Checks the committed spell data (public/data/spells.json) against the issue #2 criteria.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CardFile } from '../src/data/cardSchema.ts';
import { validateCardFile } from '../src/data/validateCards.ts';

const data = JSON.parse(
  readFileSync(new URL('../public/data/spells.json', import.meta.url), 'utf8'),
) as CardFile;
const byName = new Map(data.cards.map((c) => [c.name, c]));
const srd52 = data.cards.filter((c) => c.source === 'SRD 5.2');
const srd51 = data.cards.filter((c) => c.source === 'SRD 5.1 (2014)');

describe('public/data/spells.json', () => {
  it('passes schema validation', () => {
    expect(validateCardFile(data)).toEqual([]);
  });

  it('contains all 339 SRD 5.2.1 spells', () => {
    expect(srd52).toHaveLength(339);
    expect(srd52.filter((c) => c.level === 0)).toHaveLength(27);
    for (const name of ['Fireball', 'Cure Wounds', 'Wish', 'Eldritch Blast', 'Divine Smite', 'Hex'])
      expect(byName.get(name)?.source).toBe('SRD 5.2');
  });

  it('gives every card a summary and full text, and the summary is not copied text', () => {
    for (const c of data.cards) {
      expect(c.summary.trim().length, c.id).toBeGreaterThan(10);
      expect(c.fullText.trim().length, c.id).toBeGreaterThan(20);
      expect(c.fullText.includes(c.summary), c.id).toBe(false);
    }
  });

  it('#60: has no 2014 spell left, since every SRD 5.1 spell has a 2024 version', () => {
    expect(srd51).toEqual([]);
    // Branding Smite: PHB 2024 version, our own summary in data/extra/.
    expect(byName.get('Branding Smite')).toMatchObject({ id: 'spell-branding-smite', source: 'PHB 2024', tags: [], level: 2 });
    // Feeblemind became Befuddlement (SRD 5.2).
    expect(byName.has('Feeblemind')).toBe(false);
    expect(byName.get('Befuddlement')?.source).toBe('SRD 5.2');
  });

  it('#60: knows the PHB names of spells the SRD renamed', () => {
    expect(byName.get('Arcane Hand')?.aliases).toEqual(["Bigby's Hand"]);
    expect(byName.get('Tiny Hut')?.aliases).toEqual(["Leomund's Tiny Hut"]);
  });

  it('maps casting times to action costs', () => {
    expect(byName.get('Shield')?.actionCost).toBe('reaction');
    expect(byName.get('Healing Word')?.actionCost).toBe('bonus-action');
    expect(byName.get('Fireball')?.actionCost).toBe('action');
    expect(byName.get('Alarm')?.actionCost).toBe('longer');
  });

  it('keeps concentration, rituals, components and formatting', () => {
    const bless = byName.get('Bless');
    expect(bless?.concentration).toBe(true);
    expect(bless?.duration).toBe('Concentration, up to 1 minute');
    expect(byName.get('Detect Magic')?.spell?.ritual).toBe(true);
    expect(byName.get('Fireball')?.spell?.material).toBeTruthy();
    expect(byName.get('Confusion')?.fullText).toContain('| 1d10 | Behavior for the Turn |');
    expect(byName.get('Alarm')?.fullText).toContain('\n\n**Audible Alarm.**');
    expect(byName.get('Fire Bolt')?.fullText).toContain('**Cantrip Upgrade.**');
    expect(byName.get('Summon Dragon')?.fullText).toContain('**Draconic Spirit**');
  });

  it('ships the CC-BY attribution with the data', () => {
    expect(data.attribution.join(' ')).toContain('Creative Commons Attribution 4.0');
    expect(data.attribution.join(' ')).toContain('SRD 5.1');
  });
});
