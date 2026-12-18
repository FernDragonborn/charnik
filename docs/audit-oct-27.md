# Audit — 0.8.2 (2026-10-27), with the 0.8.1 security audit (2026-10-22)

Two reads of the tree. The 0.8.1 audit (`S1`–`S7`) looked for vulnerabilities only. The 0.8.2 audit,
on `dc5f4a06`, also looked for bugs: rules, play state, data loss, content packs, and UI state. What
the first one closed is not repeated in the second unless the fix proved incomplete.

The threat model is `internals/security.md`: content and packs are untrusted, the page is the thing
being contained, and the Rust side decides what the page may reach.

How 0.8.2 was read: seven zones in parallel. Every finding was confirmed by a throwaway test, a
Playwright drive, or an unambiguous code trace, and the most important ones were re-read by hand.

- **CONFIRMED** — reproduced by a probe, or traced with no gap.
- **LIKELY** — the code does exactly this, but the rule cannot be checked (the shipped SRD carries
  no "Combat" or "Resting" chapter, only data CSVs), or the behaviour needs the real desktop app.

A finding marked **closed** names the test or probe that holds it. Every other finding is open: its
heading still carries the CONFIRMED / LIKELY it was found with, and where it has moved into a tracker
the text names the item (`work/*.md`).

A box is ticked by the rule in `internals/work-artifacts.md` ▸ "A box turns `[x]`…" and no other
way. The file is deleted, with its line in `README.md`, once every box is ticked.

## Decisions taken for the open items

- **D8 · Undo update** offers three ways out, each said in the dialog: keep my changes as a backup and
  roll back; roll back and carry my changes over (the same merge an update applies); roll back and
  discard my changes.
- **U7 · Rests** get an Undo, not a confirmation. The rest's log line carries a compact delta of the
  play state it changed (only the fields that moved, `hp 22→15`), and Undo applies it in reverse.
  Every act that changes play state writes the same delta, so a line says who took what at a glance and
  any line can later be reversed; informational lines fold away in the log. Rewinding a character
  through its whole log is a tracker item; reversing a level-up is a build change, not part of it.
- **U5 · Spellbook Cast** casts the way Combat does (a slot spent, the dice rolled), and the slots sit
  in the Spellbook header beside the prepared count, so the slot a cast took is seen to go. Pin is
  `ui.spellsPinned`.
- **R14 · Crits.** An attack whose d20 shows the character's crit face (20, or a Champion's 19/18)
  rolls its damage as a crit at once. A crit without that face (a paralysed target) stays the player's
  toggle, which turns a crit off as well as on. `roller.md` and `effects.md` change with it.
- **R14 · Division of negatives** stays floored towards −∞, as RAW; `effects.md` ▸ "Rounding" says why.
- **R14 · Size, capacity and multiclassing** are transcribed from SRD 5.1 / 5.2.1 into
  `charnik-content-srd`, and the code reads the columns.
- **R14 · The dice tray** takes at most 500 dice on one line; a longer line says so and rolls nothing.
- **"Not checked"** stays open in this pass; only D13 and R14 are closed.

---

## Priorities at 0.8.2

1. A player loses their own rule edits after "Yes, keep my changes", or after saving a translation (D1).
2. On first run the chosen folder is ignored for the whole session, so characters "vanish" after a
   restart (D2).
3. Editing or forking an article with two or more effects breaks its mechanics (D3).
4. A deleted character comes back (D4). Deleting a hand-copied character folder deletes the original (D5).
5. A character stops saving once a fractional number reaches play state: temp HP 2.5, dice-based
   resource recovery (D6).
6. Rules: Wizard, Sorcerer and Monk are trained in every armour (R1). A Dwarf in heavy armour loses
   speed (R2). Paladin 1 / Ranger 1 gets spell slots (R3).
7. Combat: entering combat resets the round, so timed effects live longer (R4). The second damage
   type of a blow that drops a character to 0 HP records a death-save failure (R5).

---

## D · Player data: loss and corruption

### [x] D1 · Edits to an SRD file are silently overwritten by the next update — high · closed

A player opens an SRD CSV in Excel and writes a house rule (`8d6` → `10d6`). On launch the app says
"This is allowed, nothing is lost… Yes, keep my changes", and the player agrees. The next app seed or
pack update silently replaces the file. A pack keeps one `.prev` generation; only translation cells
carry over, the house rule does not.

A second path needs no dialog: saving a translation of any row in such a file restamps the whole file
(`translate.ts` ▸ `patchRowColumns`). The drift disappears, and the protection with it.

Why: "the user's file" and "the file drifted from its stamp" were one fact. Restamping (`restamp.ts`,
`review.svelte.ts` ▸ `autoAdoptDrift`) made the file "pristine" again for `isProtectedText`
(`disk.ts`), so the seed (`provider.ts`) and the pack diff (`remote/diff.ts`) both treated it as
replaceable. Probe: edit → `restampText` → seed v2 gave `preserved: []`, edit gone.

**Fix:** adoption is its own fact in the stamp (`#content-adopted`), written by every in-app re-stamp
of a file that drifted or had no stamp, and `isProtectedText` honours it. Saving a translation keeps
it. Settings ▸ Content health lists adopted files with a way to hand each back to updates. **Held
by** `provider.test.ts` ▸ UPDATE keeps a hand-edit the user adopted in the app, and ▸ replaces an
adopted file once the user hands it back; `restamp.test.ts` ▸ restampFiles for the user.

### [x] D2 · First run: the chosen folder is ignored for the whole first session — high · closed

The player picks their own folder on first run and creates characters. After a restart the folder is
empty, and everything from the first session sits in `Documents/charnik`.

Why: the roster mounts behind the first-run modal and calls `loadRoster()` at once
(`routes/+page.svelte`). `TauriStorage` computes its root once and caches it (`#root ??=`). No pointer
exists yet, so `<Documents>/charnik` is cached. `confirmDataDir` (`+layout.svelte`) saves the pointer
but never calls `resetUserStorage()`, and `loadContentStore()` without `remount` does not reopen
storage. Nobody sees an error, because `Documents/charnik` is in the static scope.

**Fix:** `confirmDataDir` calls `resetUserStorage()` right after `setDataDirOverride`, then reloads
the roster from the chosen folder. **Held by** a run on the desktop app under a fresh identifier:
first run, another folder picked, a character created — it was written to the chosen folder and
not to `Documents/charnik`.

### [x] D3 · Editing or forking an article with several effects breaks its mechanics — high · closed

`rowToDraft` (`homebrew.ts`) joined arrays with `,`, while `effectsField` (`schema-cells.ts`) splits
effects on `;`. So `["adv:attack", "speed:+10"]` became one unknown token `adv:attack,speed:+10`, and
the bonuses turned into a text note.

