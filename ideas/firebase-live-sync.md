# Live party table (Firebase)

> Status: issues-created
> Repo: nikibud/dnd5.5-CheatSheet
> Last updated: 2026-12-20

## Summary
Connect the D&D 5.5 Cheat Sheet app to the user's Firebase project (Cloud Firestore) so a party plays at one shared, live "table". The DM creates a party with a join code. Players join with a character, and its changing numbers (HP, conditions, spell slots, uses) sync live. Everyone sees the party as cards laid out on a table. The DM can change anyone's numbers, and players can only view the others. In a fight, the DM sets the turn order and everyone sees whose turn it is.

## Goals
- The DM sees every player's HP, conditions, slots and uses live, within about a second of a change.
- The DM can change those numbers (damage, healing, conditions), and the player's phone updates live.
- Players see the same party table, read-only for the other members.
- Works at a table with bad signal: changes are kept and synced later, with a small "signal lost" notice.
- The app keeps working with no party and no Firebase at all, exactly as today.

## Out of scope
- Syncing the whole character (features, spells, inventory, level). Only the changing numbers sync (user: 2B, 1B). Everything else still moves by export/import.
- The DM giving items or levels to players.
- Using the same character on two devices at once (user: 4B).
- Accounts or Google sign-in. Nobody signs in; the join code is enough.
- Locking a party's join code (user: 5B, the code always works).
- Chat, dice rolling, maps, monster stat blocks.

## Users & flows
### Flow: DM creates a party
1. Home › Parties › Create party. The DM types a party name.
2. The app shows the party's 6-letter **join code** to share with players, and a separate **DM code**.
3. The DM lands on the party table (empty until players join).
4. A DM can have several parties and pick one from a list.

### Flow: DM opens the party on another device
1. Parties › "I'm the DM" › type the DM code.
2. That device becomes a DM of the party too.

### Flow: Player joins
1. On their character page (unlocked with its PIN), the player taps **Join party** and types the join code.
2. The character's live numbers start syncing. The character page shows the party name and a **Party table** button.
3. Each character can be in one party at a time.

### Flow: Playing
1. Player taps Use on Wild Shape, spends a slot or takes damage: every phone at the table updates.
2. DM taps Boris's card on the table, takes 7 HP off and adds Poisoned: Boris's phone shows 24/31 HP and Poisoned.
3. Signal drops: a small banner says "No signal · changes will sync". Changes keep working and sync when signal returns. The banner then disappears.

### Flow: Leaving
1. Player taps Leave party, or the DM removes a player from the table.
2. That character's online numbers are deleted. The character stays on the player's phone.

## Features

### F1. HP and conditions on the character — #30
- **Priority:** must
- **Complexity:** medium
- **Description:** The app doesn't track HP today. Add, on the character page: current HP, max HP, temporary HP, death saves (3 successes / 3 failures), conditions from the 2024 rules (Blinded, Charmed, Deafened, Exhaustion with level 1–6, Frightened, Grappled, Incapacitated, Invisible, Paralyzed, Petrified, Poisoned, Prone, Restrained, Stunned, Unconscious). Works offline and without a party, stored in the character record (schema migration) and included in export/import.
- **Acceptance criteria:**
  - [ ] A player can set max HP, take damage, heal and add temp HP. Damage uses temp HP first, and HP never goes below 0 or above max.
  - [ ] At 0 HP the death-save trackers appear; healing above 0 clears them.
  - [ ] Conditions can be added and removed, each with an icon; Exhaustion shows its level.
  - [ ] A Long Rest restores HP to max, clears temp HP and death saves, and lowers Exhaustion by 1 (2024 rule).
  - [ ] Old characters open without errors (migration) and export/import keeps the new fields.
- **Depends on:** —

### F2. Firebase connection — #31
- **Priority:** must
- **Complexity:** high
- **Description:** Add the Firebase web SDK (modular, tree-shaken) with Cloud Firestore and Anonymous Authentication, using the user's existing Firebase project. The `firebaseConfig` comes from build-time variables (`VITE_FIREBASE_*`, set as GitHub Actions variables for the Pages build). Firestore uses its persistent local cache (IndexedDB) so changes survive no signal and app restarts. Firestore security rules live in the repo (`firestore.rules`) with tests run against the Firebase emulator. Without config, all party features are hidden.
- **Acceptance criteria:**
  - [ ] With no Firebase config, the app looks and works exactly as today.
  - [ ] With config, a device signs in anonymously on first use of a party feature, not on app start.
  - [ ] `firestore.rules` is in the repo, with emulator tests covering every rule in F3–F7.
  - [ ] README explains how to put the project's config in the GitHub Actions variables and deploy the rules.
