# UI and builder — open work

> Tracker. Screens, the builder, accessibility and UI copy. The contracts are
> [`../internals/ui.md`](../internals/ui.md); the ORDER is [`plan.md`](../plan.md) ▸ Implementation order.
> Every open item gates 0.9.0, except ONBOARD, which is the 1.0.0 release's.

- [ ] **RTL-READING · the app read right to left, once its interface is settled.** The interface
  is still moving, so mirroring it now is work the next layout change undoes — the maintainer's
  call. **Left:** when the screens stop changing, drive every route under `dir="rtl"` at desktop and
  phone widths and fix what does not mirror: glyphs that point along the line (back, onward, a
  collapsed row) first.

- [ ] **LEVELUP-ENTRY · a level-up opens on a builder that says it is finished.** Level up on the
  play screen opens the builder on the saved character at its saved level: the review bar reads
  Ready and Save changes, and the walk is not offered, until the player presses + on a class — the
  one act a level-up is for, and nothing on the page points at it but the resting inspector's line.
  Saving there writes the character back unchanged. Measured on a 5e Barbarian: level 1 on entry,
  no todo; + gave level 2 (23 hit points, Reckless Attack, Danger Sense) and level 3 the subclass
  step the walk then opened. A one-class character could arrive with its class already raised, as a
  default the player sees and takes back with −, and a multiclass one could be asked which class
  gains the level. The maintainer's direction: the builder stays as it is (the live sheet, one
  choice at a time in the inspector), no class is chosen for the player, and the inspector asks
  briefly. Entry opens the inspector on "Level 9 · which class gains it?", one press takes a class,
  and the sheet marks what the level brought as new with a badge of its own (the red badge is the
  subclass's). Drawn on the real builder in `design-preview/levelup-entry-variants.html`, made by
  `_levelup-entry-build.mjs` beside it, which stays local: A1 the picker's grid of cells, A2 a plain
  list, one line per class. **Left:** the maintainer's pick, then the build.

- [ ] **PICK-CONTROL-STUDY · which rendering of a two-state choice players actually read — asked of
  users, not of us.** FINESSE-ABILITY shipped the first one: both abilities standing with the live
  one lit (`STR DEX`), on the attack row of a finesse weapon. Three renderings went up first and the
  maintainer picked from seeing them — visible, and good enough to ship — but "good enough from one
  pair of eyes that already knew what the control was" is not the same claim as "a player who has
  never been told finds it".
  **The question is NOT which rendering is most visible.** The same playtest said "too much of
  everything", and a screen that is 43% layout controls (`play-layout.md` ▸ COMBAT-RAIL ▸ 4) cannot answer a visibility
  question honestly — every control is most visible alone. So ask first whether a standing control is
  the right shape at all, and only then which one: players who have not seen it before, on their own
  character, with no prompt naming it, and watch whether they look for the choice rather than whether
  they find the chip. The two other renderings are recorded in the commit that shipped this
  (`design-preview/fin-A-chip.png`, `fin-C-inline.png`): the quiet single-value chip, and the chip
  with a swap glyph.
  **It generalises, which is why it is its own item rather than a tail on FINESSE-ABILITY.** Every
  two-state pick the sheet grows later — a versatile weapon's grip, a damage type chosen per
  instance — asks the same question, and answering it once settles the house pattern rather than one
  control. Until then the shipped rendering stands.
  **The session, for the maintainer to run** (it needs players, so it is not an agent's to close):
  1. A player who has not used Charnik, on a character of their own with a finesse weapon, on the
     play screen. Nothing on screen or in what is said names the ability chip.
  2. Ask for the play, not the control: "your rogue stabs with the dagger — roll it". Then, after
     the roll: "you'd rather have used Strength there — do that".
  3. Write down where their eyes and pointer go before they act, how long the second task takes, and
     whether they look for a choice on the row at all or go elsewhere (the menu, the sheet, asking).
  4. Only after both tasks, show the three renderings (the shipped one and the two recorded) and ask
     which one they would have found; that answer is the weaker evidence and is noted as such.
  Five players answer it. If most never look for a choice on the row, the finding is about the shape
  (a standing control may be the wrong one), and the next step is drawing alternatives to it, not
  picking among the three.

- [ ] **ONBOARD · First-run onboarding — 1.0.0.** Schedule its design session once the 0.9.0 UI settles.
  Introduce the roll tray's Shift-click shortcut, `Ctrl+K` and the editable CSV files on disk.
  Surface eligible damage pills when they can be clicked.
  **Maintainer constraints:**
  minimum text, maximum interactivity, because (a) less to translate, (b) long tutorials actively repel
  people from a new app.
  **Design position to start from (not yet agreed, argue it when it's picked up):**
  1. A tutorial that teaches individual CONTROLS is usually a patch over a discoverability bug — the
     first fix is the affordance (docs/internals/ui.md ▸ Every interactive element says so), not a screen explaining it.
     Otherwise onboarding becomes the dumping ground for every place we skimped on signalling.
  2. What legitimately needs teaching is what *cannot* be made self-evident: a modifier-click, a global
     shortcut, and the data model (your character is a folder of files you own). That is a handful of
     facts, not a walkthrough.
  3. **Prefer just-in-time over up-front.** One line surfaced ONCE at the moment it first becomes
     relevant (first roll, first attack, first level-up) beats any front-loaded flow: nothing to click
     through before reaching the app, near-zero text per moment, and no separate screen to keep in sync
     with a UI that moves. What repels people is the wall between them and the app, not its length — so
     a *shorter* wall is the wrong answer to the maintainer's own objection.
  4. **The demo character already does much of this job** and is a shipped asset: it seeds first-run on
     web and desktop and "IS the first impression of the system's scope" (`internals/characters.md` ▸ The demo character). A pre-built
     sheet you can immediately poke beats a walkthrough describing one. Build on it rather than beside it.
  **Text volume is not the binding reason to prefer interactive** — onboarding would add on the order
  of ten strings, which is nothing beside what the app already carries. Constraint (b) — tutorials
  repel — stands on its own and is the real reason.