**Fix:** `effects` is joined with `EFFECT_TOKEN_SEPARATOR`, the one `effectsField` splits on. **Held
by** `homebrew.test.ts` ▸ a row with several effects keeps every one through rowToDraft → upsert →
parse.

### [x] D4 · A deleted character comes back — high · closed

Delete the last character and open Combat: about a second later the character is back in the roster
(1 → 0 → 1).

Why: the `combat` singleton's "no active character" branch did not clear `this.character`
(`combat-view-model.svelte.ts`). The autosave `$effect` (`combat/+page.svelte`) scheduled
`saveCharacterGuarded` of the old object on mount. The `checked` mode compares only against a file
that exists (`repository.ts`), so a missing file is simply written again. Besides, `deleteCharacter`
was not on the character's queue: a save queued after a delete recreated the file, and a late
`appendLog` left a folder with a lone `log.jsonl`.

**Fix:** `load()` drops the previous character when none is active. `deleteCharacter` runs on the
character's queue and remembers the slug, so a play save of a copy that was on disk (rev ≥ 1) and a
late log line write nothing; a new character reusing the slug still saves. A play save into a held
file that vanished outside the app is a conflict, not a silent rewrite. **Held by**
`character.test.ts` ▸ a deleted character stays deleted, and ▸ a play save into a file removed
outside the app asks; a Playwright drive (open → delete → Combat → roster) stayed at 0.

### [x] D5 · A hand-copied character folder: deleting the copy deletes the original — medium · closed

`characters.md` calls copying a folder by hand a normal case. But copying `bob-a1b2/` to `bob-copy/`
showed two `bob-a1b2` in the roster; edits to the "copy" went into the original; deleting the copy's
row deleted the **original** with its backups. A folder renamed by hand did not open at all
(`not found`).

Why: the save path came from the `id` inside the file (`repository.ts`), and the roster used `c.id`
rather than the folder name.

**Fix:** every read sets `id` to the folder name (`repository.ts` ▸ `anchoredTo`); the file's `id`
follows on the next save. **Held by** `character.test.ts` ▸ a folder copied or renamed by hand is its
own character.

### [x] D6 · A fractional or infinite number in play state blocks every later save — medium · closed

- **Temp HP field** (`setTempHp`, `play/hit-points.ts`) did not round: `2.5` or `1e999` (`Infinity`)
  were stored as is.
- **Dice-based resource recovery** (`effects/recharge-amount.ts`) did not round its flat part:
  `dawn(1d4+level/2)` gave 5.5 uses, `per_slot(1d6+inf)` gave `NaN`.

The schema requires `int`, and `saveCharacter` refuses an invalid character, so every save after that
was refused with a toast.

**Fix:** temp HP is rounded and an infinite one refused; a recharge count is floored and an infinite
one restores nothing. **Held by** `hit-points.test.ts` ▸ temp HP stays a whole number the save can
hold, and `recharge-amount.test.ts` ▸ gives back whole uses.

### [x] D7 · Unknown character fields vanish on the next save — medium · closed

`characterSchema` was a plain `z.object`, and zod 4 strips unknown keys. A hand-written `notes` or
`build.backstory` vanished on the first autosave. The dangerous case: a newer build adds a field
without raising `schemaVersion` (additive changes do not raise it), and an older build on a second
machine, over a synced folder, opens the file and erases the field with no conflict.

**Fix:** not `.loose()`, which would widen `Character` to any key and lose the type check on every
field. A save carries the stored file's unknown keys over at the top level and in `build`, `play` and
`ui` (`schema.ts` ▸ `withUnknownKeysOf`), from a file at this `schemaVersion` or newer. Unknown keys
inside a row are not carried. **Held by** `character.test.ts` ▸ a field this build does not know
survives a save.

### [x] D8 · "Undo update" on a pack discards everything changed since — medium-high · closed

`rollbackPack` (`install.ts`) moved live → `.new`, then `.prev` → live, then deleted `.new`. `.prev`
lives until the next apply, possibly months. One click with no confirmation
(`PackUpdatesSettings.svelte`) discarded every translation, edit and note made since.

**Fix:** "Undo this update" opens `PackUndoDialog` with the three ways out decided above
(`ROLLBACK_MODE`). **Held by** `install.test.ts` ▸ undoing an update: what becomes of the changes
made since.

### [x] D9 · An unclosed quote in a CSV silently swallows every following row — medium · closed

One stray `"` in an Excel cell and every row below it disappeared from the compendium, with nothing in
Content Health. `parsed.errors` from Papa was read nowhere (`loader.ts`, `homebrew.ts`,
`translate.ts`, `locale-merge.ts`, `remote/diff.ts`). Worse, saving a translation or homebrew in such
a file wrote the broken parse back to disk. Extra cells in a row and a second column with the same
header were lost the same way.

**Fix:** one parse, `csv-table.ts` ▸ `parseCsvTable`, reports an unclosed or stray quote, extra cells
and a repeated header. The loader raises `contentIssue.damagedCsv`; the homebrew and translation
writers refuse with `DamagedCsvError`; a pack merge leaves a damaged incoming file as its own bytes.
**Held by** `csv-table.test.ts`.

### [x] D10 · One locked file stops all content from loading — medium · closed

After an app update with an SRD CSV open in Excel, launch showed the content error screen until Excel
was closed.

- `loader.ts` read files through `Promise.all`, so one `EBUSY` cancelled everything (confirmed).
- The seed (`provider.ts`) threw out of `buildGraph` when a rename hit an open file.
- `storage/tauri.ts` ran `stat` on a file that vanished during the listing.

**Fix (reads):** a file that cannot be read is `contentIssue.unreadableFile` on that file, and the
rest loads. **Held by** `csv-table.test.ts` ▸ a file that cannot be read.

**Fix (seed and listing):** a file the seed cannot write is named in `failed`, the rest go through,
and the version marker is left so the next launch seeds again; a listed entry that vanished before
its `stat` is skipped, and one that will not say its date is listed without it. **Held by**
`provider.test.ts` ▸ UPDATE goes past a file another program holds, and `/dev/locked-seed` on the
desktop app with the file held open by another process (`tooling.md`): ALL PASSED. The vanished
`stat` is a race no probe can time; it is held by the code alone.

### [x] D11 · A demo folder without `demo-seeded.json` breaks roster and combat on every launch — medium · closed

It happens when only `characters/` is moved to a new folder. `seedDemoIfFirstRun`
(`store.svelte.ts`) saved a fresh demo at rev 0 in `checked` mode over a `karroth` at rev ≥ 1 and got
a `CharacterConflictError`. The data was intact, but the app was blocked.

