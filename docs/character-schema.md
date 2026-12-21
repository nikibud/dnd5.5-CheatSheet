# Character record

Characters live only on the player's phone, in IndexedDB. Types: [`src/character/schema.ts`](../src/character/schema.ts); storage: [`src/character/store.ts`](../src/character/store.ts); how the record is built from the wizard: `buildRecord()` in [`src/character/rules.ts`](../src/character/rules.ts).

## Storage

| | |
|---|---|
| Database | `dnd55`, version `1` |
| Object store | `characters`, keyPath `id` |
| Index | `nameKey`, **unique**: the database refuses a second character with the same name, even from two tabs at once |
| Library | [`idb`](https://github.com/jakearchibald/idb) (≈1 kB promise wrapper over IndexedDB) |

Why IndexedDB through `idb`, not raw IndexedDB or localStorage: localStorage is synchronous, string-only and capped at about 5 MB; raw IndexedDB needs event/callback boilerplate where upgrade and transaction-lifetime bugs are easy to make. `idb` is tiny and Workbox already depends on it.

Database upgrades: `openCharacterDb()` has one `if (oldVersion < N)` block per version, so an old database upgrades step by step. If another tab opens a newer version, this tab closes its connection (`blocking`) so the upgrade isn't stuck.

### Keeping the data

- After every save the app calls `navigator.storage.persist()` (`requestPersistentStorage()`). Chrome and Safari decide silently (an installed Home Screen app is favoured); Firefox may ask. A persistent origin is not evicted under storage pressure, and WebKit also skips it when it clears data of sites not used for a while.
- Browsers can still lose the data (the player clears site data, private browsing ends, the phone is reset). The saved screen tells the player to export a backup and has the Export button (see [Export file](#export-file-13)).
- If IndexedDB can't be opened (some private modes, very old browsers) the app shows a plain message (`StorageUnavailableError`) instead of failing silently.

## Record, `schemaVersion: 1`

```jsonc
{
  "schemaVersion": 1,
  "id": "6f1c…",                     // crypto.randomUUID(); also in the URL #/character/<id>
  "name": "Mira Thornbloom",          // trimmed, single spaces
  "nameKey": "mira thornbloom",       // normalizeName(): NFKC, trimmed, single spaces, lower case. Unique.
  "createdAt": "2026-12-19T10:00:00.000Z",
  "updatedAt": "2026-12-19T10:00:00.000Z",
  "rulesVersion": 1,                  // rules.json schemaVersion the cards were assembled from

  "classId": "druid",                 // single class only
  "subclassId": "circle-of-the-land", // null below the class's subclass level
  "speciesId": "elf",
  "backgroundId": "sage",
  "level": 3,                         // character level = class level

  "choices": {
    "species": { "species-elf-elven-lineage": "Wood Elf" },          // species choice card → option
    "abilityBoosts": { "mode": "two-one", "bonuses": { "wis": 2, "con": 1 } }, // or "one-one-one"
    "classOrders": { "feature-druid-primal-order": "Magician" },     // choices written only in a feature's text
    "classOptions": {                                                // option cards (optionOf) per feature
      "feature-warlock-eldritch-invocations": ["feature-warlock-invocation-pact-of-the-blade"]
    },
    "speciesFeats": { "species-human-versatile": "feat-skilled" },   // Origin feat from a species trait
    "weaponMasteries": ["greatsword", "handaxe", "longsword"],       // #70, optional: weapon ids (rules.json weapons)
    "featChoices": {                                                 // #61, optional: "<feat id>@<slot>" → choice id → picks
      "feat-fey-touched@feature-wizard-ability-score-improvement@4": { "ability": ["int"], "spell": ["spell-bless"] }
    }
  },

  "spells": {
    "cantrips": ["spell-druidcraft", "spell-produce-flame", "spell-guidance"],
    "prepared": ["spell-cure-wounds", "…"],
    "extra": [                                                       // spells from feats, not the class
      { "source": "feat-magic-initiate", "list": "wizard", "cantrips": ["…", "…"], "spells": ["spell-shield"] }
    ]
  },

  "features": ["feature-druid-druidic", "…", "species-elf-darkvision", "background-sage", "feat-magic-initiate"],

  "pin": { "algorithm": "PBKDF2-SHA-256", "salt": "<base64, 16 random bytes>", "iterations": 100000, "hash": "<base64, 32 bytes>" }, // #7; null = saved before PINs
  "resources": {},         // #9: spent uses, e.g. { "feature-druid-wild-shape": { "spent": 1 }, "slots:1": { "spent": 2 } }
  "levelHistory": [        // #10: one entry per level reached
    { "level": 3, "at": "2026-12-19T10:00:00.000Z", "gained": ["…"] },
    { "level": 4, "from": 3, "at": "…", "gained": ["…"], "undo": { "level": 3, "subclassId": "…", "rulesVersion": 1, "choices": {}, "spells": {}, "features": [] } }
  ],
  "inventory": [],         // #11: { id, name, quantity, notes, equipped }
  "customCards": [],       // #12: full Card objects with source "Custom"
  "health": {              // #30, optional: absent on characters saved before HP tracking
    "maxHp": 31,           // typed by the player; null = not set yet
    "hp": 24,              // 0–maxHp
    "tempHp": 5,           // 0–999
    "deathSaves": { "successes": 1, "failures": 0 },  // 0–3 each
    "conditions": ["poisoned", "prone"],              // 2024 conditions except Exhaustion, rules order
    "exhaustion": 2,       // 0–6
    "featHp": 8            // #61, optional: Tough / Boon of Fortitude HP already counted in maxHp
  },
  "party": {               // #33, optional: only while the character is in a party (one at a time)
    "partyId": "Xk3…",     // parties/{partyId}; this character's card is parties/{partyId}/members/{id}
    "name": "Friday group",// party name when last seen, for "Removed from …" even offline
    "joinedAt": "2026-12-20T19:00:00.000Z",
    "synced": { "hp": { "current": 24, "max": 31, "temp": 0 }, "…": "…" }  // #34, optional: numbers last confirmed by the server
  }
}
```

All ids are card ids from `public/data/*.json` or ids from `rules.json` (see [card-schema.md](card-schema.md)).

- `features` is a **snapshot** of every non-spell card the character has: class and subclass features up to the level (`featuresUpTo`), species traits, background, origin feat(s) and chosen options, in the order gained. A rules-data update never changes a saved character silently; Level Up (#10) rebuilds the list and appends to `levelHistory`: `level` is the level reached, `from` the level before, `gained` the new card ids (features, picked feats/options and spells), and `undo` the leveled fields (level, subclass, choices, spells, features, rulesVersion) as they were, so "Undo last level up" restores them exactly. The entry written at creation has no `from`/`undo`. At an Ability Score Improvement level the pick is stored in `choices.classOptions["<asi card>@<level>"]` (the ASI feat or another feat); ability scores themselves aren't stored. Logic: [`src/character/levelUp.ts`](../src/character/levelUp.ts); saving: `updateLevel()` in `store.ts`.

- **Edit** (#76, the Edit button on the unlocked character page): feats in class choice groups (ASI levels, Fighting Style, Epic Boon), the Human Versatile Origin feat, every feat's `featChoices`, `choices.weaponMasteries` and the spells (`spells.cantrips`, `spells.prepared`, `spells.extra`) can be changed with the creation checks (no Level Up swap limits). Like a Level Up, `features` and the derived extra spell groups are rebuilt (cards a removed feat granted go with it), and the HP maximum follows Tough / Boon of Fortitude. Species, background, class, subclass, level, `abilityBoosts`, `classOrders` and non-feat class options are copied from the record. Spent counts in `resources` of cards that are gone are dropped (also `free-cast:<spell>`); `levelHistory` is not touched, so "Undo last level up" after an edit goes back to the snapshot from before that Level Up (the edit is undone too). No new fields. Logic: [`src/character/edit.ts`](../src/character/edit.ts); saving: `updateBuild()` in `store.ts`.
- Numbers that come from the class table (Focus Points, Wild Shape uses, spell slots) are **not stored**: they are read from `rules.json` for the character's level, so they can't go out of step. Only *spent* amounts go in `resources` (#9).
- `resources` (#9): keys are card ids (the card whose `uses` make the pool, e.g. `feature-monk-monks-focus`), `slots:<level>` for spell slots, `pact-slots` for Warlock Pact Magic and `free-cast:<spell id>` for a species spell's free cast (#64, Githzerai Psionics). A missing key means nothing spent. A spent count above the current maximum (after a level change) is read as "all spent". The only stored maximum is `max` on pools sized by an ability modifier (Bardic Inspiration = Charisma modifier): the record has no ability scores, so the player sets it, e.g. `{ "feature-bard-bardic-inspiration": { "spent": 1, "max": 3 } }`. Logic and 2024 recharge rules: [`src/character/resources.ts`](../src/character/resources.ts); saving: `updateResources()` in `store.ts`.
- Export (#13) writes this record as JSON, with `schemaVersion`. A new format bumps `schemaVersion` and adds a step to `migrate()` in `schema.ts`; a record from a newer app is refused instead of being damaged.

## Export file (#13)

Code: [`src/character/exportImport.ts`](../src/character/exportImport.ts) (format, checks, saving the file), [`Backup.tsx`](../src/character/Backup.tsx) (buttons and dialogs), `saveImportedCharacter()` in `store.ts`.

One character per file, named `<Name>.dnd55.json`:

```jsonc
{
  "format": "dnd55-character",   // anything else is refused
  "formatVersion": 1,            // of this wrapper; a newer one is refused with "update the app"
  "exportedAt": "2026-12-19T10:00:00.000Z",
  "appVersion": "0.1.0",         // informational
  "character": { /* the record above, unchanged, including schemaVersion and pin */ }
}
```

**Export** (character page, and the screen after creating a character): the Web Share API with a `File` when `navigator.canShare({ files })` says yes. On iPhone this opens the share sheet (Save to Files, AirDrop, Mail…). Chrome on Android only shares some file types (images, PDF, text…, not JSON), so it, and desktop browsers, get a normal download through a Blob link (`<a download>`, supported on iOS since 13). Closing the share sheet does nothing; a refused share falls back to the download.

**Import** (Home → Import character, `<input type="file" accept="application/json,.json">`). The file is untrusted:

- Read only with `JSON.parse`, never evaluated. Files over 1 MB are refused before reading.
- Every field is checked (types, class id, level 1–20, name rules, ids are text, inventory items, resources `spent ≥ 0`, custom cards pass `validateCard()`), then copied into a fresh object: unknown keys (and `__proto__`) are dropped, `nameKey` is recomputed.
- `pin` is copied as-is when it is `null` or an object, so a locked character stays locked with the same PIN on the new phone. The importer doesn't look inside it.
- A `schemaVersion` newer than this app's is refused ("update the app"); older ones go through `migrate()`.
- Card ids the bundled data doesn't know are **kept** and listed as a warning after the import (a phone with a newer app may have them; the character page just skips cards it can't find).
- Any problem: an error panel, and the database isn't touched.
- Same name as a character on this phone (ignoring case and spaces): Import as new name (prefilled "Name (2)"), Replace (asks to confirm; deletes the old one in the same transaction), or Cancel.
- The imported `id` is kept, unless another character on this phone already uses it (a renamed copy), then it gets a new one.

## Rules the wizard enforces

- **Name**: 1–40 characters; unique per phone ignoring case and extra spaces. Checked when leaving the name step, and again by the unique index when saving.
- **Subclass**: asked only when the level is at least the class's `subclassLevel` (3 for every 2024 class).
- **Background**: +2/+1 to two different abilities, or +1 to all three, only from the background's three abilities.
- **Spells** (2024 rules: every caster prepares spells; there are no "spells known" classes any more):
  - Cantrips = the class table's *Cantrips* column, +1 for Druid *Magician* or Cleric *Thaumaturge*. Paladins and Rangers have none.
  - Prepared spells = the *Prepared Spells* column.
  - Only spells whose `classes` include the class, of level 1 up to the highest slot level (Warlock: the Pact Magic slot level).
  - 2014 spells that a 2024 spell replaced (`replacedBy`, e.g. Feeblemind) are hidden unless "Show 2014 options" is on; other 2014 spells (Branding Smite) show with their tag.
  - Magic Initiate: 2 cantrips + 1 level 1 spell from its list (from the background's note, or the player's pick when it comes from Human Versatile).
- **Weapon Mastery** (#70, its own step, only for Barbarian, Fighter, Paladin, Ranger, Rogue): exactly as many weapons as the class has (Fighter 3/4/5/6 at 1/4/10/16, Barbarian 2/3/4 at 1/4/10 from the class table; Paladin, Ranger, Rogue 2). Barbarians pick melee weapons only; Rogues Simple weapons and Martial weapons with Finesse or Light. The record's `features` get one `weapon-mastery-<property>` card per property the weapons give (two weapons with the same property → one card), plus Push, Sap and Slow for a Fighter with Tactical Master (level 9). `choices.weaponMasteries` is optional (no `schemaVersion` bump): absent for other classes and for characters saved before #70. Level Up asks again when the count goes up (or when a character has fewer picks than it should) and allows one swap; Undo puts the old picks back (they are part of `choices`). Export/import carries the field.
- **Feats** (#61): feats come from the background, a species trait (Human Versatile), the Fighting Style and Epic Boon groups and the Ability Score Improvement levels (`featSlots` in rules.ts). The picker (`FeatPicker.tsx`) hides feats whose prerequisite isn't met (or that the character already has, unless repeatable: Ability Score Improvement, Magic Initiate, Skilled, Elemental Adept), with a button to show them greyed. A feat with `choices` asks them right under the list; they are saved in `choices.featChoices` keyed `"<feat id>@<slot>"` (slot = the choice group key, the species trait id or `background`), optional with no `schemaVersion` bump. Feats with `grantsSpells` or a spell choice add an extra spell group (`spells.extra`, source = that key), rebuilt by every `buildRecord` like the subclass's always-prepared spells. Weapon Master's weapon adds its mastery card.
- **Options**: Fighting Style 1, Eldritch Invocations = the table's *Invocations* column (level and "X Invocation" prerequisites checked), Metamagic 2 / 4 / 6 at levels 2 / 10 / 17, Epic Boon 1.

Not covered yet (follow-ups): the Wizard's spellbook (6 + 2 per level; only the prepared list is stored), always-prepared subclass and species spells (they stay in their feature card), Expertise / skill picks, feats at Ability Score Improvement levels, ability scores themselves.

## Inventory (#11)

Code: [`src/character/inventory.ts`](../src/character/inventory.ts) (rules, pure), [`Inventory.tsx`](../src/character/Inventory.tsx) (the tab), `updateInventory()` in `store.ts`.

- Item: `{ id, name, quantity, notes, equipped }`. `id` is a random UUID; `name` is trimmed with single spaces, 1–80 characters; `quantity` a whole number 0–9999; `notes` optional free text (line breaks kept, up to 2000 characters); `equipped` true/false.
- Items keep the order they were added in. Equipped items get a badge instead of moving, so nothing jumps under the player's finger.
- Quantity 0 keeps the item on the list (greyed, name struck through): a used-up potion or empty quiver you may refill. Delete removes it, after a confirm step.
- Every change (add, edit, −/+, Equipped, delete) saves the whole list at once with `updateInventory(id, items)`, which also sets `updatedAt`. No `schemaVersion` change: the field was reserved in version 1. Export/import carry it unchanged (tested in `inventory.test.ts`).

## Custom cards (#12)

Code: [`src/character/customCards.ts`](../src/character/customCards.ts) (draft → card, add / replace / remove), [`CustomCards.tsx`](../src/character/CustomCards.tsx) (form with live preview, Edit / Delete on the page), `updateCustomCards()` in `store.ts`.

- Stored per character in `customCards`, so they travel with an export. Each is a full Card (see [card-schema.md](card-schema.md)) with `source: "Custom"`, `tags: []`, `classes: []` and an id `custom-<uuid>`. Saving runs `validateCard()`, the same check the importer uses.
- Their ids are **not** added to `features` or `spells`: `characterCards()` appends every custom card, and `tabFor()` puts it in its tab like any other card (spells in Spells by level, the rest by `type`). The importer doesn't report them as unknown.
- Non-spell cards: `actionCost` follows `type` (passive → `none`), `level` is the character level when the card was made, `concentration` is false. Spells: level 0–9, school (picks the medallion art), casting time (Action, Bonus Action, Reaction or a "longer" text), components, Concentration (prefixed to `duration`) and Ritual.
- Optional `uses` is `{ max: <1–99>, recharge }`, the card schema shape, so use tracking (#9) can count it by card id. Deleting a card also removes its spent uses from `resources`.
- An empty "Full rules text" saves the summary as `fullText` (the field is required).

## The live record on the character page

[`useLiveRecord`](../src/character/useLiveRecord.ts) holds the one copy of the open character in `CharacterPage`. Use counters (#9, `useTracker`), custom cards (#12, `useCustomCards`) and the inventory (#11, the Inventory tab, its count and Export) change it with a function (`update(r => …)`), so changes from different places never overwrite each other, and Export always gets the latest full record. Saving is per field: `updateResources()`, `updateCustomCards()` and `updateInventory()` each read the stored record and write back only their own field in one IndexedDB transaction, so two saves at the same moment keep both changes.

## HP, death saves and conditions (#30)

Code: [`src/character/hp.ts`](../src/character/hp.ts) (shape, 2024 rules, pure: reused by party sync, table and DM controls), [`useHealth.ts`](../src/character/useHealth.ts) (state, toast with Undo), [`HealthPanel.tsx`](../src/character/HealthPanel.tsx) (the Hit Points block), `updateHealth()` in `store.ts`.

- **No `schemaVersion` bump.** `health` is an optional field: a character saved before #30 has none and opens with "Max HP · not set yet" (`readHealth()` returns the defaults). The field is written the first time the player changes anything in the block. Old apps importing a file with `health` simply drop it (the importer copies only known fields). `readHealth()` also clamps anything out of range, so a damaged record never breaks the page.
- `maxHp` is typed by the player: the record has no Constitution score or Hit Dice rolls. Changing it at full HP keeps you full (after a Level Up); otherwise HP only drop if above the new maximum.
- `conditions` holds the 2024 condition ids except Exhaustion: `blinded`, `charmed`, `deafened`, `frightened`, `grappled`, `incapacitated`, `invisible`, `paralyzed`, `petrified`, `poisoned`, `prone`, `restrained`, `stunned`, `unconscious`. Exhaustion has levels, so it is the number `exhaustion` (0–6).
- Rules (2024, SRD 5.2.1): damage takes `tempHp` first, then `hp`, never below 0. Damage at 0 HP adds a death save failure (`damage(h, n, { critical: true })`: two). Massive damage (what is left after 0 HP ≥ `maxHp`) sets 3 failures. Healing is capped at `maxHp`; healing at 0 HP resets the death saves. Temporary HP don't stack: the higher amount is kept. Three successes = Stable, three failures or Exhaustion 6 = dead (`healthState()`).
- **Long Rest** (the existing button in "Uses & rests", `useTracker` → `onLongRest`): `hp` = `maxHp`, `tempHp` 0, death saves cleared, `exhaustion` −1. Conditions are kept (they end by their own rules). One Undo puts back both the use counters and HP.
- **Feat HP** (#61): Tough (+2 × character level) and Boon of Fortitude (+40) are added to the max HP the player types (the form asks for it without them and shows the sum); `featHp` remembers how much of `maxHp` came from feats. A Level Up or its undo (`withLevelFields` in levelUp.ts, used by `store.updateLevel`) moves `maxHp` by the change in the bonus, so a Tough character gains 2 more per level. Absent = 0.
- Export/import: `health` is checked when present (`maxHp` null or 1–999, `hp` 0–`maxHp`, `tempHp` 0–999, death saves 0–3, `exhaustion` 0–6, `conditions` a list); condition ids this app doesn't know are dropped (a newer app may have more). Round trip tested in `exportImport.test.ts`.

## Party link (#33)

Code: [`src/party/PartyJoinPanel.tsx`](../src/party/PartyJoinPanel.tsx) (the Party block on the character page), `joinWithCode()` / `leaveWithCharacter()` / `whyGone()` in [`src/party/api.ts`](../src/party/api.ts), `updatePartyLink()` in `store.ts`, [`src/party/fromRecord.ts`](../src/party/fromRecord.ts) (what goes online).

- **No `schemaVersion` bump.** `party` is optional and only present while the character is in a party. Joining sets it, Leave party clears it, and so does the DM removing the character or closing the party (the page notices while it is open, or the next time it opens with a connection). `updatePartyLink()` writes only this field and doesn't change `updatedAt` (no character data changed).
- Only one party at a time: while `party` is set the page shows the party instead of Join party.
- `party.synced` (#34): the live numbers (same shape as the member document's `hp`, `deathSaves`, `conditions`, `exhaustion`, `slotsSpent`, `resourcesSpent`) as the server last confirmed them. When the page opens, what differs from this on the phone was changed with no signal and is written to the party again. Absent for links saved before #34 (the first server reply then becomes the base and the phone wins). Code: [`src/party/sync.ts`](../src/party/sync.ts), [`src/party/useNumbersSync.ts`](../src/party/useNumbersSync.ts), [`src/party/syncStore.ts`](../src/party/syncStore.ts).
- What goes online on join: the public summary (`name`, `speciesId`, `classId`, `subclassId`, `level`) and the live numbers from `health` and the spent counts in `resources` (`numbersFromRecord()`). Never the PIN, spells, features, inventory or custom cards.
- Export/import: the export file contains `party` as it is, but **import drops it** (the importer copies only known fields). An imported copy lives on another device, which has no seat at that table and can't write that card; it joins again with the code if needed (after the DM removes the old card).
