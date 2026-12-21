# Combat tips (Tactics tab) — data format

The Tactics tab (#49) shows hand-written combat tips for the character's class, subclass and level.
It only shows tips that use cards the character has. This page is for whoever writes tips
(#52 martial classes, #53 casters, and every new subclass after that).

- Data: `data/tactics/<classId>.json`, one file per class (for example `druid.json`). Tips for the
  class's subclasses go in the same file.
- Types: `src/tactics/tacticsSchema.ts`
- Engine: `src/tactics/engine.ts`
- Validation: `src/tactics/validateTactics.ts`, run by `npm run data:validate` and `npm test`.
- A new file is picked up on its own (Vite `import.meta.glob`). The Tactics tab appears for a class
  as soon as its file exists. You don't need to edit any list in the code.

## File

```json
{
  "schemaVersion": 1,
  "classId": "druid",
  "tips": [
    {
      "id": "moon-open-entangle-shape",
      "group": "opening",
      "subclass": "circle-of-the-moon",
      "minLevel": 3,
      "summary": "Entangle, then Wild Shape",
      "text": "Open with {spell-entangle}, then use {feature-druid-wild-shape} as a Bonus Action in the same turn. Changing shape doesn't end the spell, and Restrained enemies are easy prey for your beast.",
      "fallbackSummary": "Hold them, then change shape",
      "fallback": "Open with a spell that holds enemies in place, then change shape with your Bonus Action."
    }
  ]
}
```

| Field | Required | Meaning |
| --- | --- | --- |
| `id` | yes | Unique across all tips files, kebab-case. Suggested pattern: `<class or subclass short name>-<group short name>-<what>`, for example `druid-trouble-healing-word`. |
| `group` | yes | `opening` (Opening move), `every-turn` (Every turn), `trouble` (When things go wrong), `out-of-combat` (Out of combat). |
| `subclass` | no | A subclass id from `rules.json` that belongs to this class. Leave it out for a tip for every subclass. |
| `minLevel` | yes | First character level the tip shows at (1–20). A subclass tip can't be lower than the class's subclass level (3). |
| `maxLevel` | no | Last level it shows at, for advice that a later feature replaces. |
| `summary` | yes | The short phrase the player sees first (see [Summaries](#summaries)), for example "Entangle, then Wild Shape". |
| `text` | yes | One or two sentences in our own words. Write card ids as `{card-id}`. Shown when the player taps the summary. |
| `fallbackSummary` | yes | The short phrase for `fallback`. Same rules as `summary`, and it must not name the tip's cards. |
| `fallback` | yes | The same idea with a *type* of card instead of a card, for example "a spell that holds enemies in place". It must not contain `{…}` tokens. |
| `requires` | no | Card ids the tip needs but doesn't name in its text (rare). |

### Summaries

Every tip shows collapsed, as a single row with its `summary`. A tap on the row opens the full
`text`, with its card links; a second tap closes it. A General idea shows the same way, with
`fallbackSummary` as its row and `fallback` as its text.

- At most **40 characters and 6 words**: it must fit one line on a 360px phone.
- A phrase, not a sentence: no final full stop. A question mark is fine ("Ally down? Healing Word").
- Plain words only, no `{card-id}` tokens: the row is a button that opens the tip, so it can't hold
  card links. Card names written as plain words are fine and help scanning ("Entangle, then Wild
  Shape"), because a tip only shows to characters who have its cards.
- `fallbackSummary` is shown to characters who **don't** have those cards, so it must not name
  any of the tip's cards. Describe the move instead ("Hold them, then change shape").
- Lead with the action or the situation, so a player can pick a tip mid-fight from the row alone.

### Card tokens

- `{spell-entangle}` shows as the card's name ("Entangle"), as a link. Tapping it opens the card.
- `{feature-druid-wild-shape|your beast form}` shows other words ("your beast form") but still
  links to the card.
- The cards a tip needs are the tokens in its text plus `requires`. There is no separate list to
  keep in sync.

## What a character sees

A tip shows when all of these are true:

1. the file's `classId` is the character's class;
2. the tip has no `subclass`, or it's the character's subclass;
3. `minLevel ≤ level ≤ maxLevel`;
4. the character has **every** card the tip needs. Those are their features, cantrips, prepared
   spells and always-prepared spells (for example the Circle of the Moon spells), or a custom card
   with the same name as the rules card.

Inside a group, subclass tips come first, then class tips, each in file order. Put the best tip of
a group first.

If no tip of a group shows, the group shows a **General idea**. That is the `fallback` of the
group's first tip that passes checks 1–3, so it fits the class and level even when the cards are
missing.

## Validation (`npm run data:validate`)

The validation reports an error when any of these is true:

- The format is wrong: an unknown field, a bad group, a bad level, a missing summary, text,
  fallback summary or fallback, or the same id used twice.
- A summary is longer than 40 characters or 6 words, ends with a full stop, has a `{…}` token, or
  (for `fallbackSummary`) names one of the tip's cards.
- A tip is longer than 240 characters or than 2 sentences, a token is broken, or the fallback
  names a card.
- A card id doesn't exist, or it is a 2014 card (name the 2024 one).
- The card can't belong to that class. Examples: a spell that isn't on the class list and isn't
  always prepared by the subclass, a feature of another class, or a subclass feature in a class
  tip (give the tip `subclass`).
- **`minLevel` is earlier than the cards allow.** Class features use their level in the class
  table. Subclass features and always-prepared spells use their level in the subclass. Other
  spells use the first level with a slot of that spell level, and cantrips use level 1. For
  example, a tip naming Wild Shape needs `minLevel` 2, and one naming Call Lightning needs 5.
  This rule is what keeps a level 1 Druid from seeing Wild Shape tips.
  Picked options (Eldritch Invocations, Metamagic options) use the later of the level of the
  feature that offers them and their own "Level N+" prerequisite: Agonizing Blast needs 2,
  Thirsting Blade needs 5. Options of a subclass feature (Battle Master maneuvers, the Beast Master's
  Primal Companion beasts) use that
  feature's subclass level, so they need the tip's `subclass`.
  Psionic Disciplines are options of the Psion's level 2 feature, so every discipline needs 2.
  A subclass's always-prepared spells count even when they aren't on the class list (Psykinetic:
  Slow needs 5, Wall of Force needs 9).
  A subclass that casts from another class's list (Eldritch Knight, Arcane Trickster: Wizard
  spells) uses its own
  spell table: Shield needs 3, Misty Step needs 7.

The coverage test (`src/tactics/tacticsData.test.ts`) also checks that every class with a file has
at least **2 tips per group at level 1**. Every subclass with tips needs at least 2 per group at
its subclass level. To make a class or subclass required, add it to `REQUIRED` in that test. The
goal is every class and subclass in `rules.json`.

## Writing good tips

- Write 1–2 short sentences: an action, and why it works. "Open with X, then Y: because Z."
- Use our own words and never copy book text. Check the rule in the card's full text (SRD 5.2,
  or our own summaries for PHB-only content such as Circle of the Moon).
- Prefer tips built on cards most characters of that class will have. Use the fallback to cover
  players who picked differently.
- Mind the 2024 rules people often get wrong. One example: a character can cast only one spell
  with a spell slot per turn, so a Bonus Action Healing Word plus a levelled action spell is not
  allowed.
- Keep a few tips with no cards at all (they always show), for example "keep only one
  Concentration spell going".