- **Depends on:** —

### F3. Parties: create, list, DM code — #32
- **Priority:** must
- **Complexity:** medium
- **Description:** A DM creates any number of parties. Each party has a name, a 6-letter join code (no look-alike letters such as O/0, I/1) and a separate DM code. Typing the DM code on another device adds it as a DM of that party. The join code always works (no lock).
- **Acceptance criteria:**
  - [ ] Creating a party shows its join code and DM code, with a Copy button for each.
  - [ ] The DM's Parties list shows all their parties; tapping one opens its table.
  - [ ] The DM code on a second device makes it a DM; a wrong code shows an error and changes nothing.
  - [ ] A non-DM can't read the DM code or change the party (rules test).
  - [ ] The DM can delete a party, which deletes all its members' online numbers.
- **Depends on:** F2

### F4. Join and leave a party with a character — #33
- **Priority:** must
- **Complexity:** medium
- **Description:** From an unlocked character page, the player joins with the join code. The character's public summary (name, species, class, subclass, level) and live numbers are written to the party. A character is in at most one party. Leaving, or the DM removing the player, deletes that character's online data.
- **Acceptance criteria:**
  - [ ] A wrong join code shows "No party with that code" and changes nothing.
  - [ ] After joining, the character page shows the party name, a Party table button and Leave party.
  - [ ] Leave party deletes the online data; the character stays on the phone with its numbers.
  - [ ] When the DM removes the player, the player's phone shows "Removed from <party>" and stops syncing.
  - [ ] A player can only write their own character's data (rules test).
- **Depends on:** F2, F3

### F5. Live sync of the numbers — #34
- **Priority:** must
- **Complexity:** high
- **Description:** Synced fields: current/max/temp HP, death saves, conditions and Exhaustion level, spell slots spent, and every resource's spent uses (Wild Shape, Focus Points, Adrenaline Rush…). A change on the player's phone is written to the party; a change from the DM is applied to the player's local record. If both change the same field, the latest write wins. The PIN, features, spells and inventory never go online.
- **Acceptance criteria:**
  - [ ] In a party, a player can still change their own HP, temp HP, death saves, conditions, spell slots and uses from their character page, exactly as without a party.
  - [ ] A player's change shows on the DM's table within 2 seconds on a normal connection.
  - [ ] A DM's change shows on the player's character page within 2 seconds, and is saved in the player's local record.
  - [ ] Only the listed fields are online; the online data contains no PIN hash, inventory, notes or spell lists (test).
  - [ ] Changes made with no signal sync after the connection returns, even if the app was closed in between.
- **Depends on:** F1, F4

### F6. Party table view — #35
- **Priority:** must
- **Complexity:** high
- **Description:** A screen that looks like a card game on a table: a table surface (wood or felt) with one small card per character, laid out like cards dealt around a table. Each summary card shows only the character's name, HP (number and bar) and condition icons. Tapping a card opens its full details: HP, temp HP, death saves, conditions, spell slots and resource uses, plus class/level. Everyone in the party sees the table. Only the DM can change numbers on it; players see the others read-only, and change their own numbers from their character page.
- **Acceptance criteria:**
  - [ ] Every member appears as a card on the table, with name, HP and condition icons only.
  - [ ] A character at 0 HP looks clearly different (e.g. card tilted and greyed, with death saves shown).
  - [ ] Tapping a card opens all its details; closing returns to the table.
  - [ ] The DM sees edit controls in the details; a player sees none for other characters (and the rules refuse such writes).
  - [ ] The table fits 2–8 cards on a 360 px wide phone with no sideways scroll, and works in landscape.
- **Depends on:** F4, F5

### F7. DM controls — #36
- **Priority:** must
- **Complexity:** medium
- **Description:** In a card's details, the DM can deal damage, heal, set temp HP, add/remove conditions, change Exhaustion, and adjust slots and uses. The DM can remove a member from the party.
- **Acceptance criteria:**
  - [ ] Damage and healing follow the same rules as F1 (temp HP first, 0–max).
  - [ ] Remove player asks for confirmation, then deletes that member's online data.
  - [ ] Every DM change is visible on the player's phone (F5).
