# Fill missing content: full 2024 Player's Handbook + party extras

> Status: in-progress
> Repo: nikibud/dnd5.5-CheatSheet
> Last updated: 2026-12-21

## Summary
The app today holds only the free SRD 5.2 rules plus Circle of the Moon. Nik wants every feat, spell,
species, background, subclass and ability a player can pick in the 2024 Player's Handbook, plus the
extra content his five party members use from other books (Monsters of the Multiverse 2022 and the
October 2025 Psion playtest). Weapon Mastery and Wild Shape beasts become cards too, and every new
subclass gets Tactics tips.

## Goals
- Every option in the 2024 Player's Handbook is pickable in character creation and Level Up and
  browsable in the Library.
- All five party characters can be built from real cards, with no custom cards needed for
  their species, background, class or subclass.
- Cards say where they come from ("PHB 2024", "2022", "Playtest").
- Players can change spells, feats and mastered weapons after creation.
- Weapon Mastery properties show on the cards of characters who mastered a weapon with that property.
- Druids can browse beast stat blocks in the Library.
- Tactics tab has tips for every new subclass.

## Out of scope
- Import files for Barbengal, Elie, King and Nefariousol (Nik said "only tips").
- Species from Monsters of the Multiverse other than Tabaxi and Githzerai.
- Other Psion subclasses from the playtest (only Psykinetic). See Suggestions.
- Wild Shape tracking of known forms or a Transform button (beasts are browse-only).
- A dice roller for the Wild Magic surge table (table is printed on the card only).
- Copying WotC text word for word: all non-SRD content is written as our own short summaries,
  the same way Circle of the Moon was done (data/extra/).

## Party (from the five field guides)
Guides are in `/mnt/project-files/field-guides/` and are the reference for what each character needs.

| Character | Species | Class / subclass | Background (origin feat) |
|---|---|---|---|
| Barbengal | Githzerai (2022) | Psion / Psykinetic (Playtest Oct 2025) | Sage (Magic Initiate) |
| Boris | Orc | Druid / Circle of the Moon | Soldier (Savage Attacker) |
| Elie | White Dragonborn | Sorcerer / Wild Magic | Farmer (Tough) |
| King | Tabaxi (2022) | Fighter / Champion | Soldier (Savage Attacker) |
| Nefariousol | Abyssal Tiefling | Monk / Warrior of Shadow | Criminal (Alert) |

## Gap found (2026-12-21)
- **App has:** 12 classes, 13 subclasses, 11 species (incl. 2014 Half-Elf, Half-Orc), 4 backgrounds,
  341 spells, 19 feats, 295 class-feature cards (Metamagic options included).
- **Missing backgrounds (12):** Artisan, Charlatan, Entertainer, Farmer, Guard, Guide, Hermit,
  Merchant, Noble, Sailor, Scribe, Wayfarer.
- **Missing subclasses (35):**
  - Barbarian: Wild Heart, World Tree, Zealot
  - Bard: Dance, Glamour, Valor
  - Cleric: Knowledge, Light, Trickery, War
  - Druid: Sea, Stars
  - Fighter: Battle Master, Eldritch Knight, Psi Warrior
  - Monk: Mercy, Shadow, Elements
  - Paladin: Ancients, Glory, Vengeance
  - Ranger: Beast Master, Fey Wanderer, Gloom Stalker
  - Rogue: Arcane Trickster, Assassin, Soulknife
  - Sorcerer: Aberrant, Clockwork, Wild Magic
  - Warlock: Archfey, Celestial, Great Old One
  - Wizard: Abjurer, Diviner, Illusionist
- **Missing feats:**
  - Origin: Crafter, Healer, Lucky, Musician, Tavern Brawler, Tough
  - General: Actor, Athlete, Charger, Chef, Crossbow Expert, Crusher, Defensive Duelist,
    Dual Wielder, Durable, Elemental Adept, Fey-Touched, Great Weapon Master, Heavily Armored,
    Heavy Armor Master, Inspiring Leader, Keen Mind, Lightly Armored, Mage Slayer,
    Martial Weapon Training, Medium Armor Master, Moderately Armored, Mounted Combatant, Observant,
    Piercer, Poisoner, Polearm Master, Resilient, Ritual Caster, Sentinel, Shadow-Touched,
    Sharpshooter, Shield Master, Skill Expert, Skulker, Slasher, Speedy, Spell Sniper, Telekinetic,
    Telepathic, War Caster, Weapon Master
  - Fighting styles: Blind Fighting, Interception, Thrown Weapon Fighting, Unarmed Fighting, and
    2024 versions of Dueling and Protection (now 2014 cards)
  - Epic boons: Energy Resistance, Fortitude, Recovery, Skill, Speed
