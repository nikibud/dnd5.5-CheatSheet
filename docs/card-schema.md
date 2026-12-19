# Card schema

Every rules card in the app uses one JSON shape. That includes SRD spells (#2), class and subclass features, species traits, backgrounds and feats (#3), and custom cards that players make (#12).

- TypeScript types: [`src/data/cardSchema.ts`](../src/data/cardSchema.ts)
- Validator: [`src/data/validateCards.ts`](../src/data/validateCards.ts). Run it with `npm run data:validate`.
- Spell data: [`public/data/spells.json`](../public/data/spells.json). This file is generated; don't edit it by hand (see [Building the spell data](#building-the-spell-data)).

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
| `source` | ✔ | `SRD 5.2` \| `SRD 5.1 (2014)` \| `Custom` | Where the content came from. |
| `tags` | ✔ | string[] | Free-form labels. **Every `SRD 5.1 (2014)` card must have `"2014"`, and no other card may have it.** |
| `spell` | spells | `{ school, ritual, components, material? }` | `components` is a list of `V`, `S`, `M`. `material` is present exactly when `M` is. |
| `replacedBy` | – | card id | Set on an older card that a renamed 2024 card replaces (e.g. Feeblemind → `spell-befuddlement`). The UI can hide or label these cards. |
| `grantedBy` | – | `{ kind, id, level? }[]` | For #3: which class, subclass, species, background or feat gives the card (`kind` is `class` \| `subclass` \| `species` \| `background` \| `feat`). |

### `uses`

```jsonc
{ "max": 2, "recharge": "short-rest" }                                     // fixed number
{ "max": "proficiency-bonus", "recharge": "long-rest" }                    // = Proficiency Bonus
{ "max": { "byLevel": { "2": 2, "6": 3 } }, "recharge": "long-rest" }      // class table: 2 from level 2, 3 from level 6
{ "max": { "abilityModifier": "wis", "min": 1 }, "recharge": "long-rest" } // = Wisdom modifier, at least 1
{ "max": { "byLevel": { "2": 2 } }, "recharge": "long-rest", "regainOnShortRest": 1 } // e.g. 2024 Wild Shape
```

A Long Rest always restores every use. `recharge: "short-rest"` means a Short Rest restores them too. `regainOnShortRest` covers long-rest features that get back only some uses on a Short Rest.

### `fullText` Markdown subset

The card renderer (#4) needs to handle only these:

- Paragraphs, separated by a blank line.
- `**bold**`, used for run-in headings such as `**Using a Higher-Level Spell Slot.**`, and `_italic_`.
- Bullet lists: lines that start with `- `.
- Pipe tables: a header row, a `| --- |` separator, then the data rows.

## 2024 first, 2014 fallback

1. Cards come from **SRD 5.2.1** (2024 rules) wherever possible.
2. When SRD 5.2.1 has no entry of the same name (names are compared ignoring case and punctuation), the whole card comes from **SRD 5.1** (2014). It gets `source: "SRD 5.1 (2014)"`, `tags: ["2014"]` and an id ending in `-2014`. Fields from the two editions are never mixed inside one card.
3. If the 2024 rules replaced the spell under a new name, `replacedBy` points to the 2024 card.

For spells this currently adds **Branding Smite** (absent from SRD 5.2.1) and **Feeblemind** (`replacedBy: spell-befuddlement`).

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