- **Depends on:** F6

### F8. "Signal lost" notice — #37
- **Priority:** should
- **Complexity:** low
- **Description:** While in a party, a small banner shows when the device is offline or has changes not yet synced: "No signal · changes will sync". It disappears once online and all changes are synced. Party features never block on the connection.
- **Acceptance criteria:**
  - [ ] Turning on airplane mode shows the banner within a few seconds.
  - [ ] Changes made meanwhile are kept, and sync when signal returns; the banner then disappears.
  - [ ] Outside a party, no banner is shown.
- **Depends on:** F5

### F9. Fight mode and turn order — #38
- **Priority:** must
- **Complexity:** medium
- **Description:** On the party table the DM has a **Start fight** button. It opens a list of everyone at the table plus a **DM** spot (for monsters and NPCs). The DM types a number for each to set the order of play: 1 goes first, then 2, and so on. When the fight starts, every phone in the party shows the turn order, and the card whose turn it is gets a small highlight (a glow) on the table. The DM taps **Next turn** to move on, and the player whose turn it is can tap **End my turn** on their phone (only on their own turn); after the last one it goes back to 1 and the round number goes up. The DM's spot appears as its own card on the table during a fight. **End fight** clears the order and highlight for everyone.
- **Acceptance criteria:**
  - [ ] Only the DM sees Start fight, Next turn and End fight (and the rules refuse these writes from players).
  - [ ] The player whose turn it is sees **End my turn**; tapping it moves to the next one exactly like Next turn. Other players don't see it, and the rules refuse it when it isn't their turn.
  - [ ] If the DM and the player both end the same turn at once, the turn moves on only once.
  - [ ] The DM can't start until every participant, the DM spot included, has a number; two with the same number show an error.
  - [ ] During a fight, every phone shows the order (1, 2, 3…) and the round, and the current card is highlighted within 2 seconds of Next turn.
  - [ ] The highlight is not colour-only: the current card also says "Your turn" / "<name>'s turn" for screen readers.
  - [ ] A player on their own character page also sees when it is their turn.
  - [ ] After the last one, Next turn goes back to 1 and the round goes up by 1.
  - [ ] End fight removes the order and highlight from every phone.
  - [ ] A player who joins or is removed mid-fight: removed players drop out of the order; new players are added at the end until the DM changes it.
- **Depends on:** F6, F7

## UI / UX
- Home gets a **Parties** entry (DM: create / list / "I'm the DM"). The character page gets Join party / Party table / Leave party.
- Party table: table surface background, small cards like playing cards dealt around it, the app's existing parchment card style and stylized edges. HP as a number plus a coloured bar; conditions as small icons (with text labels for screen readers).
- Details open as a sheet over the table.
- Signal banner: small, at the top, not covering buttons.
- English only, phone first, works in landscape.

## Data
- Firestore, roughly:
  - `parties/{partyId}`: name, joinCode, dmUids[], createdAt.
  - DM code kept so only DMs can read it (e.g. a private subdocument); exact rule design in a design note for F3.
  - `joinCodes/{code}` → partyId (single-document `get` only, no listing).
  - `parties/{partyId}` also holds the fight: active, round, order [{id: characterId | "dm", position}], currentIndex.
  - `parties/{partyId}/members/{characterId}`: ownerUid, name, speciesId, classId, subclassId, level, hp {current, max, temp}, deathSaves {successes, failures}, conditions[], exhaustion, slotsSpent, resourcesSpent, updatedAt, updatedBy.
- Local record: new HP/conditions fields (F1) and the party link (partyId, joined at).
- Nothing personal is stored: anonymous users, character names only. The PIN never leaves the phone.

## Tech stack & integrations
- Existing app: Preact + TypeScript + Vite PWA on GitHub Pages, IndexedDB.
- Firebase JS SDK (modular): `firebase/app`, `firebase/auth` (anonymous), `firebase/firestore` with `persistentLocalCache`, `onSnapshot` listeners, snapshot `metadata.hasPendingWrites` / `fromCache` plus the browser online/offline events for F8.
- Firebase emulator suite for rules tests in CI.
- The user's existing Firebase project; config injected at build time.

## Constraints
- Must stay on Firebase's free plan for a normal group.
- The app must keep working offline and with Firebase unconfigured.
- Keep the Firebase SDK out of the first-load bundle (load it only when a party feature is used).
- Never commit a service account key. The web `firebaseConfig` is public by design.

