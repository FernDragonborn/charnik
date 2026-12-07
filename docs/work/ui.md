# UI and builder — open work

> Tracker. Screens, the builder, accessibility and UI copy. The contracts are
> [`../internals/ui.md`](../internals/ui.md); the ORDER is [`plan.md`](../plan.md) ▸ Implementation order.
> Every open item gates 0.9.0.

- [~] **N3 · Builder/level-up redesign — descriptions everywhere.** Requirement: NOTHING is picked
  blind (spells, feats, subclasses, maneuvers, features). The live-sheet-plus-inspector shape is
  built and its contract is `docs/internals/ui.md` ▸ "The builder is a live sheet, not a form" +
  "the picker contract". A feature's choices render here as the Feature options pane (`OptionsPane`). Open tails:
  - [ ] **The guided ("walk me through it") second mode.** Design the guided build and level-up
        flows together. The inspector's targets provide the steps for a second entry point onto the
        same view-model.
        Three answers are drawn in `design-preview/guided-build-variants.html`, each for a new
        character and a level-up on the desktop and a phone: A a list of steps beside the picker,
        B one question per screen with the sheet folded to a strip, C a "What next" card in the
        resting inspector and no separate mode. PHONE-ROUTES' builder task takes the same pick.
        **Picked: A**, with one change for the level-up: the sheet stays readable on the left, as it
        is in the builder, and the level-up's steps and changes sit in the inspector rather than
        replacing the sheet. **Left:** build it.
- [ ] **THEME-REDESIGN · the built-in light and dark themes are replaced by better-looking
      ones.** The maintainer's call: each of the two
      built-ins in `tokens.css` is redrawn. Two or three rendered variants of each go to
      `design-preview/` for the maintainer to choose from. The light one is what the AppImage
      catalog's screenshot shows on a first start.
      Three pairs are drawn on the real combat screen in `design-preview/theme-redesign-variants.html`
      (built by overriding the colour tokens of one snapshot): A ink and parchment (warm, crimson and
      gold kept), B crisp slate and paper (today's look with more separation), C verdigris and stone
      (cool, a copper accent). Each passes AA for text on its surfaces. Their strong border stands at
      about 1.7:1 on a surface, as today's does, and THEME-PACK's 3:1 line for borders and controls
      applies to the pick as well. **Picked:** the built-in dark and light stay as they are, and all
      three pairs ship beside them as bundled themes — held to the same lines as THEME-PACK's.
      **Left:** add the six to the bundled list.
- [~] **THEME-PACK · more bundled themes, each with a light counterpart.** Built
      (`../internals/ui.md` ▸ A bundled palette): Base16 Default Dark and Light, Base2Tone Desert
      Dark and Light, Brogrammer, Ciapre, Fun Forrest (the scheme's own spelling of FunForest),
      Gruvbox Dark and Light, JetBrains Darcula (the list's "JetBrains Dracula"; the published
      scheme is Darcula) and Sea Shells, with Dracula and both Catppuccins moved onto the same
      mapping from their published base16 schemes. Each is drawn on the combat screen and the
      compendium in `design-preview/theme-pack.html` (built from the running app by
      `design-preview/_theme-pack-build.mjs`, which stays local).
      The maintainer has looked at the fourteen and kept them. **Left:** a light counterpart for the
      five that publish none — Brogrammer, Ciapre, Fun Forrest, JetBrains Darcula, Sea Shells —
      which is a choice of taste, not of data.
- [ ] **PHONE-ROUTES · the screens other than play, at phone width.** Exercise the tasks with touch
      at 393×800 in English and 320×680 in Ukrainian, as well as a wide mouse viewport. Keep the
      character's edition, article edition switches, and the same draft and picker behavior.
  - [ ] **Builder tasks and review.** On a fresh build at 393×800, the first class row starts at
        y858 and Create at y2591. The initial viewport has no required-choice list. Tapping Species
        moves `main` down the sheet and scrolls the document another 428px, so `main` ends at y372
        with blank space below. The Human article covers the inspector's diff, and Take keeps it
        open until the player closes the article and then the inspector. Give the phone a visible
        list of remaining choices and a reachable review action. Bring one picker or article into
        view at a time, show the diff before taking, and return to the originating step on take or
        cancel. Keep search available without focusing a text field on every touch entry. Design
        the create and level-up paths with N3. Verify both editions from roster to saved character,
        including resuming a draft and making a level-up choice.
        N3 picked A of `design-preview/guided-build-variants.html`; its phone frames are this task's.
        **Left:** build it with N3.
- [ ] **UNDRAWN-SCREENS · what no builder, roster, settings or compendium mock draws.** Editing a
      character other than through level-up, and a level-up kept as a draft; the builder between
      1100px and a phone; where a character's starting languages come from and how many, said beside
      the picks; the roster's search, sort, duplicate and rename; character export and import on the
      web; an article's history; a fork tied to the row it forks; "Restore demo character" on an empty roster. Each is drawn before it is built.
      All nine are drawn with two answers each in `design-preview/undrawn-screens-variants.html`.
      **Picked:** 1 A (Edit build opens the builder), 2 B (the draft shows on the play screen),
      3 A (the inspector becomes a drawer), 4 A (a ledger over the list), 5 A (a toolbar and a card
      menu) redrawn on today's roster cards, 6 A and B both (export and import on the roster and
      in Settings ▸ Data), 7 A (a History tab), 8 A (a line under the title), 9 A (Restore demo
      beside New character). The demo character's pill on a roster card breaks on a narrow screen
      and is fixed with 5. **Left:** build them.

- [ ] **UI-READING-2 · the second reading of the UI, for use.** The first one (desktop 1024–1536,
      the play screen at 320–1536) stopped short of: a 5e character in play; drags and Arrange; Wild
      Shape, coins, rituals and upcasting; table requests on a real table; the desktop-only panes
      (content updates, plugins, the data folder, file watching); the content-health and drift
      dialogs; RTL. Read the same way — a Playwright drive per finding, its measurement beside it, a
      box per finding in the tracker its subject owns. A screen reader, hover timing and a real phone
      are the maintainer's.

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

- [ ] **ONBOARD · First-run onboarding.** Schedule its design session once the 0.9.0 UI settles.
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
