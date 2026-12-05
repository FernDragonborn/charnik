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
- [ ] **PX-SCALE · the sizes components still write as px get a scale of their own.** 815 px
  literals sit in `<style>` blocks, most in
  `HpPanel/DownSide`, `EditContentForm`, `CombatMenus` and the compendium entry. Every one that
  equals a spacing, radius or font-size token is already that token, so what is left needs a
  decision first: 287 `1px` and 80 `2px` are border widths (a `--border-*` pair), the rest are
  widths and heights of controls and icons and in-between spacings (2, 3, 5, 7 px) with no token
  of their own. Widths inside `@container`/`@media` conditions stay literal — CSS does not read a
  custom property there. Verified the way the first pass was: `tools/visual/shot.mjs` before and
  after, zero pixels of drift.
- [ ] **LOCALE-DROP-IN · a language a user adds is a file they drop in — and nothing loads one yet.**
  `i18n/index.ts` discovers locales from a registry so a new one needs no component change, but the
  registry holds only the catalogs built in (`LOCALES`): no reader picks a `<id>.json` up from the
  data folder, and Settings has no way to add one. Doable from the UI, live, like every other
  content: a catalog under `locales/` in the data folder joins the switcher, falls back to English
  key by key, and its strings stay untrusted — every `{@html}` of one already goes through
  `sanitizeHtml`. Desktop reads the folder; on web the file is picked in Settings. Until then the
  "a user can drop in a catalog" sentences in `security.md` and the code describe this item, not
  the app (`../audit-oct-27.md` ▸ Docs this audit proved wrong).
- [~] **DEFENCE-STRIP · the `Saves` group has not found its form.** The strip itself is one
  component now (`DefenseStrip`, the contract is [`../internals/ui.md`](../internals/ui.md) ▸ Shared
  controls and dialogs), so the builder and the play sheet say the same things and a Cloak of
  Displacement is on the screen during the fight it is for. What ships for `Saves` is the shape that
  was close enough for the idea to read:

  ```
  Saves         advantage · against spells
                advantage · against magical effects
  ```

  It is still wrong — two rows under one label, each a swing plus a case. **The maintainer redraws
  the mock, and nothing about its form is decided until that mock exists.** Four redraws were rendered and each failed on the same thing from
  a different side: the swing word in front makes two chips open alike; the swing hoisted into
  the label breaks on a mixed group and on Ukrainian cases; a triangle for the swing disagrees
  with a good/bad colour wherever the die is somebody else's (`Against you`); and a triangle on
  your own rolls only leaves two neighbouring groups saying one fact in two forms. What they
  established, and the brief carries: gold-for-conditional and red-for-bad are two scales on one
  row; fill means two things; the case is content and cannot become an icon. The brief is
  `design-preview/_defence-strip-brief.html` — what the strip must say, what was tried, the
  requirements, and what may change (everything but the content, chips included).

  The variants that settled the rest are `design-preview/defence-chips-variants.html`; `/dev/defences`
  is the live state — the builder's card and the strip at play-sheet width — in `shot.mjs` at both
  widths.

- [ ] **A11Y-TIMING · the timings a gesture depends on belong to the player, not to us.** The touch
      hold is 150ms of silence plus a 400ms fill (`internals/ui.md` ▸ rule 16), chosen to match the
      500ms native long-press — and the web gives no way to read the machine's own setting for it,
      though Android has one (Accessibility ▸ Touch & hold delay, 300/500/1500ms). A player whose
      hands do not hold still for half a second, or who needs longer before a gesture commits, has
      no way to say so.
      So: a settings pane for interaction timing, alongside the themes and language that already
      live there — `AGENTS.md` ▸ everything is doable from the UI, and a duration hardcoded in a
      constant is the opposite of that. `TOUCH_HOLD_MS` is one export and already the single source
      of both halves, so what this needs is the surface and the persisted value, not a rework.
      Worth scoping WITH the rest of the interaction settings rather than alone: Reduce motion
      already stands on Settings ▸ General, a longer double-tap window would go beside it, and one
      pane asked for once beats three settings arriving separately.

- [~] **TITLE-POPOVER · an explanation appears where the pointer is, not where Windows decides.**
      The pass is done: every `title` that EXPLAINED a control or a value is the provenance popover
      now, and what a `title` may still be is [`../internals/ui.md`](../internals/ui.md) ▸ rule 3.
      One group was left on purpose, waiting on something that is not this mechanism:
      **the roller's own surfaces** — 13 in `RollRow`, 6 in `RollerLine`: which die a face came
      from, what a modifier is made of, why a pill is held. Each would become a tab stop, inside a
      toast that is gone in seconds and inside a line whose keyboard model is a caret walking
      tokens. That is a decision about the roller, taken with it.

