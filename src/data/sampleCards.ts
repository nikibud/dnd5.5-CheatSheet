// SAMPLE CARDS — for the card preview screen (#/cards-preview) and tests only.
// They are NOT app data: real class, species and background cards come from #3. The wording
// here is a short paraphrase written for the preview, every card is tagged "sample", and ids
// start with "sample-" so they can't collide with real card ids.
import type { Card } from './cardSchema.ts';

export const SAMPLE_CARDS: Card[] = [
  {
    id: 'sample-breath-weapon',
    category: 'species-trait',
    name: 'Breath Weapon',
    type: 'action',
    actionCost: 'action',
    range: '15-foot Cone or 30-foot Line',
    concentration: false,
    uses: { max: 'proficiency-bonus', recharge: 'long-rest' },
    classes: [],
    level: 1,
    summary:
      'Instead of one attack, breathe out your dragon element. Everyone in the area makes a Dex save or takes 1d10 damage (half on a success).',
    fullText:
      'When you take the Attack action on your turn, you can replace one of your attacks with an exhalation of magical energy in either a 15-foot Cone or a 30-foot Line that is 5 feet wide (choose the shape each time).\n\nEach creature in that area must make a Dexterity saving throw (DC 8 plus your Constitution modifier and Proficiency Bonus). On a failed save, a creature takes 1d10 damage of the type determined by your Draconic Ancestry. On a successful save, it takes half as much damage.\n\n**Damage by Level.** The damage increases as you level up:\n\n| Character level | Damage |\n|---|---|\n| 1st | 1d10 |\n| 5th | 2d10 |\n| 11th | 3d10 |\n| 17th | 4d10 |',
    source: 'SRD 5.2',
    tags: ['sample'],
    grantedBy: [{ kind: 'species', id: 'dragonborn' }],
  },
  {
    id: 'sample-wild-shape',
    category: 'class-feature',
    name: 'Wild Shape',
    type: 'bonus-action',
    actionCost: 'bonus-action',
    duration: 'Up to half your Druid level in hours',
    concentration: false,
    uses: { max: { byLevel: { '2': 2, '6': 3, '17': 4 } }, recharge: 'long-rest', regainOnShortRest: 1 },
    classes: ['druid'],
    level: 2,
    summary:
      'As a Bonus Action, turn into a beast you know. You keep your mind, but use the beast’s body until the time runs out or you change back.',
    fullText:
      'As a Bonus Action, you shape-shift into a Beast form that you have learned for this feature. You stay in that form for a number of hours equal to half your Druid level, or until you use Wild Shape again, have the Incapacitated condition, or die. You can also leave the form early as a Bonus Action.\n\n**Number of Uses.** You can use Wild Shape twice. You regain one expended use when you finish a Short Rest, and you regain all expended uses when you finish a Long Rest. You gain more uses at higher Druid levels.\n\n**Rules While Shape-Shifted.**\n\n- You gain a number of Temporary Hit Points equal to your Druid level.\n- Your game statistics are replaced by the Beast’s, but you keep your personality, memories and Intelligence, Wisdom and Charisma scores.\n- You can’t cast spells, but shape-shifting doesn’t break your Concentration.',
    source: 'SRD 5.2',
    tags: ['sample'],
    grantedBy: [{ kind: 'class', id: 'druid', level: 2 }],
  },
  {
    id: 'sample-uncanny-dodge',
    category: 'class-feature',
    name: 'Uncanny Dodge',
    type: 'reaction',
    actionCost: 'reaction',
    concentration: false,
    classes: ['rogue'],
    level: 5,
    summary: 'When an attacker you can see hits you, use your Reaction to take only half the damage.',
    fullText:
      'When an attacker that you can see hits you with an attack roll, you can take a Reaction to halve the attack’s damage against you (round down).',
    source: 'SRD 5.2',
    tags: ['sample'],
    grantedBy: [{ kind: 'class', id: 'rogue', level: 5 }],
  },
  {
    id: 'sample-darkvision',
    category: 'species-trait',
    name: 'Darkvision',
    type: 'passive',
    actionCost: 'none',
    range: '60 feet',
    concentration: false,
    classes: [],
    level: 1,
    summary: 'You can see in the dark up to 60 feet, in shades of gray, as if it were dim light.',
    fullText:
      'You have Darkvision with a range of 60 feet. Within that range, you can see in Dim Light as if it were Bright Light, and in Darkness as if it were Dim Light. You can’t discern color in Darkness, only shades of gray.',
    source: 'SRD 5.2',
    tags: ['sample'],
    grantedBy: [{ kind: 'species', id: 'dwarf' }],
  },
  {
    id: 'sample-custom-lucky-coin',
    category: 'item',
    name: 'Grandmother’s Lucky Coin',
    type: 'reaction',
    actionCost: 'reaction',
    concentration: false,
    uses: { max: 1, recharge: 'long-rest' },
    classes: [],
    level: 1,
    summary: 'A homebrew example: once per day, reroll a failed saving throw and use the new roll.',
    fullText:
      'A player-made card (#12). When you fail a saving throw, you can take a Reaction to flip the coin and reroll the save. You must use the new roll.\n\n_Once used, the coin stays cold until you finish a Long Rest._',
    source: 'Custom',
    tags: ['sample'],
  },
];

/**
 * #60: stand-ins that show the "2022" and "Playtest" source tags on the card preview until the
 * real Tabaxi (#64) and Psion (#69) cards exist. Short paraphrases written for the preview.
 */
export const SOURCE_SAMPLE_CARDS: Card[] = [
  {
    id: 'sample-feline-agility',
    category: 'species-trait',
    name: 'Feline Agility',
    type: 'passive',
    actionCost: 'none',
    concentration: false,
    classes: [],
    level: 1,
    summary: 'Sample Tabaxi trait: once in a while, double your Speed for a turn. It comes back after a turn where you stay put.',
    fullText:
      'When you move on your turn, you can double your Speed until the end of that turn. You can do this again only after a turn in which you move 0 feet.',
    source: 'MotM 2022',
    tags: ['sample'],
  },
  {
    id: 'sample-telepathic-connection',
    category: 'class-feature',
    name: 'Telepathic Connection',
    type: 'bonus-action',
    actionCost: 'bonus-action',
    concentration: false,
    classes: [],
    level: 1,
    summary: 'Sample Psion feature: telepathy out to 30 feet. As a Bonus Action, roll a Psionic Energy Die to reach farther for an hour.',
    fullText:
      'You can speak telepathically to a creature within 30 feet of you.\n\nAs a Bonus Action, roll a Psionic Energy Die: for 1 hour the range grows by 10 feet times the roll. The first time after a Long Rest costs no die; later uses spend one.',
    source: 'UA 2025',
    tags: ['sample'],
  },
];
