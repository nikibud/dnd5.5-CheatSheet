# D&D 5.5 Cheat Sheet phone app

> Status: in-progress
> Repo: nikibud/dnd5.5-CheatSheet
> Last updated: 2026-12-19

## Summary
An installable, offline phone web app (PWA) for D&D 5e 2024 ("5.5") players. Every ability a
character has (spells, Monk Focus Points, Wild Shape, class features, actions) shows as an
easy-to-read card with stylized ornate edges, aimed at new players. Players create a character,
lock it with a name + PIN, track uses during play and keep an inventory.

## Goals
- New players can find "what can I do this turn?" in seconds, in plain English.
- Character setup auto-fills feature cards from species, class, subclass, background and level.
- Works offline on iPhone and Android with no app store.
- Free to host and run (GitHub Pages, no server).

## Out of scope (v1)
- Online accounts or syncing between phones (use export/import instead).
- Full character sheet math (ability scores, HP, AC, skills, saves) – see suggestions.
- Dice roller, notes, DM view (beyond master PIN).
- Non-SRD copyrighted content shipped in the app (users can add it as custom cards).
- Languages other than English.

## Users & flows
### Flow: install
1. Player opens the GitHub Pages URL on their phone.
2. Taps "Add to Home Screen"; app works offline after first load.

### Flow: browse Library (no character)
1. Open app → Library tab.
2. Search/filter spells and abilities by name, class, level, type.
3. Tap a card to flip from short summary to full rules text.

### Flow: create character
1. Home → "New character".
2. Enter character name and a 4-digit PIN (confirm PIN).
3. Pick species, class, subclass, background, level.
4. App adds all matching feature cards automatically.
5. If the class casts spells, pick spells from the class list (limited by level rules).
6. Save → character page opens.

### Flow: open character
1. Home lists character names on this phone.
2. Tap a name → enter PIN (or DM master PIN) → character page.

### Flow: play session
1. Character page shows tabs: Actions, Bonus Actions, Reactions, Spells (by level), Features, Inventory.
2. Tap to spend a spell slot / Focus Point / Wild Shape use / other limited use.
3. Short Rest and Long Rest buttons refill the right resources.

### Flow: level up
1. Character page → "Level Up".
2. App shows new features for the new level and adds their cards.
3. App asks for any new choices (spells, subclass at the right level, etc.).

### Flow: move or back up a character
1. Character page → Export → saves a file.
2. Other phone → Import → pick file → character appears in Home list.