**Fix:** a demo folder that exists only gets the marker. **Held by** `store.test.ts` ▸ a played demo
in a folder that lost its marker is kept.

### [x] D12 · Editing a homebrew row in the UI erased its own extra columns — medium · closed

`upsertHomebrewRow` (`homebrew.ts`) built the row from `row.data`, from which the strict schema had
already dropped extra columns: `my_notes = KEEP ME` came back empty after an edit.

**Fix:** the edited row is laid over the file's row. **Held by** `homebrew.test.ts` ▸ an edit keeps
the file's own columns that the form never saw.

### D13 · Smaller — low

- [x] **No flush on window close** · closed. A close request waits for every flusher, the draft's
  included (`holdCloseForPendingWrites`; `reload.test.ts`), and `/dev/durable-write` saw its marker
  land when the desktop window was closed.
- [x] **Orphan draft after Create** · closed. An autosave landing after `discard()` / `renew()` wrote
  the finished build under a new guid, and a write already in flight at Create landed after the
  delete. Draft writes now run one at a time, and `discard` retires the session, waits for the write
  in flight, then deletes (`draft-session.svelte.test.ts`).
- [x] **Moving the data folder did not wait for the character queues** · closed. `settleBeforeSwap`
  flushes the debounced autosaves, waits for every character queue (`characterWritesSettled`) and the
  config, and refuses the move when an edit cannot be written (`character.test.ts`).
- [x] **Atomic write without fsync** · closed. Every data-folder write goes through Rust's
  `write_file_durable`, which flushes the temp sibling before the rename and writes through one
  `<file>.tmp` name that the next write consumes (`durable.rs` test; `/dev/durable-write` on the
  desktop app: ALL PASSED).
- [x] **The old portrait was deleted before the new one was safe** · closed. The new portrait is
  written first, and the ones the save does not name go only after that save has landed
  (`removeCharacterPhotos` with the kept name; `character.test.ts`).
- [x] **The folder pointer and `plugins.json` were written non-atomically** · closed. Both go through
  `durable::write_durable` (`/dev/durable-write` rewrites and reads back each on the desktop app).
- [x] **Startup recovery** · closed. It settles only the staging folders of a pack the registry names
  or the app ships (`recover-ours.test.ts`).
- [x] **`reload.ts`** · closed. If a flusher rejected, the error was logged but `location.reload()` still
  ran, with no toast. A failed flush now holds the reload back and says so (`reload.test.ts`).
- [x] **`buildAndSwap`** · closed. The undo copy waits as `<pack>.old` until the swap succeeds, and a
  failed swap or a recovery gives it back (`install.test.ts`, `recover-ours.test.ts`).
- [x] **`renamePack`** · closed. The registry and the browse-config follow the folder at once, before
  the steps that can still throw (`updates.test.ts`).
- [x] **The seed matched files by path, not by `#content-id`** · closed. A shipped file the user
  renamed is found by its `#content-id` and refreshed where it is (`provider.test.ts`). A file the user
  deleted coming back with the next seed is the intended behaviour: a shipped file is dropped by
  switching it off, which no seed touches (`content.md` ▸ the overwrite guard).
- [x] **Case and nesting** · closed. Upper-case `.CSV` files load, and a remote pack's upper-case CSV
  is a pack file to install. CSVs in a pack's subfolders load, `plugins/` excepted
  (`csv-table.test.ts`).
- [x] **The web demo did not ask for `navigator.storage.persist()`** · closed. The layout asks for it
  on the web and logs the answer.
- [x] **Two demo tabs** · closed. A config write is announced on a `BroadcastChannel` and the other
  tabs read the file again (`storage/tab-sync.ts`; `tab-sync.test.ts`), so a tab holding the state
  from before no longer writes it back.

---

## R · Rules and combat: the number the player sees

Where the rule is in the shipped SRD, the quote is from `charnik-content-srd`.

### [x] R1 · Wizard, Sorcerer and Monk are trained in every armour — high · closed · both

A Wizard 1 in plate had AC 18, and the "cannot cast in armour you are not trained in" block did not
fire for the class it matters to most. A Wizard multiclass made the whole character "unconstrained".

Why: `armor_profs` is empty on the `wizard`, `sorcerer` and `monk` rows of both `classes_srd.csv`.
`parseProfGrants` read an empty cell as `UNCONSTRAINED` (`rules/proficiency.ts`), and
`gatherProfGrants` absorbed the union into it.

**Fix:** the six rows say `armor_profs` = `none`, which `parseProfGrants` reads as the empty set; blank stays the lenient hole. **Held by** `character/armor-untrained-content.test.ts` (a Wizard and a Sorcerer in plate, both editions) and `rules/proficiency.test.ts`.

### [x] R2 · A Dwarf (2014) in heavy armour loses 10 feet of speed — high · closed · 5e

SRD (`srd-2014/species_srd.csv`, dwarf): "Your speed is not reduced by wearing heavy armor."
A Dwarf Cleric with STR 10 in chain mail had speed 15 instead of 25. The −10 was a hard-coded
contribution (`character/derive-stats.ts`) no effect could cancel.

**Fix:** the 2014 `dwarf` row carries the marker `ignores_armor_speed_penalty`, and `deriveSpeed` leaves the −10 out while a fact says so. **Held by** `character/dwarf-armor-speed-content.test.ts`.

### [x] R3 · Paladin 1 / Ranger 1 (2014) gets slots and a prepare limit — high · closed · 5e

SRD: `paladin_spellcasting` and `ranger_spellcasting` are level-2 features, and `half_1` is all
zeros. Multiclassing: "Once you have the Spellcasting feature from more than one class". Caster level
0 was clamped to 1 in `slotCountsFor` (`rules/spellcasting.ts`), so the character got two 1st-level
slots. A lone Paladin 1 (2014) also had a prepare limit of 1 and a DC/attack profile with no slot.

**Fix:** a caster class whose own slot table has an all-zero row at its level, and no cantrips, is
not a caster yet — it neither casts nor joins the multiclass level; a caster level of 0 is no slots.
A level the table has no row for still counts as casting. **Held by** `spellcasting.test.ts` ▸ a 2014
half-caster at level 1 has no Spellcasting yet, over the shipped SRD 5.1 pack.

### [x] R4 · Entering combat resets the round to 1, so timed effects grow younger — high · closed · both

Bless cast in round 7 for 10 rounds showed 16 rounds left after leaving and re-entering combat.
`toggleCombat` wrote `round: 1` (`play/turn.ts`), and `remainingRounds` counts from `startedRound`
(`combat/effects-view.ts`).