- [ ] **THEME-FOLLOWS-SYSTEM · a first start is dark on a light desktop — 0.9.0.** The AppImage
      catalog (appimage.github.io) lists Charnik and its test asks for a light default, with dark
      only when the system is set to dark or the player picks it. Today `defaults()` in
      `stores/app.svelte.ts` sets `theme: 'dark'`, and nothing reads `prefers-color-scheme`.
      **The maintainer's model:** the player picks a light theme and a dark theme separately, from
      every theme of that kind, and a mode chooses between the two: System (the default), Light or
      Dark. System resolves through `matchMedia('(prefers-color-scheme: dark)')` and follows its
      `change` event. WebKitGTK reports the GTK preference through that query. The topbar's
      moon/sun shows which of the two is on screen, and a press switches to the other pick, a custom
      one included — today it drops a custom theme for the built-in. That
      makes the press an explicit Light or Dark mode.
      **What it needs:** a theme declares its kind. `CustomTheme` gains `kind`, an open enum
      (`light`, `dark`), and the bundled palettes declare theirs. The app state changes from one
      `theme` field to the mode plus the two picks. A saved `theme` migrates into the pick of its
      kind with the matching mode, so a player who chose dark keeps dark. The change also touches the
      layout's apply, `toasterTheme`, Settings ▸ General (the mode and two pickers, with uk/en
      strings), the fallback after a picked custom theme is deleted (the built-in of the same kind),
      and the first paint in `app.html`, which stays dark until the layout mounts. Size: about
      150 lines plus tests over both kinds and the migration.
- [ ] **THEME-REDESIGN · the built-in light and dark themes are replaced by better-looking
      ones.** The maintainer's call, made together with THEME-FOLLOWS-SYSTEM: each of the two
      built-ins in `tokens.css` is redrawn. Two or three rendered variants of each go to
      `design-preview/` for the maintainer to choose from. The light one is what the AppImage
      catalog's screenshot shows on a first start.
- [ ] **THEME-PACK · more bundled themes, each with a light counterpart.** The maintainer's list,
      dark: Base16 Default Dark, Base2Tone Desert Dark, Brogrammer, Ciapre, FunForest, Gruvbox
      Dark, JetBrains Dracula, SeaShells. Light: each one's own light variant where the scheme has
      one, otherwise a light theme that suits it. They join `BUNDLED_THEMES` in
      `styles/presetThemes.ts` with a declared kind (THEME-FOLLOWS-SYSTEM).
      **First, the mapping.** These are terminal and editor schemes, and a terminal scheme is about
      16 ANSI colours plus background, foreground, cursor and selection. Charnik's theme is 27
      semantic colour tokens (`THEMEABLE_TOKENS`), such as surface, border, accent, resource, good and
      danger. So the item first finds out whether a published standard exists for deriving UI roles
      from such a palette. Base16 and its successors assign each slot a role, and their spec is to be
      read rather than recalled. The result is written into `internals/ui.md` as one mapping that
      every bundled theme follows, instead of a judgment call per theme.
      **Then the data.** Each palette's values are fetched from its published source, never typed
      from memory, and its licence is checked and credited in `presetThemes.ts`, as Dracula's and
      Catppuccin's are.
      **Then the check.** Every theme passes a contrast test: WCAG AA, 4.5:1 for text on its
      surfaces and 3:1 for borders and controls. The test runs over every bundled theme, so a later
      theme cannot ship below the line. A palette that fails is adjusted in the mapping's derived
      shades and the change is noted, never silently. Each theme is then rendered on the play screen
      and the compendium for the maintainer to look at.
- [ ] **PHONE-ROUTES · the screens other than play, at phone width.** Exercise the tasks with touch
      at 393×800 in English and 320×680 in Ukrainian, as well as a wide mouse viewport. Keep the
      character's edition, article edition switches, and the same draft and picker behavior.
  - [ ] **Compendium browse and read.** At 393×800 the spell search starts at y327, below 16 type
        chips and the browse and edit controls. The empty article reserves 116px and five result
        rows fit. Tap Acid Splash and two complete rows fit while the article gets 239px, with its
        own scroll area. At 320×680 the Fireball deep link puts its title at y694, under a list of
        unfiltered cantrips. Put search and results first, with type and filters on demand. A tap
        or a link from global search opens the article as the primary view, with edition switching,
        linked articles, and a visible way back to results. Read the article in one scroll area.
  - [ ] **Compendium history.** Open Acid Splash from `/compendium` and press browser Back. The
        URL returns to the list and the old article stays open. The route effect returns early
        for an empty entry parameter. Back to results clears the article and restores the query,
        filters, list position and focus. Back from a linked article restores its parent article.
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
  - [ ] **Phone navigation.** At 320px in Ukrainian, `Довідник` and `Налаштування` have zero visible
        width before the navigation strip scrolls. Tapping Continue on the first-visit warning
        focuses the skip link. It overlays the wordmark and roster link. After swiping the strip
        left, it intercepts a tap on `Довідник` and sends it to `#main`. Give the compendium a visible
        entrance from the roster and restore focus after the warning without covering navigation.
        Keep the skip link available by keyboard.
  - [ ] **Builder name field.** At 393px in English the field is 191px wide and truncates its
        placeholder beside the level and undo controls. Give the name a visible label and a row
        wide enough to edit it.