- **Missing spells (about 50 PHB 2024 spells not in SRD),** for example Arcane Gate, Arcane Vigor,
  Aura of Vitality, Beast Sense, Blade Ward, Cloud of Daggers, Crown of Madness, Elemental Weapon,
  Feign Death, Friends, Grasping Vine, Mind Sliver, Power Word Fortify, Summon Aberration,
  Summon Beast, Summon Elemental, Summon Fey, Synaptic Static, Thorn Whip, Thunderclap, Witch Bolt.
  The agent builds the full list by diffing every class spell list in PHB 2024 against the app.
  Some app spells carry SRD names (Arcane Hand = Bigby's Hand, Hideous Laughter, Floating Disk,
  Telepathic Bond, Freezing Sphere, Resilient Sphere, Irresistible Dance).
- **Missing species:** Tabaxi, Githzerai (both 2022).
- **Missing class:** Psion (Playtest) with Psykinetic, Psionic Disciplines, Psionic Energy Dice and
  about 20 playtest spells (e.g. Psionic Blast, Telekinetic Crush, Telekinetic Fling, Ego Whip,
  Mental Prison, Thought Form, Summon Astral Entity, Intellect Fortress).
- **Not cards yet:** Weapon Mastery properties, weapons, Wild Shape beasts.

## Users & flows
### Flow: build a character with new content
1. Player opens character creation and picks Tabaxi, Psion, Farmer, etc.
2. Subclass, feat and spell pickers list the new options with a source tag.
3. Character page shows the new cards in the right tabs, with uses tracked like any other card.

### Flow: pick mastered weapons
1. A Fighter, Barbarian, Paladin, Ranger or Rogue reaches the Weapon Mastery step in creation.
2. They pick weapons up to their mastery count (Fighter 3 at level 1, more at Level Up).
3. The character page shows one card per mastery property those weapons give (no duplicates).
4. Level Up asks for new weapons when the count grows, and allows swapping one.

### Flow: druid browses beasts
1. In the Library, open the Beasts section.
2. Filter by challenge rating, or by "can I Wild Shape into this at level N (Moon or not)".
3. Tap a beast card to flip it and see the full stat block.

## Features
### F1. Source tags and 2014 clean-up — #60
- **Priority:** must
- **Complexity:** low
- **Description:** Every card carries a source. Show a small tag on the card front: "2022" for
  Monsters of the Multiverse, "Playtest" for Unearthed Arcana, nothing extra for PHB 2024/SRD.
  Tagged cards are always shown (no switch). Where a 2014 fallback card now has a 2024 version
  (Dueling, Protection, Branding Smite and any others), replace the 2014 card with the 2024 one,
  following the earlier rule "2014 only when 2024 lacks it". Characters that hold an old 2014 card
  id keep working (id migration).
- **Acceptance criteria:**
  - [ ] Card schema allows source values for PHB 2024, MotM 2022 and UA 2025.
  - [ ] A "2022" and a "Playtest" tag show on the card front, styled unlike the dashed 2014 tag.
  - [ ] No 2014 card remains that has a 2024 version in the app.
  - [ ] A saved character holding a replaced 2014 id loads with the 2024 card.
  - [ ] Search finds spells by PHB names too (e.g. "Bigby" finds Arcane Hand).
- **Depends on:** none

### F2. All feats — #61
- **Priority:** must
- **Complexity:** medium
- **Description:** Add every missing origin feat, general feat, fighting style and epic boon
  listed above, with prerequisites (level, ability, class feature) checked by the feat picker.
  Feats with choices (Resilient ability, Skill Expert skill, Elemental Adept type, Fey-Touched
  spell) ask for them. Feats that grant spells (Fey-Touched, Shadow-Touched, Telekinetic) add those
  spell cards. Tough raises max HP by 2 per level.