**Fix:** entering a fight marks `fightStartRound` and leaves the clock running; the turnbar counts the fight from it. **Held by** `play/round-clock.test.ts` and `routes/combat/combat.test.ts` ▸ a fight counts its rounds from 1.

### [x] R5 · The second damage type of a blow that drops to 0 HP records a death-save failure — high · closed · both

"15 slashing plus 7 fire" against a fighter on 10 HP is two Damage presses (`characters.md`: one
press, one type). The second saw `before === 0` and recorded a failure (`play/hit-points.ts`). Massive
damage was not summed across the parts of one blow either: with max 44, remainders of 22 + 22 did not
kill. SRD 5.1 has 63 monster attacks of the form "… plus N (XdY) <type>".

Decision: the existing "this was one blow" merge (`mergeOwedConcentrationSaves`) also takes back the
failure and checks massive damage against the sum. One press stays one type.

**Fix:** a damage outcome says what it carried past 0 (`pastZero`); after a press that dropped the character, a press that records a failure makes the down panel offer "Same blow" (`oneBlow`), which takes that failure back and reads massive damage against the sum. One press stays one type. **Held by** `play/one-blow.test.ts` and `routes/combat/combat.test.ts` ▸ offers "same blow".

### [x] R6 · A long rest ends concentration but leaves the spell's effect — medium · closed · both

SRD 5.1 (hunters_mark): "…you can maintain your concentration on the spell for up to 24 hours."
`longRest` wrote `concentration: null` directly (`play/rests.ts`) instead of calling
`endConcentration`, so the `hunters_mark` effect stayed on the character.

**Fix:** `longRest` calls `endConcentration`. **Held by** `resources.test.ts` ▸ a long rest fills hit
points, ends concentration…, whose 24-hour spell effect goes with it.

### [x] R7 · A rest does not advance the clock — medium · closed

`rests.ts` dropped effects with ≤ 1 h or ≤ 8 h left but did not add `restRounds` to `play.round`. A
24-hour effect still had 14400 rounds after three long rests.

**Fix:** a rest adds its hours to `play.round`. **Held by** `play/round-clock.test.ts` ▸ a long rest's eight hours.

### [x] R8 · An ASI or half-feat raises a score above 20 — medium · closed in Strict · both

SRD 2014 ASI: "you can't increase an ability score above 20 using this feature". 2024: "This feat
can't increase an ability score above 20" and "to a maximum of 20". STR 19 plus two ASIs gave 23, and
the builder offered +2 on a 19 (`routes/build/ability-allocation.svelte.ts`, `FeatPane.svelte`).
Epic Boons keep their cap of 30.

**Fix:** in Strict the ASI and half-feat chips that would pass the cap are disabled, the way the
builder's other caps are; Free lets them through (`feat-slots.svelte.ts` ▸ `passesAbilityCap`).
**Held by** `build.test.ts` ▸ an ASI stops at 20. The cap reads the sheet's score, items included, so
a Belt of Giant Strength blocks an ASI it should not — a `shortcut:` in the code. A save that already
holds 23 is not lowered.

### [x] R9 · A Warlock multiclass cannot spend a Pact Magic slot — medium · closed · both

SRD 5.1: "you can use the spell slots you gain from the Pact Magic feature to cast spells you know or
have prepared from classes with the Spellcasting class feature…". `pactSpend` fired only when no
ordinary pool existed (`rules/spellcasting.ts`).

**Fix:** a mixed caster with no leveled slot left takes a pact slot, and the slot picker offers "Pact Magic slot" beside the leveled ones (`castablePactLevel`, `CastIntent.pact`). **Held by** `play/cast-pact-multiclass.test.ts`.

### [x] R10 · Jack of All Trades (2014) does not apply to plain ability checks — medium · closed · 5e

SRD: "…to any ability check you make that doesn't already include your proficiency bonus." A Bard 2
had a STR check of +0 instead of +1; the content row carried only
`grant_proficiency:partial:skills`. Initiative (`rules/core.ts`, `derive-assemble.ts`) got no half
bonus from JoAT or Remarkable Athlete either.

**Fix:** the 2014 row grants `partial:ability_checks` — every skill and the six bare checks — and initiative takes the partial rung on `check.dex`. The 2024 row stays `skills`, as its text reads. **Held by** `character/jack-of-all-trades-content.test.ts`.

### [x] R11 · Nested conditions are not expanded, and the shipped SRD needs them — medium · closed

Unconscious imposes Incapacitated and Prone; Stunned, Paralyzed and Petrified impose Incapacitated.
The ids reached `state.conditions`, but the child conditions' tokens were not applied and no issue was
raised (`effects/resolver.ts`). So in 2024 Stunned did not show "Your Concentration is broken" or
disadvantage on initiative. `effects.md` documented ONE level.

**Fix:** an expansion's children expand in turn, once per id; a nested condition applies only while
the one imposing it is live, and a cycle of conditions is the dependency cycle it already was.
**Held by** `resolve.test.ts` ▸ expands a condition another condition imposes, and the two beside it.
A plugin's returned `apply_condition` still expands one level (`effects.md` ▸ 3½).

### [x] R12 · Resistance and vulnerability to one type double the damage — medium · closed

`combat/defense.ts` checked vulnerability first and ignored resistance: 7 fire became 14. RAW halves
first, then doubles: 3 → 6.

**Fix:** RAW order. **Held by** `helpers.test.ts` ▸ halves before doubling a type it both resists
and is vulnerable to.

### [x] R13 · Rests, healing and Hit Dice work on a dead character — low-medium · closed

A dead character after a long rest had full HP with `death` still set; `takeBackLastSave` then
refused, so a mistaken third failure could only be undone by revive. Where: `rests.ts`,
`spendHitDie`, `heal`, `halfShortRest`.

**Fix:** `rest`, `heal` and `spendHitDie` refuse while `death` is set, and say why (`refusedWhileDead`); the short rests refuse through `rest`. **Held by** `play/dead-character.test.ts`.

### R14 · Smaller — low

- [x] **Size and carrying capacity** · closed. Capacity follows the size counted for carrying, from
  the rule both SRDs state (×2 per size above Medium, ×½ at Tiny), and the 2024 Goliath's Powerful
  Build is `flat_bonus:carry_size+1` on its row (`carry-size-content.test.ts`).
- [x] **Multiclassing** · closed. The 2024 Paladin and Ranger carry `caster_share` `half_up`
  (`spellcasting.test.ts`). A class entered later hands over only its `multiclass_armor_profs` /
  `multiclass_weapon_profs`, transcribed from SRD 5.1 and 5.2.1 (`armor-untrained-content.test.ts`).
  `multiclass_prereq` is said under the class in the builder when a score is short of 13
  (`multiclass.test.ts`). Every level adds at least 1 HP (`core.test.ts`). The skills and tools a
  class entered later hands over moved to `work/mechanics.md` ▸ Builder and character.
