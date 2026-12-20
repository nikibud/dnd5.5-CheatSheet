# Spell Use button, feedback animations and combat tips

> Status: issues-created
> Repo: nikibud/dnd5.5-CheatSheet
> Last updated: 2026-12-21

## Summary
Make spells as quick to use as features. Every spell card on the character page gets one **Use** button. It spends the lowest free spell slot, and you can pick a higher slot to upcast. Using a card, taking damage and healing play a short animation, and on Android the phone vibrates. A new **Tactics** tab gives each character combat tips for their class, subclass and level, such as "Open with Entangle, then Wild Shape" for a Moon Druid. It only shows tips that use cards the character actually has.

## Goals
- Casting a spell takes one tap, and the slot count updates right away.
- Using a card or losing HP feels physical: a short animation, plus a vibration where the phone allows it.
- New players get ideas for what to do in a fight, built from their own cards.

## Out of scope
- AI-written tips. Tips are written by hand into the app.
- Tips for subclasses the app doesn't have yet. Those come later, as their own work, together with each new subclass.
- Vibration on iPhone. iOS Safari doesn't support the Vibration API, so iPhones get the animation only.
- Changing the Use buttons that feature cards already have, apart from adding the animation and vibration.

## Users & flows
### Flow: cast a spell
1. On the Spells tab (or any tab where the spell appears), the player taps **Use** on a level 1+ spell card.
2. The lowest free slot of the spell's level or higher is spent. The card glows in its school colour with a short burst of sparks, and an Android phone vibrates briefly.
3. A toast says "Cast Entangle · level 1 slot · 2 left", with Undo.
4. To upcast, the player taps the small "higher level" control next to Use and picks a free slot level, for example Lv 2.
5. With no free slot, Use is grey and can't be tapped. The card says "No slots left: they come back on a Long Rest".

### Flow: cast a cantrip
1. The player taps **Cast** on a cantrip. Nothing is counted.
2. The card plays the same animation and a short toast confirms it.

### Flow: take damage or heal
1. The player, or the DM from the party table, deals damage.
2. The HP ring shakes and flashes red, and an Android phone vibrates.
3. Healing makes the ring glow green, with no vibration.

### Flow: read tactics
1. The player opens the **Tactics** tab.
2. Tips appear in groups: Opening move, Every turn, When things go wrong, Out of combat.
3. Each tip names cards, such as Entangle or Wild Shape. Tapping a name opens that card.
4. A tip that needs a card the character doesn't have is hidden.
5. If a group would end up empty, it shows a general tip that names a type of card instead, such as "Open with a spell that holds enemies in place".