- [ ] **UNDRAWN-SCREENS · what no builder, roster, settings or compendium mock draws.** Editing a
      character other than through level-up, and a level-up kept as a draft; the builder between
      1100px and a phone; where a character's starting languages come from and how many, said beside
      the picks; the roster's search, sort, duplicate and rename; character export and import on the
      web; the way back to a bundled theme that was deleted; an article's history; a fork tied to the
      row it forks; "Restore demo character" on an empty roster. Each is drawn before it is built.

- [ ] **UI-READING-2 · the second reading of the UI, for use.** The first one (desktop 1024–1536,
      the play screen at 320–1536) stopped short of: a 5e character in play; drags and Arrange; Wild
      Shape, coins, rituals and upcasting; table requests on a real table; the desktop-only panes
      (content updates, plugins, the data folder, file watching); the content-health and drift
      dialogs; RTL. Read the same way — a Playwright drive per finding, its measurement beside it, a
      box per finding in the tracker its subject owns. A screen reader, hover timing and a real phone
      are the maintainer's.

- [ ] **TARGET-WORDS · a provenance line names its target by its engine key.** A skill's popover
      reads "Poisoned: disadvantage on skill.stealth": the `advantage`/`disadvantage` lines in
      `provenance.*` take the raw target, where `effects-view.ts`' `targetLabel` already says it in
      words.

- [ ] **DAMAGE-GLYPHS · three of the thirteen damage glyphs are redrawn.** A damage type is its
      `DamageIcon` and never a word wherever room is scarce (`../internals/ui.md` ▸ the hit line),
      so a glyph a player cannot name is a type they cannot pick. The maintainer's reading of the
      set in `components/damage-glyphs.ts`:
      - **Piercing** — an arrow in three strokes — does not read clearly as piercing. What replaces
        it is open.
      - **Bludgeoning** — a hammer — is tried as a SLEDGEHAMMER, the two shown side by side.
      - **Acid** — two droplets — is redrawn for certain. The ideas on the table: a broken or
        overturned flask beside a puddle that fumes, or the fuming puddle alone.

      What the new ones answer to is what the set already does: line art in `currentColor` and no
      colour coding, flat path strings on Lucide's 24-unit grid, and legible at 14px, the size every
      caller draws them at. The key list does not change, so nothing that offers or matches a type
      moves. Picked from rendered variants at 14px beside the ten that stay, never from a
      description.

- [ ] **PICK-CONTROL-STUDY · which rendering of a two-state choice players actually read — asked of
  users, not of us.** FINESSE-ABILITY shipped the first one: both abilities standing with the live
  one lit (`STR DEX`), on the attack row of a finesse weapon. Three renderings went up first and the
  maintainer picked from seeing them — visible, and good enough to ship — but "good enough from one
  pair of eyes that already knew what the control was" is not the same claim as "a player who has
  never been told finds it".
  **The question is NOT which rendering is most visible.** The same playtest said "too much of
  everything", and a screen that is 43% furniture (`play-layout.md` ▸ COMBAT-RAIL ▸ 4) cannot answer a visibility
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

- [~] **KEYBOARD-NAV · the keyboard works by one standard, and the play screen by it first.** The
  maintainer's call: settled before new UI is built, so new UI is right by construction. The
  standard, from the WAI-ARIA APG (<https://www.w3.org/WAI/ARIA/apg/practices/keyboard-interface/>,
  the Toolbar, Grid, Dialog and Menu patterns), WCAG 2.2 (2.1.4, 2.4.3, 2.4.7, 2.4.11) and
  Microsoft's desktop guidance (F6 between panes): **Tab moves between widgets, never between
  items** — a list, a strip of pills or a row of pips is one Tab stop with the arrows inside
  (roving tabindex or `aria-activedescendant`), remembering its last item; ↑/↓ in a list, ←/→ in a
  strip (mirrored right to left), Home/End to the ends, Enter as a click; a popup takes the focus
  when it opens and gives it back to its trigger when it closes; Escape closes one layer; after an
  action the focus lands on something real (the next row, then the previous, then the list), never
  on `<body>`; a shortcut of printable keys works only inside its widget (2.1.4), a global one takes
  Ctrl and matches `e.code`. Already built and reused: `trapFocus` + `dismissOnEscape`,
  `walkOptions`, `SectionedPicker`'s roving stop, `focusHalo`, `RowGrip`'s arrow move, `takeFocus`,
  `provenance`'s one-layer Escape.
  **Built, to the maintainer's three calls** (`../internals/ui.md` ▸ Accessibility): a panel's rows are
  one Tab stop with the controls as cells on the arrows (`rowGrid`), F6 walks the regions
  (`cycleRegion`), and a combat menu takes the focus and lets it go; the drag library adds no stops
  of its own, each panel is a landmark named by its title, and a removed row hands the focus to the
  one that takes its place. **Left:** ten controls a script flagged as ringless and whether the
  sticky top bar ever covers the focus (2.4.11), both unchecked; reordering by Alt+↑/↓ on the row
  itself (as in VS Code), which would take the grip out of its row's cells; more F6 regions as they
  are asked for.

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