- [x] **Dice** · closed. A die with no faces is no dice term, so `1d0` stays a fragment that blocks
  the roll, and a tray line past 500 dice, its volley counted, says so and rolls nothing
  (`roller.test.ts`).
- [x] **Resources and rituals** · closed. `regainResource`, `restoreResourceUpTo`, partial recovery in
  `rest()` and `passBoundary` read the clamped count (`resourceSpent`), and a ritual cast in combat
  spends no turn slot (`resources.test.ts`, `cast.test.ts`).
- [x] **A one-press attack with a natural 20** · closed. It wrote ordinary damage. The d20 that shows
  the character's crit face now rolls the damage as a crit, by the crit method in Settings
  (`SheetRolls.critFaceShown`; `combat.test.ts`), as the decision above says.
- [x] **Division of negatives** · closed. A negative floors towards −∞ (`speed-level/2` at level 3 is
  −2), which is RAW and now written in `effects.md` ▸ "Rounding" (`context.test.ts`).

---

## U · UI state

### [x] U1 · Combat stays on "no character" after a character is created — high · closed

`noCharacter` was set to true and never reset (`combat-view-model.svelte.ts`). After Create through an
SPA `goto`, or opening from the roster, the empty state stayed until a reload.

**Fix:** `load()` resets it first. **Held by** a Playwright drive: empty Combat → a character restored
client-side → opened from the roster → the sheet, not the empty state.

### [x] U2 · The edition switch in level-up shows but does not save, and the dropped picks are lost — high · closed

In level-up the player pressed 5.5e and accepted "you will lose these picks". After Create the
character was still 5e, and the species, background or spells the switch removed were gone
(`BuildHead.svelte`, `repository.ts` ▸ `mergeBuildOver` takes `system` from disk). Converting between
editions is out of scope (`AGENTS.md`), so in edit mode the switch is disabled and shows the bound
edition.

**Fix:** in a level-up the other edition is `aria-disabled` with the reason on hover, and a builder
save in another edition than the file's is refused. **Held by** `character.test.ts` ▸ refuses a
builder's save in another edition, and a Playwright drive: the level-up's 5e button is
`aria-disabled`, a forced click opens no dialog and changes nothing, a new character's is free.

### [x] U3 · The combat singleton carried the previous character's transient state — medium · closed

Carried across characters: `hp.owedConcentrationSaves` (the new character got a concentration save
prompt), `rolls.savagePending` and `savageUsedRound`, `rests.hdPick`, `casting.upcastSpell`,
`executor.asking`, `forms.asking`, `menus.overlay`, `inventory.shotPending`, `resources.windowWas`.

**Fix:** `load()` forgets all of them (and `casting.enchanting`) whenever the character changes. Held
by code reading only: the view-model has no unit harness.

### [x] U4 · Save errors are silent — medium · closed

- try/finally with no catch (a disk error became an unhandled rejection and the button just reset):
  `EditContentForm.svelte`, `compendium/[...entry]/+page.svelte`, `NoCharacter.svelte`,
  `MissingContentModal.svelte`, `FirstRunModal.svelte`, `ContentHealth.svelte`,
  `PackUpdatesSettings.svelte`, `+layout.svelte`.
- Themes swallowed errors (`ThemesSettings.svelte`, `.catch(() => {})`), and one shared `saveTimer`
  cancelled saving one theme when another was edited.
- Floating calls with no handling: `+page.svelte` (delete a draft or a character),
  `combat-view-model.svelte.ts` (`appendLog`, `reviseLog`), `PackUpdatesSettings.svelte`,
  `translate/+page.svelte`, `EditContentForm.svelte`.

**Fix:** a failure is said, never dropped. `toastFailure` toasts what the platform said; `sayIfFails` starts work nobody awaits and toasts its rejection. Every listed `try/finally` gained a `catch` that says it; the pack settings route every disk action through one `act`; the roster's delete and discard, the roll log's writes, the draft autosaves of the homebrew form and of Translate, and the compendium's checks and row actions go through `sayIfFails`. Themes say a failed save, and each theme has its own save timer. **Held by** `toast/say-if-fails.test.ts`; the sites are read, not driven.

### [x] U5 · "Cast" and "Pin" in the Spellbook do not do what they promise — medium · closed

Cast only showed a toast: no slot spent, no dice rolled. Pin was a local `Set` that vanished on
navigation and was not tied to `ui.spellsPinned`. The hard-coded `['fire-bolt','shield']` did not even
match the ids (`fire_bolt`). The toast showed `name_en`.

**Fix:** the Spellbook acts through the Combat view-model on the same character: Cast is Combat's `cast` (the slot spent, the dice rolled), the slot pools stand in the header beside the prepared count (`SlotPips`, shared with the Combat panel), and Pin is `ui.spellsPinned`. **Held by** a Playwright drive on the demo warlock: Cast on Hex took the pact pip from 1/2 to 0/2 and rolled its damage, and a pin survived a reload and showed in Combat's Pinned group.

### [x] U6 · Clicking a broken character in the roster opens a different one — medium · closed

When `openCharacter` returned null, `ensureActiveCharacter` silently took the demo or the first one
(`+page.svelte`, `store.svelte.ts`). Likewise `?levelup=<broken>` turned into a new blank draft.

**Fix:** both stay on the roster with a toast that names the character and points at its backups.
**Held by** a Playwright drive over an unreadable `character.json` and an unknown `?levelup=`.

### [x] U7 · One-way doors — medium · closed

- **Removing an inventory row** (`InventoryPanel.svelte`) had no confirmation, and adding it back lost
  the quantity, attunement and answers.
- **Short and long rest**, dawn and dusk had no undo.
- **Deleting a custom theme** (`ThemesSettings.svelte`) had no confirmation.

**Fix:** every play act writes its delta on its log line, and a rest, dawn, dusk and a dropped row
offer Undo on their toast, which puts back exactly what moved — a row with its quantity,
attunement and answers. A theme is deleted only on a yes. Rewinding through the whole log is
`work/ui.md` ▸ LOG-REWIND. **Held by** `delta.test.ts` (both editions), `combat.test.ts` ▸ a long
rest leaves what it moved on its log line, and a Playwright drive of a long rest, its Undo and the
log.

### U8 · Smaller — low

- [x] **Autosave debounce** · closed. Switching character within 800 ms lost the previous one's save
  (`combat/+page.svelte`): the pending character is saved at once when another replaces it.
  Translation did the same per row (`translate/+page.svelte`): its draft write now belongs to the row
  and language it was typed in, and moving on writes it at once (`keyed-debounce.test.ts`).
