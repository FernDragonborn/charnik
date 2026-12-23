# UI and builder — open work

> Tracker. Screens, the builder, accessibility and UI copy. The contracts are
> [`../internals/ui.md`](../internals/ui.md); the ORDER is [`plan.md`](../plan.md) ▸ Implementation order.
> Every open item gates 0.9.0, except ONBOARD, NAME-RANDOMIZER, NUMBERS-IN-WORDS, SPELL-SETS, TRANSLATE-PHONE and
> COMPENDIUM-REDESIGN, which are the 0.10.0 release's; RTL-READING and
> PICK-CONTROL-STUDY, which no release waits for; and UI-STUDY, whose entries are placed as they are picked.

- [ ] **UI-STUDY · where the interface stands in a player's way.** The study is
  `design-preview/ui-study.html` (Ukrainian, every entry with its marked screenshot, its fix, its price
  and its source). The open choices are rendered in
  `design-preview/combat-third-round.html`, the rounds before it in `design-preview/archive/`
  (`combat-variants.html`, `combat-second-round.html`); a variant is picked before it is built. **Left:** the entries below, the first group first.
  - **The hit-point block:** redrawn, one press for a hit, no type asked of healing.
  - **The roll line:** one attack read left to right, what hit and what it dealt.
  - **A spell's text before it is cast:** the name reads and a press beside it casts, and that press has to look
    like one.
  - **Fewer presses in a fight:** the last roll again from its line; a concentration save offered where the
    damage was taken; what a reaction can be spent on when the turn is over.
  
- [ ] **NUMBERS-IN-WORDS · an explanation without effect tokens — 0.10.0.** A number's trace reads in a player's
  words. **Left:** a phrase for every contribution the trace can carry, and the token text shown only in
  content-editing mode.

- [ ] **TRANSLATE-PHONE · the translate page on a phone — 0.10.0.** A press on an article shows nothing: the
  original and the translation stand past the list's edge. **Left:** one pane at a time, as the compendium.

- [ ] **COMPENDIUM-REDESIGN · the compendium drawn again — 0.10.0.** **Left:** sections in a player's words, the
  tables behind the rules apart from what is read; the phone's list and article at full width, a swipe to the
  right as Back; an article's head that says what a player asks first, the technical line under it; authoring
  homebrew no harder to find than now, and shorter to do. `design-preview/compendium-phone-variants.html`
  holds three live variants of the phone.

- [ ] **SPELL-SETS · named sets of prepared spells — 0.10.0.** “Road”, “Dungeon”: a caster keeps several and puts one
  on in a press. Under Strict a set is offered in the Long Rest, where RAW changes the list; under Free it is put on
  at any time. A set larger than the limit is put on whole and says by how many it is over; nothing is
  dropped in silence. **Left:** where a set lives on the character, and what it does when a spell in it is no
  longer known; a way to make one out of what is prepared now; shown only to who prepares.

- [ ] **NAME-RANDOMIZER · a button that offers a character a name — 0.10.0.** **Left:** where the names
  come from (a licence that lets them ship, as data in a pack, never a list in code), how a name follows
  the species, and what a locale without names of its own offers.

- [ ] **RTL-READING · the app read right to left, once its interface is settled.** The interface
  is still moving, so mirroring it now is work the next layout change undoes — the maintainer's
  call. **Left:** when the screens stop changing, drive every route under `dir="rtl"` at desktop and
  phone widths and fix what does not mirror: glyphs that point along the line (back, onward, a
  collapsed row) first.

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

- [ ] **ONBOARD · First-run onboarding — 0.10.0, added a piece at a time.** Not one flow designed
  whole: each piece lands on its own, and the first is the dice tray, which a new player most needs
  shown — what it is for, how a roll gets into it, the Shift-click shortcut. After it, `Ctrl+K` and
  the editable CSV files on disk.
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
  **Left:** the dice tray's piece is drawn three ways in `design-preview/onboard-tray-variants.html`
  (A the first roll's toast says it once, B the empty tray points at the sheet, C the demo
  character asks for it once), all just-in-time and gone once done; the build waits on the
  maintainer's pick.
  **Text volume is not the binding reason to prefer interactive** — onboarding would add on the order
  of ten strings, which is nothing beside what the app already carries. Constraint (b) — tutorials
  repel — stands on its own and is the real reason.