- **Acceptance criteria:**
  - [ ] Feat picker lists all 10 origin, all general, all 10 fighting styles and all 12 boons.
  - [ ] Picker hides feats whose prerequisite the character doesn't meet.
  - [ ] Feats with a choice store the choice and show it on the card.
  - [ ] Fey-Touched adds Misty Step plus the chosen spell as cards.
  - [ ] Tough adds 2 HP per level to max HP, including after Level Up.
- **Depends on:** F1

### F3. All backgrounds — #62
- **Priority:** must
- **Complexity:** low
- **Description:** Add the 12 missing backgrounds with skills, tool, three ability options and
  granted origin feat (e.g. Farmer grants Tough).
- **Acceptance criteria:**
  - [ ] Creation lists all 16 backgrounds.
  - [ ] Picking Farmer adds Tough automatically and lets you spread +2/+1 or +1/+1/+1 over Str/Con/Wis.
- **Depends on:** F2 (origin feats)

### F4. All PHB spells — #63
- **Priority:** must
- **Complexity:** medium
- **Description:** Add every PHB 2024 spell the app lacks, on the right class lists, with Use
  button behaviour like existing spells. Update subclass always-prepared lists that reference them.
- **Acceptance criteria:**
  - [ ] A script or test lists PHB 2024 spells per class and finds zero missing.
  - [ ] Thorn Whip, Mind Sliver, Summon Beast and Cloud of Daggers can be prepared by the right classes.
  - [ ] New spells pass the existing spells data validator.
- **Depends on:** F1

### F5. Tabaxi and Githzerai — #64
- **Priority:** must
- **Complexity:** low
- **Description:** Add both species with their traits as cards, tagged "2022", using 2024-style
  ability scores (from background, not species). Githzerai Psionics adds Mage Hand, Shield (level 3)
  and Detect Thoughts (level 5) with one free cast per long rest each and a casting-ability choice.
  Tabaxi gets a Small/Medium choice; Feline Agility shows its recharge rule.
- **Acceptance criteria:**
  - [ ] Both species appear in creation with a "2022" tag.
  - [ ] Githzerai spells appear at the right character levels with a free-cast counter.
  - [ ] Tabaxi Cat's Claws shows as an unarmed attack card.
- **Depends on:** F1

### F6. All subclasses (35) — #65 #66 #67 #68
- **Priority:** must
- **Complexity:** high
- **Description:** Add every missing subclass with its features at the right levels, its spell lists
  (always prepared), resources and choices (e.g. Battle Master maneuvers, Ranger companion stat
  block as a card, Eldritch Knight and Arcane Trickster spellcasting). Wild Magic includes the
  d100 surge table on the card back in our own words (no roll button). Split into four issues:
  Barbarian/Bard/Cleric, Druid/Fighter/Monk, Paladin/Ranger/Rogue, Sorcerer/Warlock/Wizard.
- **Acceptance criteria:**
  - [ ] Each class offers all four PHB subclasses at its subclass level.
  - [ ] Features appear at the right levels in Level Up and on the character page.
  - [ ] Subclass resources (e.g. Superiority Dice, Psionic Energy Dice for Psi Warrior/Soulknife)
        show and reset on the right rest.
  - [ ] Wild Magic card back lists all 50 surge results.
  - [ ] Warrior of Shadow's Shadow Arts adds Darkness and the Darkvision extension.
- **Depends on:** F1, F4 (subclass spells)

### F7. Psion class (Playtest) — #69
- **Priority:** must
- **Complexity:** high
- **Description:** Add Psion as a 13th class from the October 2025 playtest, tagged "Playtest":
  levels 1–20, Psionic Energy Dice resource, Psionic Disciplines (picked at 2, 5 and later),
  Subtle Telekinesis, spellcasting with the Psion spell list (incl. playtest spells), and the
  Psykinetic subclass. Barbengal's guide is the reference.
- **Acceptance criteria:**
  - [ ] Psion is pickable in creation with a "Playtest" tag.
  - [ ] Psionic Energy Dice count and die size follow the level table and reset correctly.
  - [ ] Discipline picker offers the right count per level.
  - [ ] Psykinetic features appear at 3, 6, 10, 14.
  - [ ] Playtest spells carry the "Playtest" tag and sit on the Psion list.
