# Card schema

Every rules card in the app uses one JSON shape. That includes SRD spells (#2), class and subclass features, species traits, backgrounds and feats (#3), and custom cards that players make (#12).

- TypeScript types: [`src/data/cardSchema.ts`](../src/data/cardSchema.ts)
- Validator: [`src/data/validateCards.ts`](../src/data/validateCards.ts). Run it with `npm run data:validate`.
- Spell data: [`public/data/spells.json`](../public/data/spells.json). This file is generated; don't edit it by hand (see [Building the spell data](#building-the-spell-data)).
- Weapon mastery property cards (#70): `public/data/weapon-mastery.json`, eight cards `weapon-mastery-<property>` (Cleave, Graze, Nick, Push, Sap, Slow, Topple, Vex), category `other`, tag `weapon-mastery`, type `action` with action cost `none` (they ride on an attack, so they sit on the Actions tab), and a `castingTime` line saying when they apply ("When you miss").
- Class, subclass, species, background and feat cards: `public/data/class-features.json`, `species.json`, `backgrounds.json`, `feats.json`. The rules catalogue with the level tables is `public/data/rules.json` ([Rules catalogue](#rules-catalogue-rulesjson)). All of these are generated too (see [Building the rules data](#building-the-rules-data)).

## Data file

```jsonc
{
  "schemaVersion": 1,          // bump when the card shape changes incompatibly
  "attribution": ["…"],        // CC-BY / licence lines that must ship with the data
  "cards": [ /* Card, … */ ]
}
```

## Card fields

| Field | Required | Type | Notes |
|---|---|---|---|
| `id` | ✔ | string | Stable, unique, lowercase kebab-case. Spells are `spell-<name>`. SRD 5.1 cards end in `-2014`. Characters store these ids, so don't rename them. |
| `category` | ✔ | `spell` \| `class-feature` \| `subclass-feature` \| `species-trait` \| `background` \| `feat` \| `item` \| `other` | What the card describes. |
| `name` | ✔ | string | Display name. |
| `type` | ✔ | `spell` \| `action` \| `bonus-action` \| `reaction` \| `passive` | Sets the card's border colour and icon. For non-spells it also sets the character-page tab. |
| `actionCost` | ✔ | `action` \| `bonus-action` \| `reaction` \| `longer` \| `none` | What using it costs. `longer` means minutes or hours (rituals, long casts). `none` means it is always on. |
| `castingTime` | spells | string | The original wording, e.g. `"1 minute"` or `"Reaction, which you take when you fall"`. |
| `range` | spells | string | e.g. `"60 feet"`, `"Self"`, `"Touch"`. |
| `duration` | spells | string | Includes `"Concentration, "` when it applies, e.g. `"Concentration, up to 1 minute"`. |
| `concentration` | ✔ | boolean | |
| `uses` | – | object | Limited uses, see below. |
| `classes` | ✔ | class id[] | Spells: the class spell lists. Features: the classes that grant it. May be empty. Ids are `barbarian`, `bard`, `cleric`, `druid`, `fighter`, `monk`, `paladin`, `ranger`, `rogue`, `sorcerer`, `warlock`, `wizard`. |
| `level` | ✔ | integer | Spells: spell level, 0 = cantrip (0–9). Features: the level at which you gain it (1–20). |
| `summary` | ✔ | string (≤ 220 chars) | One or two short plain-English sentences for new players, written for this app. Shown on the front of the card. |
| `fullText` | ✔ | string | The full rules text, shown on the back of the card. Uses a small Markdown subset, described below. |
| `source` | ✔ | `SRD 5.2` \| `SRD 5.1 (2014)` \| `PHB 2024` \| `MotM 2022` \| `UA 2025` \| `Custom` | Where the content came from; see [Sources](#sources). |
| `tags` | ✔ | string[] | Free-form labels. **Every `SRD 5.1 (2014)` card must have `"2014"`, and no other card may have it.** |
| `spell` | spells | `{ school, ritual, components, material? }` | `components` is a list of `V`, `S`, `M`. `material` is present exactly when `M` is. |
| `replacedBy` | – | card id | Legacy: since #60 a 2014 card with a 2024 version is removed and its id listed in `REPLACED_CARD_IDS` instead (see below), so no shipped card has it. |
| `aliases` | – | string[] | Other names search should match, e.g. the PHB 2024 name of a spell the SRD renamed (Arcane Hand → `Bigby's Hand`). Shown on the back as "Also called". |
| `grantedBy` | – | `{ kind, id, level? }[]` | Which class, subclass, species, background or feat gives the card (`kind` is `class` \| `subclass` \| `species` \| `background` \| `feat`). Ids are the ones in `rules.json`, e.g. `druid`, `circle-of-the-land`, `elf`, `acolyte`; 2014 species end in `-2014`. |
| `spends` | – | `{ card, amount }[]` | Using this card spends from another card's `uses` pool, e.g. Flurry of Blows → `{ "card": "feature-monk-monks-focus", "amount": 1 }`, Quickened Spell → 2 from `feature-sorcerer-font-of-magic`. |
| `optionOf` | – | card id[] | On option cards: the feature(s) that let you pick this option. Eldritch Invocations → `feature-warlock-eldritch-invocations`, Metamagic → `feature-sorcerer-metamagic`, Fighting Style feats → the Fighting Style features, Epic Boons → the `*-epic-boon` features. |
| `prerequisite` | – | string | Prerequisite text for options and feats, e.g. `"Level 5+ Warlock, Pact of the Blade Invocation"`. #61: the feat picker checks `Level N+`, `Spellcasting (or Pact Magic) Feature`, `Fighting Style Feature`, `Light/Medium/Heavy Armor Training` and `Shield Training`, and hides feats whose prerequisite isn't met; ability score parts (`Strength or Dexterity 13+`) are shown but not checked (the app has no ability scores). |
| `choices` | – | `FeatChoice[]` | #61, feats only: what the feat asks for when taken. Each `{ id, label, kind, count?, options?, notProficientSave?, spell? }`; `kind` is `ability` \| `skill` \| `damage-type` \| `spell` \| `weapon`. `options` limits the values (ability ids, skill names, damage types, weapon ids); `notProficientSave` leaves out the class's saving throws (Resilient); `spell: { level, schools? }` picks a spell from any list (Fey-Touched: level 1 Divination or Enchantment). The picks are stored in the character's `choices.featChoices` and shown on the card as "Your choice". |
| `grantsSpells` | – | card id[] | #61, feats only: spell cards the feat always gives (Fey-Touched → `spell-misty-step`, Telekinetic → `spell-mage-hand`). With the picked `spell` choices they become an extra spell group on the character. |

Card ids for #3: class features `feature-<class>-<name>` (e.g. `feature-druid-wild-shape`), subclass features `feature-<subclass>-<name>` (e.g. `feature-circle-of-the-land-lands-aid`), invocations `feature-warlock-invocation-<name>`, metamagic `feature-sorcerer-metamagic-<name>`, species traits `species-<species>-<trait>`, backgrounds `background-<name>`, feats `feat-<name>`. For class and subclass cards `level` is the class level; for species, background and feat cards it is the character level (feats: the minimum level, e.g. 4 for Grappler, 19 for Epic Boons).

Run-in parts that you use on their own get their own card as well as staying in the parent's text: Flurry of Blows, Patient Defense and Step of the Wind (from Monk's Focus), Divine Spark and Turn Undead (Cleric Channel Divinity), Divine Sense (Paladin Channel Divinity). They carry the tag `part-of-feature`.

### `uses`

```jsonc
{ "max": 2, "recharge": "short-rest" }                                     // fixed number
{ "max": "proficiency-bonus", "recharge": "long-rest" }                    // = Proficiency Bonus
{ "max": { "byLevel": { "2": 2, "6": 3 } }, "recharge": "long-rest" }      // class table: 2 from level 2, 3 from level 6
{ "max": { "abilityModifier": "wis", "min": 1 }, "recharge": "long-rest" } // = Wisdom modifier, at least 1
{ "max": { "byLevel": { "2": 2, "6": 3, "17": 4 } }, "recharge": "long-rest", "regainOnShortRest": 1, "label": "Wild Shape" } // 2024 Wild Shape
{ "max": { "abilityModifier": "cha", "min": 1 }, "recharge": "long-rest", "shortRestFromLevel": 5 } // Bardic Inspiration
```

A Long Rest always restores every use. `recharge: "short-rest"` means a Short Rest restores them too. `regainOnShortRest` covers long-rest features that get back only some uses on a Short Rest (Rage, Channel Divinity, Second Wind, Wild Shape: 1). `shortRestFromLevel` means a Short Rest restores everything from that class level on. `label` is what one use is called on a counter ("Focus Points", "Hit Points" for Lay On Hands).

`byLevel` keys are class levels for class and subclass cards and character levels for species and feat cards. A pool whose size is a class table column (Rages, Focus Points, Wild Shape, Channel Divinity, Second Wind, Sorcery Points, Favored Enemy) is built from that column, and the validator checks the two agree at every level. Helpers in [`src/data/rules.ts`](../src/data/rules.ts): `usesMax(uses, { level, abilityModifiers })` and `shortRestRegain(uses, …)`.

### `fullText` Markdown subset

The card renderer (#4) needs to handle only these:

- Paragraphs, separated by a blank line.
- `**bold**`, used for run-in headings such as `**Using a Higher-Level Spell Slot.**`, and `_italic_`.
- Bullet lists: lines that start with `- `.
- Pipe tables: a header row, a `| --- |` separator, then the data rows.

## Sources

| `source` | Means | Tag on the card front |
|---|---|---|
| `SRD 5.2` | System Reference Document 5.2.1 (2024 rules) | none |
| `PHB 2024` | 2024 Player's Handbook rules not in the SRD; our own summaries in `data/extra/` | none |
| `SRD 5.1 (2014)` | 2014 fallback, only when the 2024 rules have no version | dashed "2014 rules" (behind the "Show 2014 rules" switch) |
| `MotM 2022` | Mordenkainen Presents: Monsters of the Multiverse (e.g. Tabaxi, Githzerai); our own summaries | solid "2022" (always shown) |
| `UA 2025` | Unearthed Arcana playtest (e.g. the Psion); our own summaries | solid "Playtest" (always shown) |
| `Custom` | Made by the player | "Custom" |

Every non-SRD source is written as our own short description of the rule, never the book's wording.

## 2024 first, 2014 fallback

1. Cards come from **SRD 5.2.1** (2024 rules) wherever possible.
2. When SRD 5.2.1 has no entry of the same name (names are compared ignoring case and punctuation), the whole card comes from **SRD 5.1** (2014). It gets `source: "SRD 5.1 (2014)"`, `tags: ["2014"]` and an id ending in `-2014`. Fields from the two editions are never mixed inside one card.
3. **2014 only when 2024 lacks it.** Once the app has a 2024 version of a 2014 card (from SRD 5.2.1 or a PHB 2024 summary in `data/extra/`, even under a new name), the 2014 card is removed. Its old id goes into `REPLACED_CARD_IDS` in [`src/data/idMigrations.ts`](../src/data/idMigrations.ts) so saved characters and export files load with the 2024 card. `npm run data:validate` fails if a 2014 card has a 2024 version, or if a replaced id is still a card.

Replaced so far: Branding Smite, Dueling and Protection (PHB 2024 summaries), Feeblemind → Befuddlement, Book of Ancient Secrets → Pact of the Tome, Voice of the Chain Master → Investment of the Chain Master.

## Building the spell data

```sh
npm run data:spells           # download pinned sources (cached in .cache/), rebuild public/data/spells.json
npm run data:spells -- --check  # CI: fail if the committed file is out of date
npm run data:validate         # schema check of every public/data/*.json
```

[`scripts/build-spells.ts`](../scripts/build-spells.ts) reads three files, each pinned to a commit:

| Source | Use | Licence |
|---|---|---|
| [5e-bits/5e-srd-api](https://github.com/5e-bits/5e-srd-api) `src/2024/en/5e-SRD-Spells.json` | Main SRD 5.2.1 text, keeping paragraphs, tables and the summon stat blocks | MIT (data), SRD text CC-BY-4.0 |
| [open5e/open5e-api](https://github.com/open5e/open5e-api) `srd-2024/Spell.json` | Cross-check of names, levels, classes, concentration and ritual; also supplies the bold sub-headings | MIT (code), SRD text CC-BY-4.0 |
| 5e-bits `src/2014/en/5e-SRD-Spells.json` | SRD 5.1 fallback | MIT (data), SRD text CC-BY-4.0 |

If the two 2024 sources disagree, the build fails. Summaries live in [`data/summaries/spells.json`](../data/summaries/spells.json), keyed by card id. The build also fails if any card has no summary or if a summary has no card.

## Rules catalogue (`rules.json`)

Not cards: the choices a character makes and the numbers that change by level. Types: [`src/data/rulesSchema.ts`](../src/data/rulesSchema.ts); validator: [`src/data/validateRules.ts`](../src/data/validateRules.ts); helpers: [`src/data/rules.ts`](../src/data/rules.ts) (`classLevel`, `featuresAt`, `featuresUpTo`, `usesMax`, `shortRestRegain`); loader: `loadRules()` in [`src/data/loadCards.ts`](../src/data/loadCards.ts).

```jsonc
{
  "schemaVersion": 1,
  "attribution": ["…"],
  "classes": [{
    "id": "monk", "name": "Monk", "source": "SRD 5.2", "hitDie": 8,
    "primaryAbility": "Dexterity and Wisdom", "savingThrows": ["str", "dex"],
    "skillChoices": { "choose": 2, "from": ["Acrobatics", "Athletics", …] },
    "armorTraining": "None", "weaponProficiencies": "…", "toolProficiencies": "…", "startingEquipment": "…",
    "spellcasting": { "ability": "wis", "kind": "full" },   // full | half | pact; absent for non-casters
    "subclassLevel": 3, "subclasses": ["warrior-of-the-open-hand"],
    "resources": [{ "id": "focusPoints", "label": "Focus Points", "card": "feature-monk-monks-focus" }, …],
    "alwaysPrepared": { "1": ["spell-mage-hand"] },          // optional (#69, Psion): spells the class always has
    "alwaysPreparedFrom": "feature-psion-subtle-telekinesis", // prepared, and the feature that grants them
    "levels": [                                              // always 20 rows
      { "level": 2, "proficiencyBonus": 2,
        "features": ["feature-monk-monks-focus", "feature-monk-flurry-of-blows", …],
        "subclassFeature": true,                             // only on levels where the subclass adds features
        "cantripsKnown": 2, "preparedSpells": 5,             // casters
        "spellSlots": [3, 0, 0, 0, 0, 0, 0, 0, 0],           // full/half casters: index 0 = level 1 slots
        "pactSlots": { "count": 2, "level": 1 },             // Warlock
        "resources": { "martialArts": "1d6", "focusPoints": 2, "unarmoredMovement": 10 } }
    ]
  }],
  "subclasses": [{ "id": "circle-of-the-land", "classId": "druid", "name": "…", "tagline": "…", "description": "…",
                   "source": "SRD 5.2", "features": { "3": ["feature-circle-of-the-land-spells", …], "6": […] },
                   "alwaysPrepared": { "3": ["spell-cure-wounds", …], "5": […] } }],  // optional: spells the subclass
                                                             // always has prepared from that level (added to the
                                                             // character automatically as one extra spell group)
  "species": [{ "id": "elf", "name": "Elf", "source": "SRD 5.2", "tags": [], "creatureType": "Humanoid",
                "size": "Medium (about 5–6 feet tall)", "speed": 30, "traits": ["species-elf-darkvision", …],
                "choices": [{ "card": "species-elf-elven-lineage", "name": "Elven Lineage", "options": ["Drow", "High Elf", "Wood Elf"] }],
                "notes": "…" }],                             // notes: e.g. how to use a 2014 species with 2024 rules
                                                             // hiddenByDefault: true on 2014-only species (Half-Elf, Half-Orc);
                                                             // they and their trait cards (tag "hidden-by-default") show only with "show 2014"
                                                             // #64, optional: choices[].detail: true = not a lineage (Tabaxi size,
                                                             // Githzerai spellcasting ability), the header keeps the species name;
                                                             // spells: [{ "spell": "spell-shield", "level": 3, "freeCast": "long-rest" }]
                                                             // + spellsFrom (the trait card): spells from that character level,
                                                             // added as one extra spell group; freeCast = a free-cast counter
  "backgrounds": [{ "id": "acolyte", "name": "Acolyte", "source": "SRD 5.2", "card": "background-acolyte",
                    "abilityScores": ["int", "wis", "cha"], "feat": { "card": "feat-magic-initiate", "note": "Cleric" },
                    "skills": ["Insight", "Religion"], "tool": "…", "equipment": "…" }],
  "weapons": [{ "id": "greatsword", "name": "Greatsword", "category": "martial", "kind": "melee", // #70, optional
                "damage": "2d6", "damageType": "Slashing", "properties": ["Heavy", "Two-Handed"],
                "mastery": "graze" }]                        // card: weapon-mastery-<mastery>
}
```

`weapons` (#70) is the SRD 5.2.1 weapons table, 38 rows. Property details are printed in brackets: `"Versatile (1d10)"`, `"Thrown (Range 20/60)"`, `"Ammunition (Range 80/320; Arrow)"`. It is optional so older files and test fixtures still load; without it no class gets the Weapon Mastery step.

`features` lists a feature again at every level that grants it again (Ability Score Improvement at 4/8/12/16, Fighter also 6/14, Rogue also 10). Resource ids: Barbarian `rages`, `rageDamage`, `weaponMastery`; Bard `bardicDie`; Cleric and Paladin `channelDivinity`; Druid `wildShape`; Fighter `secondWind`, `weaponMastery`; Monk `martialArts`, `focusPoints`, `unarmoredMovement`; Ranger `favoredEnemy`; Rogue `sneakAttack`; Sorcerer `sorceryPoints`; Warlock `invocations`. Zero values are left out.

## Building the rules data

```sh
npm run data:rules            # download pinned sources (cached in .cache/), rebuild the five files
npm run data:rules -- --check # CI: fail if a committed file is out of date
npm run data:rules -- --todo  # list cards that still need a summary, with their text
npm run data:show -- monk 1-5 # print a class's level table and cards (add a subclass id as 3rd argument)
```

[`scripts/build-rules.ts`](../scripts/build-rules.ts) (logic in [`scripts/lib/rules.ts`](../scripts/lib/rules.ts)) uses the same pinned commits as the spell build:

| Source | Use | Licence |
|---|---|---|
| open5e/open5e-api `srd-2024/` ClassFeature, ClassFeatureItem, CharacterClass, SpeciesTrait, Background(Benefit), Feat(Benefit) | Card **text** (already Markdown: bold run-ins, tables, lists), the Metamagic and Eldritch Invocation option lists, class core-traits tables | MIT (code), SRD text CC-BY-4.0 |
| 5e-bits/5e-srd-api `src/2024/en/` Levels, Features, Subclasses, Classes, Species, Backgrounds, Feats | **Structure**: which feature at which level, the class tables, hit dice, saving throws, skill lists, subspecies | MIT (data), SRD text CC-BY-4.0 |
| 5e-bits `src/2014/en/` Races, Traits, Features + Open5e `srd-2014/` SpeciesTrait | SRD 5.1 fallback | same |
| 5e-bits 2024 Equipment, Weapon-Mastery-Properties + Open5e `srd-2024/` Weapon, WeaponProperty, WeaponPropertyAssignment | #70 weapons table and mastery cards ([`scripts/lib/weapons.ts`](../scripts/lib/weapons.ts)); Simple/Martial, damage, properties, mastery and the mastery text are cross-checked | same |

The build cross-checks the two 2024 sources and fails on any disagreement: feature names, the levels each feature appears at, every table column (slots, cantrips, prepared spells, resources), hit dice, species speeds and sizes, background skills and ability scores, and the whole text of every feature and feat (similar wording and exactly the same numbers). Known source errors are listed, with the reason, in [`scripts/lib/rules-config.ts`](../scripts/lib/rules-config.ts) (`O5E_LEVEL_ERRORS`, `TEXT_SOURCE`, `O5E_TEXT_FIXES`); an entry that stops applying also fails the build.

Hand-written inputs:
- `data/summaries/class-features.json`, `species.json`, `backgrounds.json`, `feats.json`, `weapon-mastery.json`: summaries keyed by card id. The build fails if a card has no summary or a summary has no card.
- `data/card-meta.json`: per card `type`, `actionCost`, `uses` (`max`, or `table` to take it from a class column, or `{ "perLevel": 5 }` for 5 × level), `spends`, `range`, `duration`, `level`. Cards default to `passive`. The build fails if a card's text mentions a Bonus Action, Reaction or Magic action but it has no explicit `type`.

### 2014 fallback for classes, species and backgrounds

Only things SRD 5.2.1 has no entry for at all are added from SRD 5.1:
- Species **Half-Elf** and **Half-Orc** (`rules.json` ids `half-elf-2014`, `half-orc-2014`). Their `notes` say to skip the 2014 ability score increase and languages, which the 2024 rules give through the background.
- The Eldritch Invocations that SRD 5.2.1 dropped and the 2024 rules have no version of (Book of Ancient Secrets and Voice of the Chain Master were replaced, see above).

Dueling and Protection used to be added here; since #60 their PHB 2024 versions come from `data/extra/`.

Not added: 2014 versions of things that still exist in 2024 (the 12 SRD subclasses are the same in both SRDs, renamed or updated), 2014 class features removed in 2024 (they would mix editions inside one class), and the Hill Dwarf / High Elf / Lightfoot Halfling / Rock Gnome subraces (the 2024 species replace them).

### Non-SRD content (`data/extra/`)

A few things players asked for are not in either SRD. They live in hand-written files in `data/extra/*.json`, which `npm run data:rules` (subclass and feature cards) and `npm run data:spells` (spell cards) merge into `public/data/`. Their `source` is `PHB 2024` (or `MotM 2022` / `UA 2025` for 2022 and playtest content), and every summary and full text is **our own short description of the rule, never the book's wording**.

- **Circle of the Moon** (Druid, `circle-of-the-moon`): Circle Forms, Circle of the Moon Spells, Improved Circle Forms, Moonlight Step and Lunar Form. Its always-prepared spells are in `alwaysPrepared`.
- **Fount of Moonlight** (level 4 spell), which Circle of the Moon prepares at level 7.
- **Tabaxi** and **Githzerai** (`motm-2022-species.json`, `MotM 2022`, "2022" tag, #64): whole species (`species`, merged into `rules.json`) and their trait cards (`speciesTraits`, merged into `species.json`), played with 2024 ability scores from the background. Githzerai Psionics gives Mage Hand, Shield (level 3) and Detect Thoughts (level 5) through `spells`, each leveled one with a free cast per Long Rest.
- **Dueling** and **Protection** Fighting Style feats and the **Branding Smite** spell (`phb-2024-fighting-styles-and-smites.json`), the 2024 versions that replace the old 2014 cards.
- **Psion** (`psion.json`, `UA 2025`, "Playtest" tag, #69): the October 2025 playtest class as a whole `class` entry (merged into `rules.json` as the 13th class), its `classFeatures`, the 11 Psionic Disciplines as `options` (picked 2/3/4/5/6 at levels 2/5/10/13/17 through the Psionic Discipline card's `optionCount`, spending the Psionic Energy Dice pool), its 18 playtest `spells`, and its `spellList` (spell names by level): `npm run data:spells` adds `psion` to the `classes` of every listed spell. The **Psykinetic** subclass is in `psykinetic.json`.
- **Every other PHB 2024 spell** (`phb-2024-spells.json`, #63): the 51 spells of the 2024 Player's Handbook that SRD 5.2.1 leaves out (Thorn Whip, Mind Sliver, the Summon spells, the smites, Synaptic Static, Steel Wind Strike…), so the app has all 392. Summon spells carry a condensed stat block. `data/phb-2024-spell-lists.json` lists each class's PHB 2024 spells by name, and `scripts/phb-spell-coverage.test.ts` fails if any is missing from (or extra on) a class list.