## Features
### F1. App shell, PWA install and offline — #1
- **Priority:** must
- **Complexity:** medium
- **Description:** Static web app hosted on GitHub Pages, installable to home screen, cached for offline use.
- **Acceptance criteria:**
  - [ ] "Add to Home Screen" works on iPhone Safari and Android Chrome, opens full-screen with an app icon. (verify on a real phone)
  - [ ] With airplane mode on, the installed app opens and all Library and character data loads. (verify on a real phone)
  - [x] Deploys automatically to GitHub Pages from `main`. (#14, with README install steps)
- **Depends on:** –

### F2. Rules data (SRD 5.2 with 2014 fallback) — #2, #3
- **Priority:** must
- **Complexity:** high
- **Description:** Bundle the 2024 SRD 5.2 (CC-BY-4.0) spells, class/subclass features, species, backgrounds. Where 2024 lacks something, fill in from SRD 5.1 (2014) and mark it "2014". Include a short plain-English summary per card.
- **Acceptance criteria:**
  - [x] Every SRD 5.2 spell and class feature levels 1–20 is present. (spells: #2; class/subclass features L1–20: #3)
  - [x] Cards that come from 2014 show a visible "2014" tag. (data #2/#3, "2014 rules" badge on the card #4)
  - [x] Each card has: name, type, action cost, range/duration (if any), uses/recharge, summary, full text, source. (#2/#3, see docs/card-schema.md)
  - [x] CC-BY attribution shown in an About screen.
- **Depends on:** –

### F3. Card design — #4
- **Priority:** must
- **Complexity:** medium
- **Description:** Fantasy parchment cards with ornate corner edges; border color by type (spell, action, bonus action, reaction, passive). Tap to flip: front = short summary, back = full rules text.
- **Acceptance criteria:**
  - [x] Five types each have a distinct border color and an icon/label (not color only). (#4)
  - [x] Text readable at phone width (min 16px body) without zooming. (#4, checked at 360px)
  - [x] Flip animation works by tap; works with screen reader as a button. (#4; real-phone VoiceOver/TalkBack check still to do)
- **Depends on:** F2

### F4. Library — #5
- **Priority:** must
- **Complexity:** low
- **Description:** Browse all cards without a character; search and filter.
- **Acceptance criteria:**
  - [x] Search by name returns results as you type. (#5)
  - [x] Filter by class, spell level, and card type. (#5; filters combine; "Show 2014 rules" switch too)
  - [x] Empty search shows a "No cards found" state. (#5)
- **Depends on:** F2, F3

### F5. Character creation — #6
- **Priority:** must
- **Complexity:** high
- **Description:** Name, PIN, species, class, subclass, background, level; auto-add feature cards; choose spells from class list within level limits.
- **Acceptance criteria:**
  - [x] Creating a level 3 2024 Druid adds Wild Shape, Wild Companion and the subclass cards.
  - [x] Creating a level 2 Monk adds Focus Points (2) and its Focus features.
  - [x] Spell picker only offers spells on that class list and of castable level, and enforces cantrip/prepared counts.
  - [x] Two characters with the same name on one phone are refused with a message.
- **Depends on:** F2

### F6. Name + PIN lock and DM master PIN — #7
- **Priority:** must
- **Complexity:** low
- **Description:** Home lists names; opening one needs its 4-digit PIN or a device master PIN (set once, for the DM). PIN is stored hashed. It stops casual edits, not a real security measure.
- **Acceptance criteria:**
  - [ ] Wrong PIN shows an error and does not open the character.
  - [ ] Master PIN opens any character on that phone.
  - [ ] "Forgot PIN" offers delete-character after a clear warning.
- **Depends on:** F5

### F7. Character page with tabs — #8
- **Priority:** must
- **Complexity:** medium
- **Description:** Cards grouped in tabs: Actions, Bonus Actions, Reactions, Spells by level, Features, Inventory.
- **Acceptance criteria:**
  - [x] Every card appears in exactly one tab matching its action cost. (#8: spells → Spells; other cards by type/action cost; rest → Features)
  - [x] Spells tab groups by level with slot counters at the top. (#8: read-only pips; spending comes with #9)
- **Depends on:** F3, F5

### F8. Use tracking and rests — #9
- **Priority:** must
- **Complexity:** medium
- **Description:** Tap to spend spell slots, Focus Points, Wild Shape uses, Channel Divinity, Rage, etc. Short/Long Rest buttons refill by each resource's recharge rule.
- **Acceptance criteria:**
  - [x] Spending at 0 remaining is blocked with a hint.
  - [x] Short Rest refills short-rest resources only (e.g. Focus Points, Wild Shape one use per 2024 rules); Long Rest refills all.
  - [x] Counters survive closing and reopening the app.
- **Depends on:** F7

### F9. Level Up — #10
- **Priority:** must
- **Complexity:** high
- **Description:** Button raises level, adds new features, prompts for new choices (spells, subclass, etc.).
- **Acceptance criteria:**
  - [x] Level 2 → 3 for any class prompts subclass choice if none chosen. (#10)
  - [x] New spell slots and resource maxima update automatically. (#10: numbers come from the class table; spent counts kept)
  - [x] New spell picks respect the new level limits. (#10)
- **Depends on:** F5, F8

### F10. Inventory list — #11
- **Priority:** must
- **Complexity:** low
- **Description:** Simple list per character: item name, quantity, notes, equipped toggle.
- **Acceptance criteria:**
  - [x] Add, edit, delete items; quantity +/- buttons. (#11)
  - [x] Empty state "No items yet". (#11)
- **Depends on:** F7

### F11. Custom cards — #12
- **Priority:** should
- **Complexity:** low
- **Description:** Create a card for anything not in the SRD (e.g. a non-SRD subclass from the books), with the same fields and look.
- **Acceptance criteria:**
  - [x] Custom card can be added to a character and appears in the right tab. (#12)
  - [x] Custom cards are marked "Custom". (#12)
- **Depends on:** F3, F7

### F12. Export / import — #13
- **Priority:** must
- **Complexity:** low
- **Description:** Export a character (with custom cards, counters, inventory) to a JSON file; import on another phone.
- **Acceptance criteria:**
  - [ ] Exported file imported on another phone recreates the character exactly.
  - [ ] Importing a broken file shows an error and changes nothing.
- **Depends on:** F5

## UI / UX
- Phone-first, portrait. English only.
- Screens: Home (character names + New + Library), PIN prompt, Character page (tabs), Library, Create/Level Up wizard, About.
- Parchment background, ornate card corners, color + icon per card type, tap to flip.
- Large touch targets; readable for new players; plain-English summaries first.

## Data
- Rules data: bundled JSON built from SRD 5.2 (2024) + SRD 5.1 (2014 fallback), CC-BY-4.0.
- Characters stored on the device (IndexedDB/localStorage): name, PIN hash, species, class, subclass, background, level, chosen spells, custom cards, resource counters, inventory.
- Device master PIN hash stored separately.
- Export format: one JSON file per character, with a version number.
- Nothing leaves the phone.

## Tech stack & integrations
- Static PWA (e.g. Vite + a light framework, service worker for offline).
- Hosting: GitHub Pages from public repo nikibud/dnd5.5-CheatSheet.
- No backend, no accounts, no external APIs at runtime.

## Constraints
- Free to host and run.
- No deadline.
- Only openly licensed rules text can ship in the app.

## Edge cases & risks
- SRD 5.2 has only one subclass per class; other subclasses need custom cards.
- Clearing browser data or iOS storage eviction can delete characters, so export backups matter.
- Forgotten PIN and no master PIN means the character can only be deleted.
- Multiclassing rules make auto-fill and spell slots more complex.
- 2014 fallback content may conflict with 2024 rules; must be tagged clearly.

## Open questions
- Multiclassing support in v1 or later?
- Which 2014 content exactly counts as "missing" from 2024 (e.g. extra subclasses in SRD 5.1)?

## Q&A log
1. Which game system? → "dnd5.5" (D&D 5e 2024 rules).
2. How should it get onto your phone? → 2A: web app via Add to Home Screen.
3. Where should spell and ability text come from? → 3A: built-in SRD + custom cards. "if somthing is missing in the dnd 2024 complete it with 2014 info"
4. What does "open the right player page by name" mean? → 4B: name plus a short PIN.
5. Whose phones? → 1A: each player on own phone, export/import.
6. Character creation depth? → 2A: species/class/subclass/background/level, auto cards, choose spells.
7. Track uses during a game? → 3A: yes, spend + Short/Long Rest buttons.
8. Card look? → 4A: parchment, ornate edges, color by type, flip summary/full text.
9. Screens? → 1A: Home list + PIN + tabbed character page + Library.
10. Leveling up? → 2A: Level Up button.
11. PIN details? → 3B: 4-digit PIN plus DM master PIN.
12. Where does code live? → 4A: public repo + GitHub Pages. "there is a repository called (dnd5.5-CheatSheet)"
13. Build order? → 1A: Library first, then characters + PIN, then tracking + Level Up.
14. English only, no deadline? → "yes".
15. Anything I didn't ask about? → "add inventory list too".

## Suggestions from Claude
<!-- Claude keeps adding here. Never delete; mark handled items with ✅ or ❌. -->
- [2026-12-19] 💡 Remind players to export a backup after creating a character and every few sessions (iOS can wipe web app storage).
- [2026-12-19] 💡 Add a "This turn" quick view: one Action, one Bonus Action, Reaction, movement, so new players learn the turn structure.
- [2026-12-19] 💡 Keyword tooltips on cards (Advantage, Concentration, Saving Throw) with one-line explanations.
- [2026-12-19] 💡 Concentration indicator: casting a concentration spell marks it and warns if you cast a second one.
- [2026-12-19] 💡 Wild Shape helper: show SRD beast stat cards allowed at the druid's level (CR and fly/swim limits).
- [2026-12-19] 💡 Later: optional basic sheet (HP, AC, ability scores) since many cards reference save DC and attack bonus.
- [2026-12-19] 💡 Later: share a character by QR code instead of a file.
- [2026-12-19] 💡 Rules data (#2, #3) is the biggest risk and blocks almost everything; consider starting the card design (#4) with a handful of hand-written sample cards so UI work isn't waiting on the full dataset.
- [2026-12-19] 💡 Spell slots in #9/#10 assume single-class characters; multiclassing is still an open question and would need its own issue.
- [2026-12-19] 💡 Character creation (#6) should prompt for an export backup right after saving, since #13 is the only safety net against iOS clearing storage.
- [2026-12-19] 💡 (#1) Switch app updates from silent to a "new version — reload?" prompt once character data exists (#6), and request persistent storage so iOS is less likely to wipe it.
- [2026-12-19] 💡 (#1) Add the Playwright offline check to CI (`npx playwright install chromium`).
- [2026-12-19] 💡 (#1) Optional iPhone splash-screen images.
- [2026-12-19] 💡 (#2) Many spells point to stat blocks in the SRD "Monsters" chapter (Skeleton, Zombie, Ghoul, Riding Horse, familiar beasts). A small set of creature cards would cover summons and also the Wild Shape helper idea.
- [2026-12-19] 💡 (#2) The data marks Feeblemind (2014) as `replacedBy` Befuddlement. The Library and spell picker could hide replaced 2014 cards by default, with a "show 2014" switch.
- [2026-12-19] 💡 (#2) Summaries are written by hand. A "Report a problem with this card" link (it opens a prefilled GitHub issue) would help catch mistakes.
- [2026-12-19] 💡 (#2) Spell text uses glossary terms (Prone, Restrained, Emanation, Cone…). Bundling the SRD 5.2 Rules Glossary as cards would power the keyword-tooltip idea.
- [2026-12-19] 💡 (#2) The source data merges a few paragraphs (e.g. the end of Wish). A later pass against the official SRD 5.2.1 PDF could split them.
- [2026-12-19] 💡 (#2) Creature/stat-block cards for summons and Monsters-chapter references; would also power the Wild Shape helper.
- [2026-12-19] 💡 (#2) "Report a problem with this card" link that opens a prefilled GitHub issue.
- [2026-12-19] 💡 (#2/#3) Rules Glossary cards (Bloodied, Heroic Inspiration, Expertise…) to drive keyword tooltips.
- [2026-12-19] 💡 (#2/#3) A later pass against the official SRD 5.2.1 PDF to fix merged paragraphs and confirm the 9 corrected source errors.
- [2026-12-19] 💡 (#3) Mystic Arcanum, Signature Spells and lineage spells need several named once-per-rest uses, not one counter (for #9).
- [2026-12-19] 💡 (#4) Concentration chip on the card front; show "Replaced by <2024 name>" on replaced 2014 cards; real-phone VoiceOver/TalkBack check before release; Rage axe art could be redrawn.
- [2026-12-19] ✅ (#4) User asked for small art on card fronts → added original SVG medallions per spell school / card type.
- [2026-12-19] 💡 (#5) Library: a "Kind" filter (Spells / Class features / Species / Backgrounds / Feats) and a subclass/species filter; today search is by card name only, so "Half-Elf" finds nothing (the traits are named Darkvision, Fey Ancestry…).
- [2026-12-19] 💡 (#5) Library: the 12 "Ability Score Improvement" cards come first alphabetically; consider grouping identical names into one card with a "Barbarian 4, Bard 4…" line, or default-sorting spells first.
- [2026-12-19] 💡 (#5) Library: remember the last search/filters in the URL (#/library?class=druid&level=1) so Back and sharing a link keep them.
- [2026-12-19] 💡 (#5) The #/cards-preview developer route is kept (unlinked) only for scripts/screenshots-cards.mjs; remove it with that script once the Library screenshots cover the card checks.
- [2026-12-19] 💡 (#6) Add always-prepared subclass and species spells as their own spell cards.
- [2026-12-19] 💡 (#6) Track the Wizard spellbook (6 + 2 per level), not only prepared spells.
- [2026-12-19] 💡 (#6) Add Weapon Mastery, Expertise, skills and ASI-level feat picks to creation / Level Up.
- [2026-12-19] 💡 (#6) Keep a draft of an unfinished creation wizard (sessionStorage) so leaving doesn't lose it.
- [2026-12-19] 💡 (#4/#5/#6) Run the Playwright screenshot checks in CI.
- [2026-12-19] 💡 (#7) Real-phone check of the PIN number pad and digit masking.
- [2026-12-19] 💡 (#13) Show a "last exported" date and remind players to export again every few sessions.
- [2026-12-19] 💡 (#8) "Everyone can" cards for the standard actions (Attack, Dash, Disengage, Dodge, Help, Hide, Influence, Magic, Ready, Search, Study, Utilize) from the SRD 5.2 Rules Glossary; today the Actions tab lists their names only.
- [2026-12-19] 💡 (#8) Ability scores on the character (even just the six numbers) would unlock spell save DC / spell attack in the header and "Wisdom modifier" uses on cards.
- [2026-12-19] 💡 (#8) Circle/Domain/Oath always-prepared spells as cards in the Spells tab (e.g. Circle of the Land spells), marked "always prepared".
- [2026-12-19] 💡 (#8) Real-phone check of the bottom tab bar on iPhone Safari (browser, not installed) — the floating toolbar can sit near fixed bottom bars.
- [2026-12-19] 💡 (#8) A compact header option (collapse name/numbers on scroll) so more of each card fits on small phones.
- [2026-12-19] 💡 (#8) Fixed a CSS merge slip on main (a missing `}` after `.pin-panel .wizard-nav`) that switched off every style after it, including the page background and fonts; a CSS lint (stylelint) in CI would catch this.
- [2026-12-19] 💡 (#9) Mystic Arcanum, Signature Spells and species/lineage spells (one free cast per Long Rest each) are not tracked yet: their cards have no `uses` data. Adding named sub-uses (e.g. `uses.named: ["level 6", "level 7"]`) to the card schema would let one card show several once-per-rest pips.
- [2026-12-19] 💡 (#9) Magic Initiate / feat spells "once per Long Rest without a slot" could get a free-cast pip on the spell card.
- [2026-12-19] 💡 (#9) Hit Points and Hit Dice are not tracked (no HP on the record), so the Short Rest only refills features; adding HP + Hit Dice would make Short Rest "spend Hit Dice to heal" possible.
- [2026-12-19] 💡 (#9) Arcane Recovery, Natural Recovery, Magical Cunning and Font of Magic (Sorcery Points ↔ slots) are manual today (Use on the feature, + on the slot row); a guided "recover slots" dialog that checks the level limit would help new Wizards and Druids.
- [2026-12-19] 💡 (#9) The "Uses & rests" panel sits above the tabs on every tab; for characters with many pools a collapse toggle (remembered per character) would keep cards closer to the top.
- [2026-12-19] 💡 (#9) Ability-modifier pools (Bardic Inspiration, Wholeness of Body, Tireless…) ask the player for the modifier once; storing ability scores on the character (see #8 suggestion) would fill these in automatically.
- [2026-12-19] 💡 (#9) Lay On Hands is a 5×level Hit Point pool: today it is a number with Use (–1) / +; a "heal N" amount field would be quicker.
- [2026-12-19] 💡 (#11) One-tap "Add starting equipment"; a coins row (CP/SP/EP/GP/PP); Equipped/All filter.
- [2026-12-19] 💡 (#12) Copy a custom card to another character / phone-wide custom card library; custom uses scaling with Proficiency Bonus.
- [2026-12-19] 💡 (#9) Named sub-uses for Mystic Arcanum / Signature Spells / lineage spells; Hit Points and Hit Dice so Short Rest can heal; guided slot-recovery for Arcane/Natural Recovery.
- [2026-12-19] 💡 Turn on "Automatically delete head branches" in repo settings so stacked PRs retarget to main on merge.
- [2026-12-19] 💡 (#10) Ability scores on the record would let the ASI step apply +2/+1 directly (today the feat card is added and the player writes the change on paper).
- [2026-12-19] 💡 (#10) Track the Wizard spellbook (2 free spells per level) so Level Up offers "add 2 spells to your book" instead of the whole Wizard list.
- [2026-12-19] 💡 (#10) Hit Points per level (roll or take the average) once HP is on the record.
- [2026-12-19] 💡 (#10) Level history view (what was gained at each level), and undo of more than the last level up.
- [2026-12-19] 💡 (#10) Multiclassing would need per-class levels in the record and the multiclass spell-slot table; out of scope for now.