- [x] **`readLog`** · closed. It took `JSON.parse(line) as LogEntry` unchecked: a `null` line broke
  `combat.load`. Non-object lines are skipped (`character.test.ts` ▸ appends and reads newest-first).
- [x] **`Turnbar.svelte`** · closed. `role=button` sat inside a `<button>`. The slot pill is now a
  box: the spend button is stretched over it and the pips are buttons beside it. Held by a Playwright
  drive (pill click spends, pip click restores, Enter on the focused pill spends).
- [x] **Raw `name_en` in the reader's language** · closed. `compendium/[...entry]/+page.svelte`,
  `mastery-picks.svelte.ts`, `EditContentForm.svelte` and `OrphanDialog.svelte` name a row through
  `localizedName`; `spellbook` already did. Held by `pnpm check` and the code; no test pins a name.
- [x] **Hard-coded English** · closed. `'level ' + c.level` is `roster.level`; a theme's copy is
  `settings.themes.copyName`; the translation target starts at the reader's language or the first
  other one the content has, with no language named; a slot refusal is a `combat.slotRefusal.*` key
  (`spellcasting.test.ts`, `cast.test.ts`).
- [x] **About 500 px literals in `<style>`** · moved to `work/ui.md` ▸ PX-SCALE. Every literal
  equal to an existing token is that token (zero pixels of drift in `shot.mjs`); the 815 left need a
  border and size scale decided first.
- [x] **A homebrew sense named `constructor` vanished** · closed. `??=` ran on `{}`; the senses map
  has no prototype (`derive.test.ts` ▸ a homebrew sense named like an object method). Targets are
  lower-cased on the way in, so `toString` never reached it.
- [x] **Search snippet highlighting drifted** · closed. `İ` lower-cased to two characters; each
  character now folds without growing (`search-fold.test.ts`).

---

## S · Security

### From 0.8.1

#### [x] S1 · `dialog:default` let page script widen the fs scope past `GrantedDirs` — medium · closed

The capability granted the dialog plugin's `open` and `save`. In `tauri-plugin-dialog` 2.8.2
(`src/commands.rs`), every folder or file picked through them goes straight into the fs plugin's
runtime scope (`allow_directory(path, options.recursive)` / `allow_file`), bypassing `pick_data_dir`,
`GrantedDirs` and `is_grantable`. A picker that page script words itself ("Choose your portrait",
opening on the home folder with `recursive: true`) would hand the page that whole folder for the
session. No front-end code used the plugin; Rust draws every dialog the app shows.

**Fix:** the permission is gone from `capabilities/default.json`. **Held by** `/dev/page-reach`, which
on the desktop app gets `dialog.open not allowed` for `open`, `save` and `message`.

#### [x] S2 · Prose could request a remote image through `background` — low (CSP held) · closed

DOMPurify keeps the legacy `background` attribute by default, and Chromium still loads it as an image
on a `<table>` or `<td>`. The `PROSE_POLICY` hook covered `src`, `poster`, `href` and `xlink:href`,
so `<table background="https://evil.example/t.png">` survived sanitising, and `img-src` was the only
thing stopping the load.

**Fix:** `background` is in `FORBID_ATTR`. **Held by** `markdown.browser.test.ts` ▸ loads only what
travels with the page.

#### [x] S3 · A plugin could swap `globalThis.JSON` and hide that it read `ctx.play` — low · closed, see S11

`Object.freeze(JSON)` freezes the object, but the global binding stays writable in quickjs-ng. The call
wrapper resolved `JSON` on every call, so a `main.js` replacing it could report `playRead: false` for
a handler that read `ctx.play`, and the memo then served its result across every play-state change.
Nothing escaped the sandbox; the plugin's own numbers went stale.

**Fix:** `SETUP_SCRIPT` pins the `JSON` and `Math` bindings non-writable and non-configurable.
**Held by** `plugin-sandbox.test.ts` ▸ a plugin cannot swap the global JSON.

#### [x] S4 · `dompurify` 3.4.16 sat behind three advisories — unreachable · closed

GHSA-cg2g-xh64-v4q7 (`SAFE_FOR_TEMPLATES` with DOM output), GHSA-mrv2-3pqr-j5jr (`IN_PLACE`),
GHSA-c6gr-qvv4-5v3f (xhtml parser). `markdown.ts` uses none of those modes. **Fix:** `^3.4.17`.

#### [x] S5 · Dev-only advisories — closed

`@vitest/mocker` < 4.1.12 (GHSA-qxg6-89mg-rqv8, GHSA-xp26-3454-mjgp) let anything reaching the
browser-test server register a mock while `pnpm test` runs; the vitest family is `^4.1.12`. `braces`
≤ 3.0.3 (GHSA-vfj7-8cjw-p6xm) has no patched release — `work/release.md` ▸ DEP-2.

#### [x] S6 · A middle click on a prose link opened the remote page in a new window — medium · closed

The layout's link handler listened for `click` only, and a middle click fires `auxclick`. Tauri 2.12
installs no new-window handler unless given one, wry 0.57 leaves WebView2's `NewWindowRequested`
unhandled, and WebView2's default opens the request in a popup of its own.

**Fix:** the handler takes `auxclick` from the middle button. The main window is built in Rust
(`lib.rs` ▸ `open_main_window`, `create: false` in the config) with an `on_new_window` that refuses
every request and sends an http(s) one to the OS browser. **Held by** `/dev/page-reach` on the desktop
app. See S15 for the same-window path.

#### [x] S7 · A pack name from config reached a recursive delete unchecked — low · closed

`parsePackConfig` took any key, and `uninstallPack` checked only `isReservedPackName`, which passes
`''`. An entry keyed `''` would offer an Uninstall that runs `storage.remove('content/')`.

**Fix:** `parsePackConfig` drops `packs` and `pending` keys that fail `isUsablePackFolderName`, and
`uninstallPack` refuses such a name. **Held by** `packs.test.ts` and `updates.test.ts`. The 0.8.2 read
found the fix complete.

### From 0.8.2

No sandbox escape and no write outside scope. Everything below is a hang from foreign content, a
bypassed check, or an incomplete fix.

#### [x] S8 · Importing a long-named theme twice: an infinite loop — medium · closed

`slugifyThemeName` cut to 40 characters, `isSafeThemeId` allowed up to 41, and the candidates
`<40>-2`, `<40>-3`, … are 42+, so the `while` in `uniqueThemeId` (`styles/themeFiles.ts`) never ended.
On desktop the same path runs through `loadThemeFiles` → `themeFromJson`, so two such files in
`themes/` would hang every launch (traced, not run on desktop).

**Fix:** the stem is cut to make room for the suffix. **Held by** `themeFiles.test.ts` ▸
uniqueThemeId ends for a name that fills the whole id.

