// Test fixtures (#72): one sample character of each PHB 2024 Barbarian, Bard and Cleric subclass
// (#65), with typical cantrips and prepared spells (only the ones the level allows). Built with
// subclassSample from testSubclasses.ts. Used by newSubclassTips72.test.ts and
// scripts/screenshots-tactics-subclasses-72.mjs (no JSON imports here, so Node can load it directly).
import type { SubclassSample } from './testSubclasses.ts';

const bardCantrips = ['spell-vicious-mockery', 'spell-true-strike', 'spell-minor-illusion'];
const clericCantrips = ['spell-sacred-flame', 'spell-toll-the-dead', 'spell-guidance'];

export const SUBCLASS_SAMPLES_72: SubclassSample[] = [
  { name: 'Brakka', classId: 'barbarian', subclassId: 'path-of-the-wild-heart', speciesId: 'orc', backgroundId: 'guide', boosts: { str: 2, con: 1 } },
  { name: 'Yggra', classId: 'barbarian', subclassId: 'path-of-the-world-tree', speciesId: 'goliath', backgroundId: 'soldier', boosts: { str: 2, con: 1 } },
  { name: 'Sister Vane', classId: 'barbarian', subclassId: 'path-of-the-zealot', speciesId: 'human', backgroundId: 'acolyte', boosts: { str: 2, con: 1 } },
  {
    name: 'Pirouette',
    classId: 'bard',
    subclassId: 'college-of-dance',
    speciesId: 'elf',
    backgroundId: 'entertainer',
    boosts: { dex: 2, cha: 1 },
    cantrips: bardCantrips,
    prepared: ['spell-healing-word', 'spell-faerie-fire', 'spell-dissonant-whispers', 'spell-hold-person', 'spell-hypnotic-pattern', 'spell-greater-invisibility'],
  },
  {
    name: 'Lady Mirelle',
    classId: 'bard',
    subclassId: 'college-of-glamour',
    speciesId: 'tiefling',
    backgroundId: 'noble',
    boosts: { cha: 2, dex: 1 },
    cantrips: bardCantrips,
    prepared: ['spell-healing-word', 'spell-sleep', 'spell-dissonant-whispers', 'spell-hold-person', 'spell-suggestion', 'spell-hypnotic-pattern'],
  },
  {
    name: 'Skald Arne',
    classId: 'bard',
    subclassId: 'college-of-valor',
    speciesId: 'human',
    backgroundId: 'soldier',
    boosts: { cha: 2, str: 1 },
    cantrips: bardCantrips,
    prepared: ['spell-healing-word', 'spell-cure-wounds', 'spell-heroism', 'spell-hold-person', 'spell-shatter', 'spell-hypnotic-pattern'],
  },
  {
    name: 'Brother Sol',
    classId: 'cleric',
    subclassId: 'light-domain',
    speciesId: 'dwarf',
    backgroundId: 'acolyte',
    boosts: { wis: 2, con: 1 },
    cantrips: clericCantrips,
    prepared: ['spell-bless', 'spell-healing-word', 'spell-guiding-bolt', 'spell-spiritual-weapon', 'spell-spirit-guardians', 'spell-revivify'],
  },
  {
    name: 'Whisper',
    classId: 'cleric',
    subclassId: 'trickery-domain',
    speciesId: 'halfling',
    backgroundId: 'charlatan',
    boosts: { wis: 2, dex: 1 },
    cantrips: clericCantrips,
    prepared: ['spell-bless', 'spell-healing-word', 'spell-cure-wounds', 'spell-sanctuary', 'spell-hold-person', 'spell-spirit-guardians'],
  },
  {
    name: 'Captain Ilsa',
    classId: 'cleric',
    subclassId: 'war-domain',
    speciesId: 'human',
    backgroundId: 'soldier',
    boosts: { wis: 2, str: 1 },
    cantrips: clericCantrips,
    prepared: ['spell-bless', 'spell-healing-word', 'spell-hold-person', 'spell-aid', 'spell-spirit-guardians', 'spell-revivify'],
  },
];