## Features
### F1. One Use button on spell cards — #48
- **Priority:** must
- **Complexity:** medium
- **Description:**
  - Replace the "Cast with a slot: Lv 1 (3) Lv 2 (2)…" row on spell cards with:
    - one **Use** button that spends the lowest free slot at or above the spell's level;
    - a small "higher level" control (a menu or row of levels) to pick another free level.
  - Warlock Pact Magic: Use spends a Pact slot.
  - Ritual spells keep the "or as a Ritual (+10 minutes): no slot" note.
  - Cantrips get a **Cast** button that counts nothing.
  - With no free slot, Use is grey and can't be tapped, and the card shows "No slots left: they come back on a Long Rest".
  - The toast says the slot level used and how many are left, with Undo.
  - In a party, the slot change syncs like any other (#34).
- **Acceptance criteria:**
  - [ ] Tapping Use on a level 1 spell with free level 1 slots spends one level 1 slot.
  - [ ] With no level 1 slots left, Use spends the lowest free higher slot, and the toast names that level.
  - [ ] The higher-level control lists only free levels at or above the spell's level, and spends the one picked.
  - [ ] With no free slot at any eligible level, Use is grey, can't be tapped, and the card shows the Long Rest message.
  - [ ] Cantrips show Cast, which changes no counters.
  - [ ] Undo gives back exactly the slot that was spent.
  - [ ] Warlock spells spend Pact slots.
  - [ ] Works at 360px with tap targets of at least 44px.
- **Depends on:** none

### F2. Feedback animations and vibration — #50
- **Priority:** must
- **Complexity:** medium
- **Description:**
  - **Card Use** (spells, cantrips and every feature Use button): the card glows in its school or type colour, with a short burst of sparks, about 0.5 s. Android phones vibrate briefly (`navigator.vibrate`).
  - **Taking damage:** the HP ring shakes and flashes red, and the phone vibrates. This applies wherever the damage comes from: the character page, the player's own card on the party table, or the DM's tools.
  - **Healing and temp HP:** the ring glows green, with no vibration.
  - Uses original CSS/SVG effects only.
- **Acceptance criteria:**
  - [ ] Every Use or Cast plays the card animation, and vibrates where supported.
  - [ ] Damage plays the red shake on the HP ring and vibrates. Healing plays the green glow with no vibration.
  - [ ] Damage from the DM shows the same feedback on the player's phone when it arrives.
  - [ ] Nothing breaks on iPhone, where vibration is skipped.
  - [ ] With "reduce motion" on, the movement is replaced by a short colour change.
- **Depends on:** F1 (for the spell Use button)

### F3. Settings: vibration and animations — #51
- **Priority:** should
- **Complexity:** low
- **Description:**
  - On the Settings screen, two switches: Vibration (on by default) and Animations (on by default).
  - The settings are stored on the device.
  - The app also follows the phone's "reduce motion" setting.
- **Acceptance criteria:**
  - [ ] Vibration off: no vibration anywhere.
  - [ ] Animations off: no card or HP animation.
  - [ ] Both settings stay after closing and reopening the app.
- **Depends on:** F2

### F4. Tactics tab with combat tips — #49 (engine + Druid/Moon), #52 (martial tips), #53 (caster tips)
- **Priority:** must
- **Complexity:** high (writing good tips for 12 classes and 13 subclasses across levels 1–20)
- **Description:**
  - **The tab:** a new Tactics tab on the character page.
  - **Where the tips come from:** they are hand-written in a data file (e.g. `data/tactics/*.json`) in our own words. Each tip has:
    - class, and optionally subclass;
    - a minimum level;
    - a group: Opening move, Every turn, When things go wrong, Out of combat;
    - the text;
    - the cards it names, as card ids;
    - a general fallback that names a type of card (e.g. "a spell that holds enemies in place").
  - **What a character sees:** tips for their class and subclass, at or below their level, whose named cards they all have (prepared or known spells, features, custom cards).
    - A tip with a missing card is hidden.
    - If a group has no tips left, it shows the general fallback of one of its tips instead.
  - **Card links:** card names in tips are links that open the card.
  - **Coverage:** v1 covers the 12 SRD classes, their SRD subclass, and Circle of the Moon. More subclasses get tips when they are added.
- **Acceptance criteria:**
  - [ ] Boris (Moon Druid 5 with Entangle prepared) sees a tip like "Open with Entangle, then Wild Shape".
  - [ ] Without Entangle prepared, that tip is hidden.
  - [ ] A level 1 Druid sees no Wild Shape tips.
  - [ ] A group with no usable tips shows a general tip naming a card type.
  - [ ] Tapping a card name in a tip opens that card.
  - [ ] Every class and every subclass the app has gets at least 2 tips per group at level 1 or above (data validation test).
  - [ ] A data test checks that every card id named in the tips exists.
- **Depends on:** none (built after F1 and F2)

## UI / UX
- Mobile first: 360px with no sideways scroll, tap targets of at least 44px, and English only.
- The Use button keeps the existing res-btn look. The higher-level control is small and sits next to Use.
- Animations are short (about 0.5 s) and follow reduce motion.
- The Tactics tab uses the same card colours as elsewhere. Tips are short, one or two sentences each.

## Data
- Tips live in a new hand-written data file. Each tip has: class, optional subclass, minimum level, group, text, card ids, and a fallback text.
- The vibration and animation settings are stored on the device, in localStorage or the existing settings store.
- Nothing new goes online. Slot changes already sync in a party (#34).

## Tech stack & integrations
- Existing Preact + TypeScript + Vite PWA.
- Vibration API (`navigator.vibrate`), checked before use. It is not available on iOS.
- CSS animations plus `prefers-reduced-motion`.

## Constraints
- Tips must be our own wording, not copied from books.
- No new paid services.

## Edge cases & risks
- **Multiclass:** the app has no multiclassing today, so it isn't covered.
- **Upcast menu at 360px:** with many slot levels free, the menu must still fit.
- **Rapid taps:** each tap spends one slot, and Undo works on the last one.
- **DM damage while offline:** the animation plays when the change arrives.
- **Vibration:** some Android browsers ignore it when the page isn't in focus. That is acceptable.
- **Tip writing:** 12 classes × 4 groups × levels is a lot of text. Its quality needs a review pass by the user.

## Open questions
- None.

## Q&A log
1. Which cards should get the new Use button? Answer: **B, spell cards: one big Use instead of the Lv buttons.**
2. One tap on Use for spells? Answer: **A, spend the lowest free slot, with a "cast at higher level" option.**
3. Where should the combat tips come from? Answer: **B, general tips per class, written into the app.**
4. Where should the tips live? Answer: **A, a new Tactics tab.**
5. Per class only, or per subclass too? Answer: **A, class and subclass.**
6. Should tips change with level? Answer: **A, yes, they unlock by level.**
7. Layout? Answer: **A, groups: Opening move / Every turn / When things go wrong / Out of combat.**
8. Cantrips? Answer: **B, a Cast button that counts nothing.**
9. Out of slots? Answer: **B, grey and can't be tapped.**
10. User added: "every time you use a spell card i want a small animation activated on the card and a vibration if it is on phone app same to taking a hit and losing hp , and only animation for gaining hp"
11. Spell Use animation? Answer: **A, a glow in the school colour with a short burst of sparks.**
12. Hit and heal look? Answer: **A, red shake plus vibration for a hit, green glow for a heal.**
13. Feature Use buttons too? Answer: **A, yes, every Use button.**
14. On/off switches? Answer: **A, yes, two switches, and follow reduce motion.**
15. Which subclasses get tips? Answer: **B, the current ones now, and more subclasses later as their own work.**
16. Should DM damage from the party table shake and vibrate the player's phone? Answer: **A, yes.**
17. Tappable card names in tips? Answer: **A**, plus: "if the character doesnt have the card then dont show the suggestion and if there are no cards avaliable write a similar card type"
18. Build order? Answer: **A, the Use button and animations first, then Tactics.**
19. User added when creating issues: "i want the issues for the animations to have clips of the animation in the issue report when finish" → #50 and #51 require GIF clips in the report.

## Suggestions from Claude
<!-- Claude keeps adding here. Never delete; mark handled items with ✅ or ❌. -->
- [2026-12-21] 💡 iPhones can't vibrate from a web app. If vibration matters there, a native wrapper (Capacitor) would be needed later.
- [2026-12-21] 💡 Concentration: when a concentration spell is cast while another is active, show "You'll drop Bless". This helps new players and fits the Use button.
- [2026-12-21] 💡 Tactics could highlight a tip during the player's own turn in fight mode (#38), e.g. "Your turn: try …".
- [2026-12-21] 💡 Let the user mark a tip as "not useful" to hide it, stored on the device.
- [2026-12-21] 💡 (issues) F4 split into the engine + Druid/Moon tips (#49) and two tip-writing batches (#52 martial, #53 casters) so each fits one agent. #48 and #49 can run in parallel, as can #52 and #53.
- [2026-12-21] 💡 (issues) GIF clips for #50/#51: record Playwright frames and assemble with ffmpeg or a small gif encoder; keep each clip under ~2 MB so it plays inline on GitHub.