#### [x] S9 · ReDoS in the token parser's whitespace normalisation — medium · closed

`tightenDelimiters` (`effects/token-parser.ts`) ran `/\s*([:,])\s*/g`, quadratic in the run length:
40 k spaces took 1.3 s, a ~1 MB cell took minutes. CSV trims only the token's ends.

**Fix:** split on the delimiters and trim each part, which is linear. **Held by**
`whitespace-tolerance.test.ts` ▸ a long run of spaces parses in linear time (33 s before the fix).

#### [x] S10 · Starting-equipment counts are unbounded — low-medium · closed

A pack row `300000000*any.martial` froze the builder as soon as a class was picked: `picksOwed` alone
ran 273 s and the pane tried to render 3×10⁸ `<li>`. A saved draft froze it again. A 400-digit count
gave `Infinity` and a ZodError on click (`content/starting-equipment.ts`, `starting-kit.ts`,
`StartingEquipmentPane.svelte`). Also: `kitItemsById` took the first in load order, so a homebrew fork
of `longsword` lost to the SRD in kits.

**Fix:** a count over 100 or coins over 100 000 is an unread part (shown as its text, named in content
health); a homebrew row wins its id in a kit. **Held by** `starting-equipment.test.ts` ▸ leaves a
count no book prints unread, and ▸ hands over the player's own fork.

#### [x] S11 · The S3 fix is incomplete: a plugin can still hide a `ctx.play` read — low · closed

`playRead` was captured while the result object was built, and `JSON.stringify` then ran the result's
getters and `toJSON` (`effects/plugin-sandbox.ts`). Both variants (`get notes(){…ctx.play.hp…}` and
`toJSON`) returned a value for HP 41 and then for HP 5. Same consequence as S3.

**Fix:** the result is stringified before the flag is read. **Held by** `plugin-sandbox.test.ts` ▸ a
play read hidden in the result's getter / toJSON still counts.

#### [x] S12 · DOM clobbering: an `id` in prose makes the web build think it is desktop — low · closed

`'__TAURI_INTERNALS__' in window` was checked on every call (`storage/platform.ts`). DOMPurify keeps
`id` and `name`, so a browser probe showed `web → desktop` while such prose was on the page. While the
flag is wrong, `isReadOnlyContent()` is false, `reloadContent()` takes the desktop `buildGraph` branch
and seeds the pack into IndexedDB, and Settings shows desktop controls. On the hosted demo only the
player's own prose can do it; a self-hosted web build also takes pasted homebrew.

**Fix:** desktop is a `__TAURI_INTERNALS__` that carries an `invoke` function, which no element does.
`SANITIZE_NAMED_PROPS` was not taken: it renames every prose `id`, and in-page anchors use them.
**Held by** `table-link.test.ts` ▸ a build with no table.

#### [x] S13 · A deep dependency chain overflows the stack — low · closed

A chain of about 8000 resource tokens threw `RangeError` in the recursive Tarjan
(`effects/dependency-graph.ts`). `deriveSheet` has no try/catch and `src` has no `svelte:boundary`, so
the `$derived` in the builder, combat and Spellbook fell over.

**Fix:** Tarjan runs on an explicit stack, emitting components in the same order. **Held by**
`dependency-graph.test.ts` ▸ walks a chain of 100 000 without overflowing the stack.

#### S14 · Smaller — low / info

- [x] **Dice finiteness** · closed. The flat part of dice in an expression skipped the finiteness
  check (`expression-evaluator.ts`): `1d6+inf` showed "+Infinity", `(1d6+inf)*0` silently became 0.
  One constructor guards it (`expression.test.ts` ▸ fails loudly the moment arithmetic touches it).
- [x] **Plugin tokens** · closed. Ability tokens a plugin returns were silently ignored: the scores
  fold before the handler runs. They are refused with an issue (`plugin.test.ts` ▸ a returned token
  that writes an ability score is said).
- [x] **Plugin error length** · closed. The error text was cut with the sandbox's own
  `String.prototype.slice` (`plugin-sandbox.ts`), so a plugin returned 40 k characters. It is cut on
  the host.
- [x] **Plugin restart** · closed. The three-failure counter reset on a run of successes, so a
  handler tripping a limit every other call paid a context reboot for ever. Limit trips are counted
  apart and never reset; three disable the handler (`plugin.test.ts` ▸ three limit trips). The
  reboot's own cost stays uncharged to the call, as `callPlugin` says why.
- [x] **Prototype names** · closed. The parser looks functions and enum variables up as own keys
  (`expression.test.ts` ▸ names an object already has).
- [x] **`remote.rs`** · closed. Userinfo and a port of its own are refused
  (`remote.rs` ▸ `a_pack_lives_on_two_hosts_and_nowhere_else`).
- [x] **Demo isolation** · moved to `work/release.md` ▸ WEB-DEMO-ORIGIN, a hosting change.

#### [x] S15 · Main-window navigation is held back by JS alone — low · closed, Linux run owed

`lib.rs` has `on_new_window` but no `on_navigation`. The only guard against a left click on an outside
link replacing the app is a capture listener (`+layout.svelte`). `util/links.ts` used `URL.parse`,
which WebKitGTK lacks before 2.46: on older Linux the listener throws before `preventDefault`, and the
outside page opens in the app window — S6 back.

**Fix:** the main window has an `on_navigation` guard in Rust that lets only the app's own origin
load and hands an outside web address to the OS browser, so the guard no longer depends on the page's
script; `util/links.ts` ▸ `parseUrl` replaces `URL.parse` there and in the pack fetchers. **Held by**
`links.test.ts` and the desktop app loading under the guard on Windows. Not run on Linux.

#### S16 · Dependencies

| Done | Package | Advisory | Reach | Action |
|---|---|---|---|---|
| [x] | `zod` 4.6.5 (direct) | GHSA-mrhx-c7xc-m3w5, high: memory exhaustion on large bounded collections | Validates characters, content rows, plugin results; input size bounded by file caps and QuickJS 8 MB | `^4.6.6` |
| [x] | `@sveltejs/kit` < 3 | GHSA-pfhg-q3qv-9q6r, GHSA-27mw-82g8-phjj, low | Static adapter, no form actions, no server headers | `work/release.md` ▸ DEP-4 |
| [x] | `fast-uri` < 4.2.3 | four advisories | dev only, under `stylelint` | no longer reported by `pnpm audit` |
| [x] | `zip` 4.6.1 (Rust) | RUSTSEC-2026-0367/0368/0369 | DEP-3 | `work/release.md` ▸ DEP-3 |
| [x] | `tokio` 1.53.2 | RUSTSEC-2026-0386, unsound `AsyncFd` | Unix-only API our code does not call | warning only, `work/release.md` ▸ AUDIT-DRIFT |