## Edge cases & risks
- Clearing the browser's storage loses the anonymous sign-in, so the device can no longer write its member data. Needs a way to rejoin (e.g. join again with the code, replacing the old member entry for that character).
- Both DM and player change HP while offline → latest write wins; a rare lost update is accepted.
- The DM deletes a party while players are in it → players see "This party was closed" and keep their local data.
- Anyone with the join code can join (the code always works) — acceptable per the user, but rules must stop joiners from changing others.
- Player deletes the character while in a party → also delete its online data (or the DM removes it).
- Security rules are the only protection; they need tests.

## Open questions
- Card art for the table: reuse the card-type medallions, or a class icon per character?
- Max members per party (proposed 8, to fit the table layout).

## Q&A log
1. What should update live? → "1D" (DM sees everyone live, own devices, DM changes characters — all of the above).
2. Which data goes online? → "2B" (only the changing numbers: uses, slots, HP).
3. How do people join? → "3A" (party with a 6-letter join code, no accounts).
4. Firebase project? → "4B" (already have one).
5. Track HP? → "5A" (yes, add HP tracking).
6. 1D vs 2B conflict → "1B" (numbers only; drop DM item/level edits).
7. Firestore or Realtime Database? → "why use realtime and why use firestore?" → explained; then "1A" (Firestore).
8. HP tracking detail → "3 A and B" (current/max/temp HP, plus death saves and conditions).
9. Who can change what? → "4A" (DM changes everyone, players only their own).
10. No signal? → "5A but add a little notification that signal is lost".
11. "does realtime changes will be visable on firestore like hp deduction ?" → yes, live listeners, about a second.
12. DM screen: cards or compact table? → "what do you mean by compact table" → explained; then "i wont a sumorized icons (only hp and effects) and after clicking on one it will open all the other information and i want the icons to be displayed like a card game on a table".
13. Parties per DM → "3B" (several parties).
14. Leaving → "4A" (player leaves / DM removes, online data deleted).
15. Join code lock → "5B" (code always works).
16. Who is the DM? → "3A" (creator, plus a DM code for another device).
17. Same character on a second device → "4B" (not needed).
18. Anything I didn't ask? → "once there is a party connected i want the player to be able to see the table icons like the dm but cant change things only view the other party members".
19. "i just want to make sure that players are still able to change their hp and spell usage" → yes: players change their own numbers from their character page (added to F5); only other members are read-only.
20. "add a button for the dm to start fight and be able to choose by numbers the order of playing , so that every one can see who turn it is by the one it his turn a small highlight to indicate his turn , the dm also gets a spot in the turn rotation" → F9.
21. Can the player end their turn too? → "the player can end aturn too". Numbers as positions or initiative rolls? → "number position" (1 goes first).

## Suggestions from Claude
<!-- Claude keeps adding here. Never delete; mark handled items with ✅ or ❌. -->
- [2026-12-20] 💡 Build F1 (HP and conditions) first: it's useful without Firebase and is what the table shows.
- [2026-12-20] 💡 Load the Firebase SDK lazily (dynamic import) so the offline-first app stays small for people who never join a party.
- [2026-12-20] 💡 Write the Firestore rules test-first against the emulator; they are the only thing stopping a joiner from editing others.
- [2026-12-20] 💡 ✅ Initiative / turn order on the table: user asked for it, now F9.
- [2026-12-20] 💡 Later: a short "last change" line in the details ("DM: −7 HP, 2 min ago") helps players see what the DM did.
- [2026-12-20] 💡 Show a small "DM" crown on the table for the DM device, and the party name + join code at the top for easy sharing.
- [2026-12-20] 💡 Issues created (#30–#38). #30 (HP) and #31 (Firebase) have no blockers and can run in parallel. #31 is the riskiest: it needs the user's firebaseConfig and the rules deployed to their project, so it will need the user once.
- [2026-12-20] 💡 Defaults used for the open questions: class icon on each table card, max 8 characters per party.
- [2026-12-20] 💡 Firebase project is `dnd-cheetsheet`; its web config is in /mnt/project-files/firebase/firebase-config.json (shared project folder). Commit it in the app (e.g. src/party/firebaseConfig.ts) instead of GitHub Actions variables: it's public by design, and this environment can't set Actions variables. Restrict the API key to the nikibud.github.io referrer later.