- **Depends on:** F1, F4

### F8. Weapons and Weapon Mastery — #70
- **Priority:** must
- **Complexity:** medium
- **Description:** Add the SRD weapon table (damage, properties, mastery property) and 8 mastery
  property cards (Cleave, Graze, Nick, Push, Sap, Slow, Topple, Vex). Creation and Level Up ask
  martial classes to pick mastered weapons up to their count; the character page shows only the
  property cards those weapons give.
- **Acceptance criteria:**
  - [ ] Fighter level 1 picks 3 weapons; picking Greatsword shows the Graze card.
  - [ ] Two weapons with the same property show one card.
  - [ ] Level Up asks for another weapon when the count rises and allows one swap.
  - [ ] Classes without Weapon Mastery never see the step.
- **Depends on:** none

### F9. Beast cards (browse-only) — #71
- **Priority:** should
- **Complexity:** medium
- **Description:** Add beast stat blocks from the SRD as a new card layout (AC, HP, speed, senses,
  attacks, traits) in a Library "Beasts" section. Filters: challenge rating, and "Wild Shape at
  druid level N" with a Moon toggle. Include at least every beast listed in Boris's guide.
  No tracking, no Transform button.
- **Acceptance criteria:**
  - [ ] Library has a Beasts section with all beasts from Boris's guide.
  - [ ] Wild Shape filter for level 5 Moon shows only beasts the rules allow.
  - [ ] Beast card front shows AC, HP, speed; back shows attacks and traits.
- **Depends on:** none

### F10. Tactics tips for new subclasses — #72 #73 #74 #75
- **Priority:** should
- **Complexity:** medium
- **Description:** Write tips (same format as data/tactics/, docs/tactics-format.md) for every
  subclass added in F6 and for Psion + Psykinetic, roughly 15–30 tips each. Split like F6.
- **Acceptance criteria:**
  - [ ] Every subclass in the app has tips.
  - [ ] Psion shows a Tactics tab.
  - [ ] Tips data passes the tactics validator.
- **Depends on:** F6, F7

### F11. Edit spells, feats and weapons after creation — #76
- **Priority:** must
- **Complexity:** medium
- **Description:** An Edit button on the character page (needs the character's PIN, like other
  changes) opens the creation pickers for spells (cantrips, prepared, extra spells from feats or
  species), feats (including choices inside a feat) and mastered weapons. Pickers keep the same
  rules checks as creation and Level Up (counts, levels, prerequisites). Species, background,
  class, subclass and ability scores are not editable here. Spent HP, slots and uses stay as they
  are; uses of a removed card disappear with it.
- **Acceptance criteria:**
  - [ ] Edit is hidden or locked until the PIN is entered.
  - [ ] A level 5 druid can swap any prepared spell for another druid spell up to level 3.
  - [ ] Swapping a feat re-checks prerequisites and removes cards granted by the old feat.
  - [ ] Changing a mastered weapon updates the mastery property cards.
  - [ ] Species, class, subclass, background and scores can't be changed from Edit.
  - [ ] Live party sync keeps working after an edit.