---

## Docs this audit proved wrong

- [x] **Locale catalogs.** `internals/security.md`, the comment in `content/markdown.ts` and
  `+layout.svelte` said a user can drop in their own catalog. No loader exists: only catalogs built in
  at build time. The 0.8.1 "not yet checked" item about such catalogs is therefore unreachable today.
  The sentences now say it is planned, and the loader is `work/ui.md` ▸ LOCALE-DROP-IN.
- [x] **Nested conditions.** `internals/effects.md` settled one level; the shipped SRD needs two (R11).
- [x] **Hand-copied folders.** `internals/characters.md` called a hand-copied character folder normal;
  the code was not ready (D5).
- [x] **AUDIT-DRIFT** in `work/release.md` said `pnpm audit` shows DEP-2 and nothing else; it now
  names what `pnpm audit` reports (DEP-4, DEP-6) (S16).

---

## Ruled out

- **Rust commands.** All fifteen are declared in `build.rs` and listed in the capability.
  `set_data_dir` rejects `..` and anything not under a pick or the Rust-computed proposal.
  `apply_saved_data_dir` checks `is_grantable`. `open_app_dir` takes a name, not a path. The pointer
  and `plugins.json` sit in denied directories. `plugin_consent.rs`: validation, fixed path, mutex.
- **Remote fetch.** HTTPS only, to `api.github.com/repos/*` and `raw.githubusercontent.com`, every
  redirect re-checked. `..` and `%2e` normalise into the allowlist; punycode and trailing-dot hosts
  are refused. The body cap counts decompressed bytes as they arrive; connect and total timeouts are
  set. No credentials are sent.
- **Self-update.** Both commands take no arguments. Endpoint and key are compiled in; no updater or
  process permission is granted to the page.
- **Plugin consent and sandbox.** Native dialog with compiled-in words. `namespace` and `hash` are
  re-validated in Rust, enabling needs a standing consent, and the evaluated buffer is the hashed
  buffer. Expression depth and length caps, dice caps, division by zero, lazy `if()`, `inf` guards.
  Dependency cycles are reported. Plugin results are size-capped and zod-validated, values enter the
  wrapper through `JSON.stringify`, QuickJS handles are freed.
- **Storage seam.** `sandboxRelative` rejects `..` after normalising `\`. A drive letter or UNC prefix
  mid-path stays a plain component under Tauri's string-concatenating `join`. `walkTree` does not
  follow symlinks.
- **Pack install.** Remote folder names go through `freeLocalPackName`, which refuses reserved names,
  dot-names, staging suffixes and Windows device names. A tree path with `..` in either slash
  direction throws at the seam. Code installs only as `plugins/<ns>/{main.js,plugin.json}`. File-count,
  byte and per-response caps apply. Hashes normalise CRLF/LF, BOM and a trailing newline. Apply is
  compare-and-set with a SHA check; the three swap states recover; pending updates survive rename and
  uninstall; ids carry no `:`.
- **Themes.** `sanitizeThemeTokens` allows only an allowlisted token name and a value of
  `[a-zA-Z0-9#%.,()/\s-]` without `url(`, `@`, `/*` or `expression`. The id is a slug. The sheet is
  written via `textContent`.
- **HTML injection.** Every `{@html}`, `innerHTML` and `setAttribute` in `src/` goes through the
  sanitiser or a constant. `eval` and `new Function` appear only inside the QuickJS setup; `import(`
  takes fixed specifiers.
- **Links.** `javascript:`, `data:`, `file:`, mixed case, whitespace, `//host`, SVG `<a>`, `<area>`
  and MathML are cancelled. Only http(s) reaches the OS.
- **Prototype pollution.** zod 4 drops `__proto__`. No nested dynamic write takes both keys from a
  file. CSV values are strings.
- **`/dev/*` in a release.** The layout renders no child outside `dev`, and no dev route has a load
  function or a module script.
- **Portraits.** Decoded and re-encoded through a canvas at ≤ 512 px; the extension follows the blob.
- **Character save.** A queue per character. The conflict check compares bytes, so mtime granularity
  and same-size edits do not matter. A save does not echo back through the watcher. Migration and
  failed validation never write. Backups rotate and a restore is validated. Delete stays inside the
  folder. Rename on Windows replaces (`std::fs::rename`).
- **Moving the data folder.** Same folder and folder-inside-itself are refused. Order: copy → verify
  → repoint → delete.
- **The web CSP's `base-uri`** is `'none'`, as on desktop.
- **The Rust crates (`cargo audit`).** Fifteen patch releases were taken at 0.8.1; `zip` is DEP-3.
- **Rules.** Modifiers, proficiency bonus at levels 1/4/5/17/20, saves, skills, expertise, passives,
  spell DC and attack, cantrip tiers, AC (heavy and medium armour, Unarmored Defense with a shield),
  HP with retroactive CON, Hit Dice per edition, multiclass slots, Pact Magic, first-class saves, the
  encumbrance divergence. A value always equals the fold of its trace.
- **Combat.** Damage order (defences → temp HP → form → HP), healing, death saves on 20 and 1,
  stabilising, single-blow massive damage, concentration DC and the 2024 cap of 30, upcasting,
  exhaustion, recharge, crit dice doubling, advantage and disadvantage cancelling, no modulo bias in
  the RNG.
- **UI.** No Tauri above the seam. `base` on every link. Listeners are removed. `$derived` is pure.
  `$effect`s do not loop.

## Not checked

- [ ] **Real desktop only: D2**, which needs a person at the folder picker on a first run. Driven on
  the Windows desktop app and passing: the Excel lock in D10 (`/dev/locked-seed`, a file held
  share-none by another process), S8 at startup (`/dev/data-dir-kind?part=alive` over two
  long-named themes), and a junction in the data folder during a move (`/dev/storage-edges`).
  fsync and the pointer in D13 hold by `/dev/durable-write`; a power cut is not simulated.
- [x] **S6 and S15 on Linux** — driven under WSL (`audit-dec-18.md` ▸ Ruled out); macOS moves to
  `audit-dec-18.md` ▸ On macOS.
- [x] **Table link** — read by its own audit and again by `audit-dec-18.md` ▸ T.
- [x] **Modules not reached** — read and reproduced by `audit-dec-18.md` ▸ M.
- [x] **Long sessions** — 30 000 derives with a plugin: time flat, memory 93 → 105 MB
  (`audit-dec-18.md` ▸ Ruled out).
- [x] **Keyboard paths** — Tab driven through six screens (`audit-dec-18.md` ▸ Ruled out).