- **Depends on:** F2, F8 (works with today's content before they land)

## UI / UX
- No new screens except the Library "Beasts" section and the Weapon Mastery step.
- Source tags small, on the card front, distinct from the dashed "2014 rules" tag.
- Card type colours unchanged.

## Data
- Non-SRD content goes in data/extra/ as our own summaries (source "PHB 2024", "MotM 2022",
  "UA 2025"). SRD content (beasts, weapons) through the existing build scripts.
- Saved characters stay valid; replaced 2014 ids are migrated on load.

## Tech stack & integrations
Existing app (Vite + React + TS, GitHub Pages). No new services.

## Constraints
- English only, no deadline. One big batch, many issues.
- Repo is public: never paste WotC text verbatim.

## Edge cases & risks
- Volume: ~35 subclasses, ~55 feats, ~50 spells, ~700 tips. Risk of factual mistakes; agents check
  against the PHB 2024 rules they know and the field guides.
- Playtest rules may change later; tag makes them easy to find and update.
- Weapon Mastery count differs by class and level.
- Name clashes between SRD and PHB spell names.

## Open questions
- Nik answered "anything I didn't ask about?" by asking for F11 (edit after creation).

## Q&A log
1. **How much of the missing content?** → "Full PHB all at once".
2. **Include playtest and older books?** → "Yes, tagged and always shown".
3. **Weapon Mastery and Wild Shape beasts as cards?** → "Both".
4. **Species outside the 2024 handbook?** → "Just Tabaxi and Githzerai".
5. **How should a druid use beast cards?** → "Browse-only beast cards".
6. **Wild Magic surge table?** → "Table on the card only".
7. **Tips and import files?** → "only tips".
8. **Which subclasses get tips?** → "Every new subclass".
9. **How should Weapon Mastery cards reach a character?** → "Pick weapons, get their cards".
10. **Anything I didn't ask about?** → "i also want the abillity to change the cards i have after creating the charcter"
11. **What can be changed after creation?** → "Spells, feats and weapons only".

## Suggestions from Claude
<!-- Claude keeps adding here. Never delete; mark handled items with ✅ or ❌. -->
- [2026-12-21] 💡 Add the other three Psion playtest subclasses (Metamorph, Psi Warper, Telepath) later, so other psions have choices.
- [2026-12-21] 💡 After content lands, make import files for the four other party characters (Nik said not now).
- [2026-12-21] 💡 Add a coverage test that fails when a class spell list, subclass list or feat list from PHB 2024 is incomplete, so gaps don't creep back.
- [2026-12-21] 💡 Wild Magic: a small "Roll d20 after slot spell" reminder on spell Use for Wild Magic sorcerers, without a roller.
- [2026-12-21] 💡 The four subclass issues (#65–#68) and four tips issues (#72–#75) all touch shared files (rules data, class-features, data/extra index). Run them one at a time or rebase often to avoid merge conflicts.
- [2026-12-21] 💡 #61 (feats) and #63 (spells) both touch Fey-Touched/Shadow-Touched spell choices; whichever lands second should check the spell ids exist.
- [2026-12-21] 💡 #60 is small and unblocks almost everything: do it first, and let it carry this spec file to main.
- [2026-12-21] 💡 (#71) Add a "CR up to" option to the beast filter, and default the Wild Shape level/Moon toggle to the active druid.
- [2026-12-21] 💡 (#71) Later: mark a druid's known forms (adds tracking, kept out of #71).
- [2026-12-21] 💡 (#70) #76 should reuse WeaponPicker with masteryWeapons/masteryCount from rules.ts. Add the Level Up weapons step to the level-up screenshot script.
- [2026-12-21] 💡 (#60) #61, #63, #64 should use the card `aliases` field for other PHB name changes. Swap the 2022/Playtest preview samples for real Tabaxi/Psion cards once #64/#69 land. A smaller tag would keep "Playtest" on one line with the Bonus Action pill.
- [2026-12-21] 💡 (#63) Check against the book: Lightning Arrow casting time/Concentration, Wrathful Smite without Concentration, Aura of Vitality on Cleric+Druid, Crusader's Mantle Paladin-only, Grasping Vine range.
- [2026-12-21] 💡 (#63) Summon spells' stat blocks are shortened; a structured stat block like the beast cards would read better.
- [2026-12-21] 💡 (#61/#63/#64) Replace hard-coded card counts in Library.test.tsx and validate-data.test.ts with values computed from the data, so parallel content PRs stop conflicting.
- [2026-12-21] 💡 (#61) Not tracked yet: Ritual Caster spell picks, Skilled/Crafter/Musician tool and skill picks, Elemental Adept same-type twice, free once-per-Long-Rest casts of feat spells (could reuse #64's generic free-cast pool).
- [2026-12-21] 💡 (#62) Reuse FeatPicker/FeatChoices with BACKGROUND_SLOT; featSlots already reads the background feat (Farmer → Tough).
- [2026-12-21] 💡 (#76) Rebuild with buildRecord and apply HP with withFeatHp/withLevelFields so adding/removing Tough moves max HP.
- [2026-12-21] 💡 (#64) Feline Agility has no counter (recharge is per turn, not per rest); a "per turn" recharge type could come later. The Githzerai Int/Wis/Cha choice is recorded only, since the app stores no ability scores.
