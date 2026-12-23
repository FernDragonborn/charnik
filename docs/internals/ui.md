# UI

> For maintainers. How the frontend is put together, and the conventions of intent that keep a new
> panel consistent with the shipped sheet.

## The frontend is a thin shell

No D&D math lives in a `.svelte` file. Components bind to the pure core's `{value, trace, notes}` and
render it.

A view's reactive state and actions live in **one typed view-model class named after itself**
(`CombatVM` → `combat-view-model.svelte.ts`), exported as a singleton. Its actions are **arrow-method
fields**, so `this` survives being passed into markup. Components read through reactive aliases —
`const x = $derived(vm.x)`, which keeps bare names in the markup — and write through `vm.*`, so only
the write sites change when a view is sliced up.

Pure stateless helpers, constants, and types sit in sibling `*.ts` files with no runes, where they
are reusable and node-testable.

Live switches (`activeSystem`, `activeLocale`, the theme, and the per-character `layout`) flow through
reactive stores. Nothing reloads.

**`$derived` is pure.** It reads reactive state and returns a value: no mutation of other state, no
IO, no toast, no store write. Svelte re-runs deriveds whenever their dependencies change, sometimes
more than once, so a side effect inside one fires unpredictably and creates reactive loops. Anything
that *acts* on a change belongs in `$effect`.

**A space at the edge of a tag is written `&nbsp;`.** Svelte trims whitespace at the start and end
of an element's text, so `<span> +{n}</span>` renders glued to what precedes it; `&#32;` is decoded
before the trim, and `{' '}` is what the linter's `no-useless-mustaches` rewrites back into the bug.
A non-breaking space survives and keeps a number on its label's line. `tag-edge-space.test.ts` fails
on the one-line shape.

## Panels, and the views made of them

The sheet is built from discrete **panels** — HP, combat stats, abilities, skills, attacks, spells,
actions, effects and conditions, inventory, and the character. A **view is a preset arrangement of panels**
(Profile · Combat · Inventory · Build), with a fixed stats header above and a two-column panel area
below; the panel area is the only customizable zone. Every panel collapses, reorders and hides, and
that arrangement is per character and lives in `ui`, not in `play` (`characters.md`).

**On the wide desktop the play screen is a body and a rail** (`combat/blocks/CombatRail.svelte`).
The rail holds the character's head — the name, hit points and exhaustion, the toggles and rests,
the time or turn bar — and Mine under it (M2), over the roll log, which stands there instead of
behind a "log ›" cue. With the log in sight the strip neither points at it nor repeats its newest
roll (`Playbar` `logInSight`): it stands only while something waits on the player — a table's
request, the initiative offer, a line's notice. The log's entries are one line, the roll's name
beside its boxes, and a test's lone box drops its "result" caption. Main does not scroll on this screen: the body scrolls under a
rail that stays, and the log scrolls inside its own part. The border between Mine and the log is a
separator a pointer drags and ↑/↓ moves; the height it leaves is the player's on this device (`app.railHeadHeight`), and a double
click gives the head its first share of the rail back. That share is of the rail, never the height of what is
in the head: a row pinned to Mine or a save owed scrolls above the border and does not move it. The log keeps the separator's least height (`KEEP_PX`)
whatever the head's height: a head taller than the window scrolls inside itself instead of pushing the
separator and the log off the screen. The rail is not a panel column, so `ui.panelColumns`
means what it meant. The body and both parts of the rail are positioned, so a visually hidden label
inside them scrolls with them instead of lengthening the page.

**Mine is the rows a player pinned, from every panel, on one surface** (`combat/mine.ts`,
`MinePanel.svelte`). Attacks, spells, actions, features, resources, skills, ability checks, saving
throws and items pin from their row's menu (Pin to Mine), and an item from its phone detail as well.
Checks and saves pin independently, with stars on their buttons in the ability tiles. A pinned
row keeps its own place in its panel and carries a star there, so it is still found where its kind is sorted.
Unpinning from the panel or Mine clears the same pin. Each run of
one kind in Mine is drawn by that kind's own panel given only its
rows (`only`), so the row in Mine is the row the panel shows, with its roll, its menu and its pips.
Mine orders by kind — attacks, spells, actions, features, resources, skills, checks, saves, items —
or, with Group by kind off, in the player's own order across kinds (`ui.mineOrder`, `rowOrder.mine`), set in Arrange
by drag or Alt+↑/↓. It stands as the phone's first tab under the six abilities, the narrow desktop's
first tab of its first column, and the wide rail between the head and the log, where its own
Arrange button stands in for the Arrange mode that screen has not got. An empty Mine says how to pin,
and until the player takes it or declines it, it offers a starter set, named in the offer, with "Rearrange or
unpin anything later". The set is a turn's worth (`starterEntries`): two weapons, one attack cantrip, the four
prepared spells a turn is most often spent on (one that rolls and is quick, then one that rolls, then one
that is quick, higher levels first) and three resources, leaving out a pool a spell's own row already counts, the same amount at level 1 and level 20. On the phone
Mine is the screen a fight is played on, so the spell slots stand over its first spells.
Taking it pins the set on every screen; either answer is kept (`ui.mineStarter`), so the offer is made
once per character.

**Conditions are not their own panel, and not their own picker.** A condition is an effect of kind
`apply_condition`, so ONE "Effects & conditions" list is the single source of truth for what is
currently modifying the character — each row with its provenance, duration, kind tag and remove
control, and concentration shown inline. A second panel would be a second answer to "what is
affecting me". The panel's ONE "+" is the same argument one step earlier: the two kinds are one
content type (`content.md` ▸ CONDEFF), so they are one searchable list. The one row kept out is a
LEVELLED condition (exhaustion): it is a stepper with a block of its own, and a list entry that
could only ever say "on" would double-count with it.

**Every row in that list is a SWITCH, and the kind decides nothing.** The SRD draws one distinction
here — a binary state versus a ladder — and names the single ladder cumulative in its own text; the
ladder never reaches this list, so everything in it is binary. A "+" offering a second instance
offered what the resolver then dedupes away (`effects.md` ▸ Two of the same thing), and asking the
row's `kind` asked which FILE it came from rather than how it behaves — which is how a cover bonus,
not a condition and not holdable twice, wore a "+".

**The duration is not set here.** It belongs to the effect once it is on you, where the panel already
edits it per row; a second owner in the picker is what put "10 rounds" on a row that ships none. A
row's own `duration_rounds` seeds the clock when it is switched on and a blank cell seeds nothing,
which is the row saying "until removed". The custom-effect form keeps its own duration field,
because that one genuinely makes a new thing.

**The switch owns only what the picker put there.** A state already on the character from elsewhere —
a spell being concentrated on, an item — reads as on and is not a control, with a hint saying where
to end it. Ending a spell is the panel's, where the cost is visible: a list that reads as a
reference must not quietly drop concentration.

**What is read about the character is one panel, Character** (`CharacterPanel.svelte`): Features,
Notes and Story as tabs, the open one kept per character (`ui.columnTabs`, under the list of its tabs).
A play screen with a panel for each of them had more panels than a player looks at, and Features is
looked up, not played from. Notes is two tabs of its own. The **Journal** (`journal.ts`) reads the
play notes by session: a line starting with `#` is a session's heading, so the text stays the
player's own and a note written before the journal existed is a session with no heading. A note typed
at the top joins the session written last, New session writes the next "Session N" under it, the
newest session stands first and folds, and a press on a line edits that line alone; the whole text
stays behind Edit as text. **Cards** (`note-cards.ts`) are `play.cards` by kind — people, places,
things to do — found by search or by kind, a thing to do struck through when done. The two are one
record read two ways: a card carries the session it was met in (`session`, the heading's words;
absent for one kept outside any session), the Journal shows each session's cards under its notes with
a Card press that makes one there, and an open card picks its kind and its session, or none. A heading
renamed through Edit takes its cards along by place while the count of headings holds; a card whose
heading is gone stands under the words it still names, at the Journal's foot, until it is moved. Removing a note or
a card says so with Undo. A layout saved with the Features and Notes panels gets Character where
Features stood (`PANEL_RENAMED`). On the phone the panel is the Bio tab, its Story holding the portrait
and the facts the name's popover lists as well.

**The Features panel reads `character/features.ts`, not the sheet's effect list.** The gather keeps
only rows carrying effect TOKENS, and most features are pure prose, so they never reach it. Class
features, species traits, the background and feats are separate sections and never one blob; each
row is a native `<details>`, which is everything a read-only list needs. `activeClassFeatures` lives
there too, so the builder and the play sheet share one gate instead of two that drift.

**It opens on the newest, folded.** Class features run from the highest class level down
(`FeatureView.newestFirst`; `characterFeatures` itself keeps the order they were gained in), an order
the player dragged stands over that, and a feature gained after it goes first. A long list shows its
first rows; the next row fades under the press that opens the rest. It is cut by
rows, never by height, so an opened text is whole. Whether it is unfolded lasts for the session and one
character. The hidden rows stay in the document, inert: the search sends a row `REVEAL_ROW` before
focusing it, and the list unfolds.

**The inventory view is a card grid, not a list.** Items are cards in sections (equipped and attuned,
weapons, consumables, gear, treasure), each with a category icon, the key stat, quantity, and its
equipped or attuned badge — because an item is recognised by kind at a glance, where a spell is found
by reading down a list.

## A box that scrolls keeps its width

A scrollbar arriving must not narrow what is being read, so every box that scrolls inside a page wears
`.scroll-steady` (`components.css`): a thin bar, and its place kept while there is nothing to scroll. The
page's own scroller (`main`) keeps the place too, except on a page that is the window's height and scrolls
in its panes: a play screen, a full-bleed route, or one marked `fills-window`, where it would be a dead
strip. A popover sized by its content does not take it. Playwright hides scrollbars; a check of this needs
`ignoreDefaultArgs: ['--hide-scrollbars']`.

## Splitting a large view

1. The view-model goes to `<view>-view-model.svelte.ts`.
2. Pure helpers, constants, and types go to a sibling `helpers.ts`.
3. Components import the singleton and alias its fields.
4. Shared CSS goes to the one curated global `styles/components.css`; view-specific CSS stays scoped.

Never split a view into "area chunks" that each re-scope the same shared classes — that duplicates
CSS instead of removing it.

Move the code with a script rather than retyping it through a model, gate every stage on
`svelte-check` (know the baseline error count and do not add to it) plus `pnpm build`, `pnpm test`,
and a pixel-identical screenshot, and run `pnpm format` before committing — script-spliced files are
not prettier-clean and CI lint checks formatting.

**A view-model that outgrows its file splits into SUBSYSTEMS, not chunks.** Each one is a class named
for what it owns, composed as a field on the view-model (`combat.hp`, `combat.casting`) and handed a
getter back to its host rather than an import of it — so nothing below the view-model depends on the
rest of the sheet, and there is no import cycle. The trigger is the `max-lines` warning: every time
it has fired on a view-model here, the answer was a seam and not denser code.

Combat is the view that has them. Which field to open first:

| field         | file               | owns                                                             |
| ------------- | ------------------ | ---------------------------------------------------------------- |
| `hp`          | `hit-points`       | the hit being entered and the save it left owed; the rules are `#lib/play/hit-points.ts` |
| `outcomes`    | `play-outcomes`    | carrying a `#lib/play` action out: the held character, the log, the notices |
| `casting`     | `spell-casting`    | what a slot adds as panels and the roller read it, the slot / pool / weapon pickers, prepared; the cast is `#lib/play/cast`, what it costs `cast-payment` and what it leaves `cast-effect` beside it, its rolls `spell-cast-rolls` |
| `concentration` | `concentration`  | which spell is held, and the player ending it; what else ends it is `#lib/play/settle.ts` |
| `executor`    | `action-executor`  | the names panels call to use a spend-option, enter combat, end a turn (`#lib/play/options`, `events`); the strikes and the form question an action asks for |
| `rolls`       | `sheet-rolls`      | what a tap on a stat, save, skill or attack actually rolls        |
| `journal`     | `roll-journal`     | the dice tray, the roll log, and roll execution                   |
| `resources`   | `resource-tracker` | the names panels call for slot and pool pips and rests (`#lib/play/resources`, `rests`); an ability's window opening |
| `rests`       | `rest-controls`    | a rest's popovers — the Hit Dice it asks about; the rest itself is `#lib/play/rests.ts` |
| `economy`     | `turn-economy`     | the turn's pips and movement as panels read them; the actions are `#lib/play/turn.ts` |
| `forms`       | `form-shift`       | the form picker: which stat blocks are offered and the question asked; assuming and leaving are `#lib/play/form-shift.ts` |
| `effects`     | `effects-editor`   | the picker and forms for effects and conditions; the actions are `#lib/play/effects.ts` |
| `inventory`   | `inventory`        | what is carried as the panel reads it, and firing a shot; equip, attune, count and use are `#lib/play/inventory.ts` |
| `featureView` | `feature-view`     | which features are shown, which are pinned, and in what order     |
| `actionList`  | `action-list`      | the standard actions: which show, and what pressing one does      |
| `granted`     | `granted-actions`  | the named rolls and the spend-options features give               |
| `spellList`   | `spell-list`       | how the spells are grouped, the prepared counts, what blocks casting |
| `passive`     | `passive-skills`   | which passive skills stand on the sheet                           |
| `heading`     | `character-heading`| class, species and level as the head of the sheet says them       |
| `layout`      | `panel-layout`     | the two panel columns, their order, and what is collapsed         |
| `menus`       | `menu-overlay`     | where a dropdown opens, and the one dice-tray seam every roll uses |

The builder is split the same way (`BuildVM`): `origin`, `languages`, `tools`, `feats` with its
`proficiencies` and `spells`, `abilities`, `kit`, `portrait`, `edition` for the edition switch, and
`owed` for what is still to choose and the guided walk. `draft-character.ts` folds them into the
character.

**A menu's body is a component of its own** (`combat/menus/`); `CombatMenus` only places the popup and
keeps its focus, and the look the menus share is `styles/combat-menu.css`, confined to `.combat-menu`.

Each file's own header says why its contents are ONE unit and what it deliberately does not own. This
table is the index, not the explanation.

**Moving an implementation is no reason to move the NAME people call.** A carve leaves a one-line
forward on the view-model, so nothing above it has to know the split happened — and several of those
forwards are load-bearing rather than convenience: a sibling subsystem declares `die`, `effectsFor`
and `openRoll` on its own host interface and reaches the view-model through them, so deleting the
forward would make subsystems import each other. Panels destructure `openMenu`, markup two-way binds
`healAmount`, and the behavioural tests drive every one from `combat.*`. What does NOT stay behind is
a FORM: its fields belong with the verb they end at, bound where they live
(`bind:value={combat.effects.customModTarget}`), because a form split across two objects is two places
to look for one panel. Unit tests do not cover that binding seam — a moved scalar is checked by
driving the control.

## Theming

Style only through the design tokens in `styles/tokens.css`: `var(--color-*)`, `var(--font-size-*)`,
`var(--radius*)`, `var(--space-*)`, `var(--tracking-label)`. Never a hardcoded hex, rgb, px
font-size, or radius — a literal does not respond to `[data-theme=…]`, so it silently breaks every
custom theme, and Charnik ships user-authored themes (Settings ▸ Appearance → runtime injector →
`[data-theme=id]`; the themeable list is `THEMEABLE_TOKENS` in `customThemes.ts`).

**A custom theme is a file**: one tagged JSON per theme under `themes/` in the data dir, through the
`Storage` seam (`styles/themeFiles.ts`), which is what makes it copyable, hand-editable and shareable
like a content pack; the Themes tab clones a built-in, edits token → value over `THEMEABLE_TOKENS`,
and exports or imports one. A custom `[data-theme]` cannot inherit another by cascade, so a clone is
seeded self-contained (`snapshotBaseTokens`). Files are the source of truth at startup and **every
load re-sanitizes** — only known token names, only a colour or length grammar — because a file on
disk is untrusted input and must not be able to inject CSS. **A theme's scope is COLOURS ONLY.**
Density, roundness and type stay app-owned even though they are tokenized: a theme that can move
spacing turns every layout into N layouts nobody screenshots.

**A bundled palette is a published scheme through one mapping** (`styles/theme-mapping.ts`), never a
judgment call per theme. A scheme is published as base16 — sixteen slots whose roles the base16 spec
names (tinted-theming/home ▸ styling.md) — or as a terminal scheme, read through that spec's Terminal
column using only what every terminal scheme fills alike: the background, the foreground, ANSI 1–6
and 8. The page is `base00` (a light scheme's runs light to dark, so its page takes `base01` and its
cards `base00`), the text `base05` and muted text `base04`; the accent is `base0E`, the resource gold
`base0A`, good `base0C`, success `base0B`, warning `base09` and danger `base08` — on a terminal scheme
magenta, yellow, cyan, green, yellow again (it publishes no orange) and red. Soft tints and lines are
mixed from those. A colour below its line — WCAG AA for text on every surface, 3:1 for a control's
edge, AA for the ink on a filled button — is moved toward white on a dark theme and black on a light
one, which keeps its hue, until it clears; every move is listed in a snapshot
(`bundled-themes.test.ts`), so a published colour is never changed silently, and the same test holds
every bundled theme to the lines. The schemes' values and their sources and licences live in
`styles/scheme-palettes.ts`. A bundled theme seeds as a file once, so a copy already on a player's
disk keeps the tokens it was seeded with. Charnik's own palettes — Ink and Parchment, Slate and
Paper, Verdigris and Stone, each dark and light — are drawn as tokens rather than made from a
scheme, sit beside the built-in Dark and Light rather than replacing them, and are held to the
same lines by the same test. A terminal scheme that publishes no light scheme gets a light
counterpart through the same mapping (`lightOnTintedPaper`, `lightOnNearWhite`): the dark background
becomes the ink, and the paper is either tinted by the scheme's text colour or near-white — a choice
of taste, picked per scheme from rendered candidates, and its moves sit in the same snapshot.

**Which theme is on screen is two picks and a mode** (`styles/theme-choice.ts`, the reactive half in
`stores/theme-on-screen.svelte.ts`). The player picks a light theme and a dark theme, each from every
theme of that kind, and the mode chooses between them: System (the default, following
`prefers-color-scheme` live, which WebKitGTK answers from the GTK preference), Light or Dark. A theme
declares its `kind` in its file, an open enum; one without it is read off its page colour, so a file
written by hand still lands on the right side. The topbar's moon or sun names the kind on screen, and
a press shows the other pick, which makes the mode explicit. Settings ▸ Appearance is a table: a row is a family,
its light theme beside its dark one, and each column is a radio group with its own pick, so the two picks
may come from different rows. A family missing a half says so in the empty cell. A theme file may name its
`family`; one that does not is placed by its name with the closing "Light" or "Dark" taken off
(`styles/theme-families.ts`). A cell is drawn in its theme's colours and what is done to a theme waits in
its ⋯. Choosing under System sets the kind's pick and leaves System on: a
theme of the other kind waits for the system to turn, and a toast says so. Under Light or Dark it goes on
screen. A copied or imported theme goes on screen at once, since it is there to be edited. A deleted pick falls back to
the built-in of its kind, and a save from before the mode keeps its one theme as the pick of its kind
in that mode. The first paint reads the saved mode in `static/theme-first-paint.js` — a file, because
the desktop's CSP refuses an inline script — so a light desktop never flashes dark; a picked custom
theme replaces the built-in of its kind once the app mounts. The visual harness renders in a dark
colour scheme (`tools/visual/play-viewports.mjs`), the scheme its baselines were taken in.

A genuinely new shade is a **semantic** token added to *both* theme blocks (`:root` dark and
`[data-theme='light']`). Alpha tints are `color-mix(in srgb, var(--token) N%, transparent)`, which
themes for free. Stylelint holds three of the lines itself — `color-no-hex`, and a px ban on
`font-size` and on `border-radius` — so a literal size is caught where it is typed rather than in a
census later. A `%` radius is geometry, not a size: `50%` is how a circle is spelled and stays.
Everything else is on you.

**A box side is logical, never physical:** `margin-inline-start`, `padding-inline-end`,
`border-inline-start`, `text-align: start`. A physical side stays put when the UI is mirrored, and
Charnik discovers its locales — an RTL catalog is a file a user drops in, not a release we plan.
Stylelint's `property-disallowed-list` holds the line. Bare `left`/`right` offsets are still allowed:
they anchor a `fixed`/`absolute` box to the viewport, and some are written from JS — where the side
is a real choice, ask `getComputedStyle(el).direction`, as `card-placement.ts` does.

**Semantic colours are fixed:** crimson is important or dangerous (a negative effect, a
destructive or primary action), teal is good or confirming (an available resource or slot pip, temp
HP, a toggle that is on), gold is a neutral marker (proficiency and prepared dots, resource
counters, the star of a row in Mine). An on/off dot is **filled when active and hollow when inactive** — never a dimmed fill,
which reads as disabled rather than off. Visibility is an open/closed **eye** (teal means shown); state is a **toggle
switch**. Avoid the templated look of cream and terracotta; the shipped theme is slate with heraldic
crimson and gold, set in Onest for
headings and numbers and Inter for the rest. Both ship with the app (`styles/fonts.css`), Latin and
Cyrillic: a face with one script only draws a Ukrainian heading in whatever the system has, beside an
English one in ours.

**Before hoisting a class into the global `styles/components.css`, grep for its name** — both
`class="…name…"` and `\.name[ ,{]` across `src`. A global rule applies to every element with that
class app-wide, so a common name collides with scoped classes that reuse it for something else.
Hoisting a `.field` input base once bled onto `.field` form-row wrappers across three views. Pick
specific names for global utilities (`.text-field`, `.dialog-card`, never `.field` / `.row` /
`.item`), and keep exact values when migrating so the pixel diff stays at zero.

**A class name is verbose, self-evident, kebab-case, and carries its feature's prefix.** What stays
short on purpose: a word already self-evident inside its component (`.pip`, `.move`, `.dice`,
`.filled`), the `class:strip` shorthands, and any name produced in the script (`tone()` →
`max`/`min`) — renaming those is a JS change, not a class change.

## A narrow window

The play screen chooses among three layouts live (`config/narrow-window.ts`, `play-layout.svelte.ts`):

- **Phone.** A coarse primary pointer at up to 800px gets one tab at a time (`PhonePlay.svelte`).
  The tab bar under the thumb shows Mine, Actions, Spells, Skills, Items and Bio as available, each
  its icon alone with its name as its label. A finger drawn sideways across the tab steps to its
  neighbour (`swipeSideways`), against the reading direction for the next, unless the stroke starts
  on what takes it itself — a row that scrolls sideways, a field. What opens from below — a row's
  menu, the tray, the log — is a drawer along the bottom edge (`phoneDrawer`): a finger draws it down
  to close it. What the head opens — the hit points' pad, the rests, AC, the effects — drops from the
  head across the screen's width, where the finger already is. **A surface opens where the player
  looks for it: next to what opened it, from the edge that control stands at.** A step opened from
  inside a surface (the rests' clock, an item's "which one?") stands under or beside the control in it
  that asked, never at the top of the screen or the far edge. Keys to press (a number pad) and a whole
  picker to browse (Add an item) are the exception: they rise from the bottom edge, where the thumb
  is. The system Back closes either before it
  leaves the page, by a step each drawer keeps in the history through SvelteKit's shallow routing
  (`back-closes.ts`), taken back out when the drawer closes in the page. A drawer opens on an empty search: what was typed last time is not what is looked for now. It stands above the
  keyboard: the page is resized for it (`interactive-widget` in `app.html`), and where a browser
  only shrinks what is seen, the drawer is lifted by the keyboard's height. The screen is edge to edge: the head and the bars span
  the width and only the tab's content keeps a gutter. The head (`NarrowHead` `phone`) is three tight
  lines — the name with the class beside it, the rests and Arrange; the hit points with their bar,
  then AC, Initiative and Speed as captionless chips; the condition pills — and it scrolls with the
  tab, a sticky block, until only its foot is left in sight. Over that foot one line fades in as the
  rows above leave — the name, the hit points, AC and how many effects are on, the bar a rule along
  its foot — and takes the presses once it is all that is left; its name brings the head back whole.
  Nothing changes height as the tab scrolls, so nothing under the finger jumps, with or without the
  system's animations. The rests and the passing of time wait behind the rest button, being pressed a few
  times a session; in a fight the strip is the turn and stands under the head.
  Bio is the Character panel, its tabs at its top.
  Under a finger (`playLayout.fingerScreen`, any width) a pool is never a row of pips: spell slots and
  resource uses are a stepper — spend one, regain one, and Restore for the slots (P5,
  `PoolStepper.svelte`), each press the pip index a mouse's pip row hands the same play action. The
  stepper is one 32px capsule and Restore a ↺ icon beside it: the press keeps the finger's floor
  while the pool's row stays no taller than the rows around it. A
  press that only shows on hover does not stand there invisible: the spell row's ⇡ is hidden and
  its picker is an act in the row's menu, which every pointer and the keyboard reach. An amount is
  never typed on the phone's keyboard under a finger: it is the number pad (`NumberPad.svelte`, the
  keys' arithmetic in `number-pad.ts`), which a mouse never sees, because a keyboard types the number.
  The hit points' presses open it (`HpActs`, `HpPad`): the amount with what it becomes
  after the character's defenses, every damage type as its glyph with its defense mark, and Damage,
  Heal and Temp HP, each press saying which the one amount is. A coin is a press that spends or gains
  an amount (`CoinPad`) — never across coins, since which coins pay is the player's call. On the phone its pad rises from the bottom edge as a drawer (`HeadPopover drawer`): keys are pressed by the thumb, which is down there. The tray's
  ±mod opens the pad with a ± key and the tray's lines to choose from, and adds the amount to the lit
  one. Every
  control on the phone's tabs passes the finger probe (`tools/visual/narrow.mjs` walks each tab).
  Arranging Bio orders its features, as the panel does elsewhere.
- **Narrow desktop.** A mouse window below 1024px, or a coarse-pointer window above 800px and
  below 1024px, gets tabs dealt into columns (`ColumnPlay.svelte`). Two columns fit below 760px,
  and three fit from 760px. Each scrolls independently and restores its active tab per character.
  A column never scrolls sideways and its tabs never take a second line: where the names do not fit
  (`markTight`), the open tab keeps its name and the others are their icons. Skills go to one column,
  the coins stand on one line, a cell each, and what a row hangs outside itself fits the column's padding
  (`--row-hang`). A table inside a description is the exception, and scrolls in its own box.
  An item is two lines here: its name over its facts, neither ever cut, and at the side the one press
  a turn asks for — a switch for what is worn or wielded, Use for what is used up. A press on the name
  unfolds what the article says of it, its count, and the way out.
- **Wide desktop.** From 1024px, the character header sits above two reorderable panel columns
  in the main scroll region. At launch Tauri sets the window's minimum content width to one third
  of the monitor it opens on.

**Under a finger nothing is pressed through a sliver.** Every press takes the 32px floor the play
screen's presses take (`--size-8`): the pills and selects of every toolbar and settings row, the
header's links and chips (`components.css`, `+layout.svelte`, `pointer: coarse`), and a search field
whose row looks like the field is the field, edge to edge. The other routes hold their width down to
320px: a fixed-width control shrinks with its row rather than keeping its floor, a menu opens from the
edge it sits against, and a spell's effect wraps its cells under it where the two do not fit side by
side.

**A finger, a mouse and a keyboard never get in each other's way.** Two layers, kept apart. What
the DEVICE can do — a media query, `FINGER_QUERY` in code and `--finger` in the stylesheets — decides
the layout and the size of a press: the phone's tabs, the 32px floor, a stepper over a row of pips
(`playLayout.fingerScreen`). What the player is USING now — the last press's `pointerType`, a mouse
that moves, a key outside a field or a Tab (`inputModality`, mirrored onto `<html data-input>`) —
decides everything passing, so a tablet with a mouse joined is driven by a mouse and a phone with a
keyboard joined is typed on:

- **Hover** lights only while a pointer that hovers is in use. Every `:hover` rule is rewritten at
  build time (`tools/postcss-hover-by-input.mjs`) into a screen whose primary pointer hovers, unless a
  finger pressed last, and any screen a mouse moves on — no rule writes this by hand, and none can
  forget it. A tap leaves the browser's `:hover` stuck on what it pressed; nothing is lit by it.
- **The keyboard's aids answer only the keyboard.** The skip link opens on `:focus-visible`, never on
  a focus a script put there after a press, and the focus put back after a removal
  (`keepFocusOnPage`) is not put back after a finger's press.
- **What a finger opened is laid out for the hand over it.** A hint stands above the value, with
  a gap, and under it only where the top edge leaves no room. A surface closed after a finger hands
  the focus back without the ring (`focusBack`): the browser rings a focus a script puts down after
  any key, and a phone's own keyboard typing a search counts.
- **A finger's press takes no keyboard.** The tray's modifier opens the number pad, and a picker's
  search box does not take the focus on entry, after a finger's press; after a key both are the
  desktop's.
- **The phone's own keyboard is not a keyboard joined.** It types into fields, so a key in a field
  counts only when it is Tab, and a key an input method composes never does.

**What a player arranges follows the screen, not the width** (`character/arrangement.ts`). The wide and
the narrow desktop read and write one row order and one set of pins, so a window dragged small keeps
the sheet its player arranged. The phone keeps its own — a player does not carry one sheet from a phone
to a desktop — and it starts as a copy of the desktop's at the first change made
on a phone, so arranging there never begins from nothing. Hidden tabs are kept per compact layout
(`ui.playTabsHidden`); the wide desktop's panel order and collapsed panels are its own.

The two compact layouts share a fixed character block (`NarrowHead`), one line of controls and
time or turn state (`PlayStrip`), and the last roll with the dice tray. The character block carries
concentration, and a save it owes stands right under the hit points. A phone's bonus-action and reaction groups
list the prepared spells cast with one, as Spells draws them. In a fight the strip becomes the turn: the turn takes
a line of its own at full width with the round on it, and the rests leave the strip. The narrow
desktop's Actions tab opens on the attacks (D1). The root layout uses 800px for its
compact chrome. A component's own floor, such as 640px for the combat stat grid and the settings sections,
comes from the component's contents.

**A row reads, the press beside it acts — attacks, actions and spells alike.** The press on the name covers
the whole row and opens what the row does over the play screen, with the act at its foot: `SpellSheet` for a
spell, `RowSheet` for an attack, an extra attack and an action, in the words the row's menu says. The button
(`.row-press`) is the one filled thing on the row and says what will happen: a die and its
bonus or formula where the player rolls, the save's ability and DC, a spark for a spell with neither, “Use” for an
action with neither. What an action costs is never on it and not on
the row either: the rows stand in groups by cost, as on the phone, and the group's heading says it once, with the
turn strip's mark. Only a row standing alone, in Mine, says its cost in a word. Its label and popover say it in full. The Attack action's press goes to the
attacks, since an attack is made from its own row. A picker is not such a list: in the phone's standard actions, as while
preparing, the whole row is the choice.

**What a block shows is changed by one control** (`ChangeButton`): a pencil and one word on the spells, actions,
features, inventory and passive skills, its label naming the block. Where the block itself turns into the
choice (preparing), the same button says Done.

In the desktop spell column, slot cells show what is left at each level. The selected cell opens
the level's spend and restore pips. An empty pool leaves the reason on each affected spell row.
Each casting profile shows its own DC and attack with provenance. The row menu offers advantage
and disadvantage for a spell attack, combined with the character's existing effects.
The slot picker shows the total dice at each level using the cast's damage fold. A casting block
stands above the list, and the affected rows stay readable.

On the narrow desktop the character block opens its parts in place (`narrow-desktop-variants.html`):
the hit points open damage, healing and temporary hit points with exhaustion beside them (D5), the
field stands open in the block from 760px (D6), the AC opens what it is made of with the defenses
and senses (D10), and the name opens level, proficiency bonus, species, background, edition and
advancement — in the narrow window only, so the block keeps the name and the numbers (D11). The turn
fits one line from 360px: below 760px its pills drop their words
and keep their names. Each column scrolls on its own, and the page never does; `layout-widths.mjs`
fails on a document taller than the window.

The compact header's Arrange switch reveals row grips, pins, visibility controls and hidden tabs.
In Arrange, open a tab and use its visibility switch. On the narrow desktop, drag a tab's grip within
its strip or into another column. The tab's menu (Shift+F10 or the button beside its visibility
switch) also moves it. The two- and three-column layouts remember their orders separately.
Mine on the phone stays visible, and arranging
it is choosing its order. Done returns the sheet to play. A phone whose only visible tab is Mine
gives its space to the sheet. Out of Arrange a row carries no layout controls, except that a pinned
row keeps its star, so one press unpins it (P23). The wide desktop takes none of this: its grips, pins and eyes stay on its
rows (COMBAT-RAIL ▸ part 4). The switch's name says what it does next — Arrange, then Done — so it
carries no pressed state as well.

The compact character header, effects chips and play controls each form a keyboard toolbar. Tab
returns to the last control used in each toolbar, arrow keys move between controls, and text
fields keep their editing keys. The log popup starts on the scroll surface so it can be read from
the top. Tab enters the first entry's controls and Escape returns to the log button.

On the phone the play screen fills `main` to its bottom edge, and the app's top bar is tucked away
above it. It waits above the screen's edge at its own height, and pulling the sheet down from its top draws
it out of there, following the finger (`pullToReveal`), the way a chat app hides its archive: let go
past half its height it settles open, short of that it slips back — a short ease that ends the
finger's own move, so it stays with the system's animations off, where a snap would be the jump.
Open, it leaves as the tab scrolls, in step with the scroll. Tab into the bar opens it too. A hidden bar is found by few, so its links and the search also stand under
the character's name (`HeadExits`), whose arrow already says that something opens; and Settings ▸ General pins
the bar in sight (`app.playMenu`). The tab bar says each tab's name under its glyph, for the player who
never opens Settings; one who has learnt the glyphs hides the names there (`app.tabNames`). The strip's steps of time wait behind the clock (P36), the
effects stay one line with the way in pinned at its end — the count of what is out of sight beside
it keeps its room while it is zero, so the row's length never changes under the finger — and the last roll is one line on every layout
(`ROLL_LAYOUT.strip`), read left to right: what it came to hit with, on the d20's own hexagon, then what
it dealt with its type's glyph, and under each number the dice that made it. Several types stand under
one sum, each with its glyph; a big pool is named (`8d6`) rather than drawn. A volley is a column per
attack, the to-hit over the damage, so five attacks are five columns and never five rows; a natural 20
is a gold die and a natural 1 a red one saying "miss". A volley adds no total and
calls no hit — the app does not know the target's AC, and a sum would count a 3 that surely missed —
and nothing in it waits for a press, since the strip turns over with every roll. One damage type for
the whole volley is its glyph once after the dice, the numbers bare; several put a glyph on each
part, one over the other and never summed, since the DM applies a resistance per type. The columns keep
one line, which scrolls sideways under a fading edge once it is full; the dice behind each are in the
log. It offers a reroll only where something on the sheet grants one
(Savage Attacker), and never repeats an attack, which is one press on its own row. Every layout's last roll
is the whole action, every line that shares its `group`, never only the last beam. Beside it the
log's press is a scroll and the tray's is the dice, so the two are told apart at a glance. While a
concentration save is owed the head's chip says the spell is at stake. An act that put a catalog effect on — Dodge's
Dodging, Patient Defense's too — is said by the line in the effect row's own words, whole and
wrapped, with an undo that takes that act back — the Action it spent included, since the Action and
the state are one act. The head's effect chips run newest first: the line scrolls sideways, and
what an act just put on must be in sight. A standard action
that changes the sheet does so by verbs on its catalog line (`StandardAction.verbs`), which name a
content row: what Dodge gives is the row's, never the code's.

On the phone a list's rows take its whole width: a spell that needs two lines has its name and level
on the first and what it rolls under the name on the second, its resolution at the end; Mine's
resources are rows with their stepper at the end rather than chips (`ResourceChip` `row`).
Phone Skills shows the six abilities three across, the skills under their abilities with tools
last, and the resources, passives and defenses at the foot (P4). Phone Items opens on one card with
the load, attunement and the coins in one line, a cell each with the name over the number, with ›
choosing which coins stand there (P13).

On the phone, Actions folds by action, bonus action and reaction. Feature rolls and options
without a turn cost have their own group. The Standard actions row opens a sheet of the
character's visible, edition-specific actions. One selection uses the action and closes the sheet.

Phone Items groups stacks into equipped and attuned items, consumables, armor and weapons, and
gear. The row opens a detail sheet with quantity and item controls. In Add an item, the row adds
one and the minus removes one. The play strip shows the latest item-use notice and remaining count.
F6 and Shift+F6 keep focus inside an open modal.

On the phone the compendium shows one pane at a time: search and results first, the types and
filters behind one disclosure, and an opened article as the whole reader with Back to results above
it. Back to results and the browser's Back return the list with its query, scroll position and the
focused row. A type picked while reading returns to the list; on a desktop the article stays.
On every width a link followed out of an article — a linked row or a link in its head — is one
step in the history, the list keeps the type it was browsing, and "Back to <article>" stands above
the article it led to until the reader returns or opens a fresh one from the list.

- **`main` is the only scroll region, so everything above it must FIT.** Horizontal overflow at the
  document level scrolls the page sideways and drags every `position: fixed` overlay off-side with
  it. The topbar therefore stays ONE row below the threshold: the navigation slides sideways if it
  must, the search keeps its place, and every other control waits behind ⋯ (`nav.more`), named
  again there. Moving keeps the `aria-label` and never removes the control: the bug chip is the
  only entrance to the diagnostics bundle.
  At phone width the primary navigation uses icons with accessible names.
  Dismissing the phone warning focuses `main`. The skip link remains the first keyboard stop.
  The builder's name keeps its own labelled row at phone width.
- **Chrome wraps; a status strip scrolls.** A `.combat-bar` never becomes two rows (see its own note
  in `components.css`), so when it runs out of room it scrolls sideways. Settings is
  not a strip on a phone: its four sections (`settings/sections.ts`) are a list, each opens as a screen,
  and Back returns to the list. `?tab=` names a section or a panel inside one, and a panel is scrolled to.
  **Settings are searched by name, then by what the text beside them says** (`settings-search.ts`): a new setting
  gets a line there and `data-setting` on its row, which is where the result lands and what the test compares.
- **A pack is acted on where it is listed** (`InstalledPack`): its actions behind ⋯ on its row in the list of books,
  and under the row whatever waits for an answer. The panel below only adds packs and sets how they are checked.
- **A list is narrowed by `FacetMenu` and `FacetChips`** (`content/grouping.ts` ▸ `filtersFor`): any value inside
  a facet, every facet together; the menu's button says how many entries are left, and the picks stand over
  the list. The compendium's menu also holds its books (`BookSwitches`), the very switches of Settings, in
  place of a source facet: a book in the way is put aside where it is in the way. A new list of articles takes the pair, not filters of its own.
- **A state is a switch with one name** (`ItemSwitch`: equipped, attuned, worn by a form; one mark in a narrow column, the same switch): a label that swaps to the opposite action reads as the
  state to half its readers.
- **The shape says how many.** One of several is `SegmentedChoice`, several at once are checkboxes, and an
  action is a button on a line of its own, never the last segment.
- **A problem in a pack Charnik ships is not the player's to mend** (`content/problem-owner.ts`): the Settings
  badge and the health list count the player's own packs, content that did not load, and files they edited;
  the rest is behind “All problems”.
- **A grid track is `minmax(0, 1fr)`, never a bare `1fr`.** A bare one floors at the track's
  min-content, so the widest card in it sets a width the viewport may not have — which is how the
  whole build sheet ran sideways at 320px.
- **A locale is where a row stops fitting.** Ukrainian labels run wider than English, so a header
  that pairs a translated title with a `nowrap` button wraps rather than waiting for a threshold.

- **A content table scrolls inside itself.** A class feature's spell table is wider than a phone, and
  every ancestor inherits the overflow, so the renderer gives a table its own `overflow-x` scroller.

Both visual tools exercise 393px with touch and 512px, 768px and 1280px with a mouse.
`layout-widths.mjs` checks each threshold's edge — 799/800/801px with touch, 759/760px and
1023/1024px with a mouse — on a fresh load and with the window dragged across it.
`narrow.mjs` also checks 320px with touch and hit-tests phone controls.
`shot.mjs` captures the layout at each width and reports interactions whose ready selector is
unavailable. See `tooling.md` ▸ Visual regression.

## The UX pattern contract

These are conventions of *intent* — which control means "state" versus "visibility", how provenance
surfaces, how pips fill. They cannot be read out of the code and there is no test for "teal means
good", so they are pinned here and every component follows them.

1. **State on or off is a toggle `Switch`** (teal when on), never a checkbox.
2. **Visibility on the sheet is an eye icon** (`EyeToggle`, teal means shown) — a different control
   from a state switch, on purpose.
3. **Every auto-calculated value carries a provenance popover** on hover or focus, listing each
   `{source, op, amount}` contribution and the rule notes: AC, DCs, attack bonus, modifiers,
   passives, max HP, carrying capacity. A manually overridden value shows a `manual` marker instead
   of a breakdown. `use:provenance={why(value)}` (`lib/actions/provenance.ts`) is the one
   implementation, and **`title` is not it** — no browser shows a native tooltip on keyboard focus,
   so half the rule was unreachable. **The VALUE is the trigger**: the action makes it focusable and
   describes it, rather than adding an affordance to two dozen unrelated layouts to say one thing.
   The same action carries any other hover-and-focus explanation, so there is one popover on the
   sheet rather than two lookalikes — the upcast ⇡ hands it the whole slot ladder, which is why the
   popover renders one line per newline (`white-space: pre-line`). A hint on a button, a blocked
   row's reason and a resource's recharge are all this popover, and so is an icon control's NAME — beside
   the same `aria-label`, where it is not also the description, or a screen reader says it twice.
   **A hint on a CONTROL waits for the pointer to rest** (`CONTROL_HINT_DWELL_MS`, 400 ms), so a
   pointer crossing a toolbar on its way elsewhere flashes nothing; while one hint is up, or within
   `HINT_WARM_MS` (300 ms) of one closing, the next opens at once, which is what reading a row of
   icons one after another needs. Focus never waits, and a value never waits: its popover is the
   answer to pointing at it. **Pressing a CONTROL closes it**: a
   press does something, often opening a menu exactly where the popover stands. A plain value's
   stays open through a tap, because on touch a tap is the only way to open it.
   **Prose somebody wants to keep is PINNED by a press** (`{ markdown, pin: true }` — an effect's
   ⓘ): hover and focus open it like any other, and a press on the trigger keeps it through
   pointer-leave and blur, so its text can be selected and copied. It goes on the next press
   anywhere outside its own box — a press inside is a selection, never a dismissal — on a second
   press of the trigger, or on Escape. Pinned is a state only that press enters, and while one is
   pinned no other value's popover opens over it. The trigger carries `aria-expanded`.
   **The parts are what a reader adds up, not what the engine folded** (`combat/shown-trace.ts` ▸
   `shownTrace`): in fold order, a base before what adds to it; one part per carried item, by the
   trace's `origin` — Plate +3's own 18 and its +3 are "Plate +3 +21"; and neither a base a
   `set_base` replaced nor an addend of 0 is a part. The trace itself keeps all of it.
   **A scroll closes a HOVERED popover and moves a FOCUSED one**: focusing a value below the fold
   makes the browser scroll it into view, and a popover that closed on that scroll would say
   nothing to exactly the keyboard user it exists for. It follows the value until the value leaves
   the viewport.
   **A content row's PROSE is said as `{ markdown }`**, never as a string: it goes through the one
   sanitizing renderer the articles use (`content/markdown.ts`), and its plain words are what a
   screen reader is given. A string is never read as markup, whatever it contains — a spend
   option's description is prose, a breakdown is not.
   **A mark repeated on every row is NAMED, not explained** — the proficiency dot, the cast-time
   icon, a translation's status, a save's proficiency, an effect's reference-only note. A popover
   there costs one tab stop per row to say the same sentence eighteen times, so the mark carries
   an accessible name instead (`aria-label`, an `Icon`'s `label`, or `.visually-hidden` text inside
   a control whose name is its content), and its `title` stays as that same name for a pointer.
   **A token inside a surface whose keyboard is not Tab takes `use:pointerHint`** — the same popover
   on hover, with no tab stop of its own: a die face, a modifier or a damage type in a roll
   (`RollRow`), a pill in the dice tray's line (`RollerLine`). A toast is gone in seconds and a line
   is walked by a caret, so a stop per token would be a dozen Tab presses to leave. The keyboard path
   is the context-menu key or Shift+F10 (`isContextMenuKey`): on the caret it explains the token the
   caret stands after, on a focused pill that pill (`openHintFromKeyboard`), and the next key or
   press closes it. A toast has no keyboard path; its roll is the log's.
   **What a `title` may still be:** a mark's name (above) and a value's own text where the box
   truncates it (a path). Never on a control. Never an explanation — and never a
   popover on a `disabled` control, which takes neither hover nor focus (rule 10 says what to use).
4. **Any value is click-to-edit** — a manual override is available at any time, independent of
   whether auto-calculation is on.
5. **Lists are keyboard-navigable**: ↑/↓ move a highlight, **Enter is identical to a left click**,
   Home and End jump, type-ahead where it helps. This holds for the command palette, spell and attack
   lists, the roll log, the compendium, and every dropdown.
6. **Units are imperial first with metric in parentheses** — `30 ft (9 m)`.
7. **Resource, slot, and economy pips are click-to-set**: clicking a filled pip empties it and every
   pip after it; clicking an empty one fills it and every pip before it. Available on the left, spent
   on the right. An economy pill with no pips left to spend (an unconscious character's turn) shows
   one spent pip, so it keeps its height.
8. **A panel header is** a collapse chevron, the title, right-aligned actions, and a move handle.
   Panels collapse, hide, and reorder **within the two-column area only** — never a free canvas. The
   handle is in the tab order and answers the arrow keys — up/down inside the column, left/right
   across to the other one (`PanelLayout.movePanel`), with the caret put back on the handle afterwards
   because svelte-dnd-action rebuilds the column's nodes. A reorder that only a pointer can perform is
   a layout a keyboard user cannot get back out of. It is a `<span role="button">` and NOT a real
   `<button>`, which is the one place that rule is inverted: the library discards a press whose target
   carries a `value`, and every button has one, so a real button silently ate every drag. Its mark is
   a drawn `<Icon>` like every other (▸ Icons are drawn, never typed).
9. **An icon slot takes an emoji or an image.** The SRD ships no art, so the fallback is a glyph;
   homebrew and user-created entities may set an image.

10. **A capped multi-select never dead-ends.** At the cap, a click on an unpicked chip replaces the
    oldest pick instead of doing nothing: nothing on screen says "un-pick one first", so a chip that
    looks live and is not is a dead end the user has to solve by guessing. `toggleCapped`
    (`src/routes/build/draft.ts`) is the one implementation, and `SkillPicks.toggleSkill` follows it for
    the Strict class-skill cap. A chip blocked for a *different* reason — another slot already grants
    that skill, a skill carried in from a level-up — is dimmed and blocked, which is a statement
    rather than a silence. It is blocked with `aria-disabled` and its reason in the popover (rule 3),
    never `disabled`: a disabled control takes neither hover nor focus, so the reason it carries can
    never be read. The same holds for a control locked ON by a grant — a background's skill or tool
    keeps its lit look and says who granted it. The
    refusal itself belongs in the view-model, where every caller meets it (`.is-blocked` in
    `components.css` is what dimmed looks like, shared by the builder and the play sheet). The same
    rule covers a play-sheet ability whose window is shut: it stays clickable and says why, and when
    the window OPENS the sheet says that too — a greyed row nobody is told about is a feature a
    player never notices.

11. **A row's own state sits on the LEFT; a modifier on that state sits on the right.** The
    spellbook puts `EyeToggle`/`Pin` before the name and the "prepared" `Switch` after it;
    a press among them, a near miss included, never opens the row (`EntryList`);
    `SkillRows` puts the proficiency dot before the name and `×2` expertise after it. "Taken" in a
    builder picker is the row's own state, so it goes left. Gold means taken/proficient/prepared
    everywhere, so a new control reuses it rather than inventing a colour.

12. **A row that carries controls is a `<div>`, never a `<button>`.** The row's own action goes on an
    element INSIDE it — the name is the usual one — and every accessory beside it is a real
    `<button>`. Interactive content nested in a `<button>` is invalid HTML, and the browser gives the
    outer element the tab stop and swallows every inner one: that is how a spell row's prepare, pin,
    ritual-cast and cast-time controls ended up mouse-only, and how a resource-borne effect could be
    added and not removed without a mouse. A `role="button"` span with `tabindex="-1"` and a keydown
    handler is the same bug wearing a hat — the handler cannot fire on an element the keyboard cannot
    reach. Real buttons also delete the `svelte-ignore` above them and the `stopPropagation` inside
    them, since there is no outer click to stop. A searched LIST is the other shape, and it is the
    command palette's: the caret stays in the search box, `walkOptions` (`lib/util/option-walk.ts`)
    moves a highlight the box names through `aria-activedescendant`, and Enter does what a click on
    the highlighted row does — `EntryList` and both builder pickers share that one implementation.

13. **An anchored dropdown travels with its button, and is never taller than the room under it.**
    Two different jobs, and conflating them is what broke it once. The TOP is clamped when the menu
    opens, so one opened near an edge is pulled up to fit — but deliberately NOT while following a
    scroll, because clamping there would pin the menu to the top of the screen while its button
    scrolled away underneath, which is a menu pointing at nothing. The HEIGHT is capped in both
    modes: capping cannot pin anything, it only stops the menu being taller than the space beneath
    it, and it is what covers the case neither the clamp nor the resize observer sees — a reflow
    BEHIND the menu (hiding a row shortens its panel) moves the anchor while the menu's own size
    never changes. It stops shrinking at a floor of about six rows and hangs a little instead, since
    a short list you have to scroll reads worse than a slightly long one.

14. **A hide/pin/reorder trio is the same three arrays on `ui`, whichever panel grows them**, and a
    FILTER over them writes those arrays rather than layering over them — see
    [characters.md](characters.md) ▸ `ui`. A pin survives a filter.

15. **Every cursor is a SYSTEM cursor, and a drag affordance names the axis its thing travels on.**
    The machine is wearing a cursor theme, and the app has no standing to opt out of it for one
    state: a cursor Chrome draws itself is the single thing on screen that ignores the user's own
    colours, and it is spotted instantly. `default`, `pointer`, `text`, `help`, `not-allowed`,
    `move`, `ns-resize` and `ew-resize` all map to entries the scheme owns; **`grab` and `grabbing`
    do not** — Windows has no grabbing hand, so Chrome substitutes a bitmap of its own. They are
    therefore not used, and neither is `cursor: url()`: a drawn cursor is the same opt-out with extra
    steps.
    So a handle says WHERE, not HOW: `ns-resize` on a row that moves up and down its own list,
    `move` on a panel that crosses two columns, `ew-resize` on a pill that sits on a line. The clone
    that follows the pointer repeats whatever it was lifted from. There is no held state, because the
    system has no held variant to switch to. The rest of the vocabulary is just as fixed: `pointer`
    for anything that acts on a click, `default` for a row that only holds controls, `not-allowed`
    for a refusal, `help` for a figure that explains itself, `text` for what can be selected. Nothing
    else is used, and it all lives in one block in `components.css`.
    Watch for a library writing its own: `svelte-dnd-action` puts `cursor: grab` INLINE on every
    draggable item, which is both untouched by the theme and a lie wherever a handle does the
    dragging. Worse on the floating CLONE, which it builds by copying the source element's ENTIRE
    computed style onto it inline — cursor and `animation: none` included, so anything the clone is
    meant to do has to outrank an inline declaration. `!important` is the only answer to inline;
    `.row-wrap`, `.inv-row` and `#dnd-action-dragged-el` use it for exactly this and nothing else
    should need to.

16. **On a finger, a drag is TAKEN, not started — one gesture, everywhere one exists.** A row is a
    tap target first: it casts, rolls, prepares, toggles. So touch tells the two apart by TIME —
    hold still and the thing becomes yours to move — and every draggable surface in the app uses the
    same hold, the same wait and the same indicator. A list that armed differently from the list
    beside it would be two gestures to learn for one idea.
    The wait is **150ms of silence, then a ring that fills for the rest of the player's hold**, arming
    at 550ms by default. The silence
    is what keeps an ordinary tap (about 100ms) from flashing a ring on the commonest gesture in the
    app; the ring is the wait itself, closing exactly as the drag arms, so it is never decoration.
    **A finger that MOVES is scrolling**, and the attempt is dropped — the library does not
    `preventDefault` while waiting, precisely so the page still scrolls, and the ring goes at the
    same 3px of drift it gives up at. A second finger is a pinch and takes no ring either.
    The holding is `delayTouchStart` on every zone; the showing is `actions/dragMotion.ts`, which
    listens in the CAPTURE phase because the library's own handler sits on the item and stops the
    event from ever bubbling. The two halves come from one length — `touchHoldMs()` — so they cannot
    drift apart.
    **The length is the player's.** Native long-press is 500ms on both phone platforms; Android lets a
    user change it (Accessibility ▸ Touch & hold delay) and the web is given no way to read that —
    there is no API, and `pointer: coarse` says only that it is a finger. So Settings ▸ Appearance asks,
    beside Reduce motion: short 300ms and long 1500ms are Android's own, standard 550ms sits just past
    the native long-press so a hold meant for the system's menu is not taken from it
    (`util/touch-hold.ts`). It is read per touch, so a change holds from the next one. A double tap is
    not ours to time: the browser fires `dblclick` on the system's own window, which the system sets.

17. **A dragged thing has mass.** Motion here is not decoration — it is the only way a pointer
    gesture reports what it is doing to a layout. Three beats, and the library supplies only the
    middle one (its FLIP slides the rows that move):
    - **Lifted**, the block SQUASHES — it is under load. On the clone, in CSS, with the `scale`
      property rather than a `transform`, because the library owns this element's `transform`.
    - **Carried**, the gap it would drop into GROWS from nothing to meet it, so the rows below are
      moved by the gap rather than by a slot allocated before the block is anywhere near it. A hole
      that is already waiting reads as a diagram of a drag.
    - **Dropped**, the block SPREADS back out and settles. Squash and stretch: it arrives still flat
      from being carried and returns to its own shape.
    All of it lives in `actions/dragMotion.ts`, applied to the ZONE — the gap is found in the DOM by
    the marker the library puts there (`data-is-dnd-shadow-item-internal`), so no panel marks its own
    rows and a new draggable list gets the whole thing with one `use:`. Heights are MEASURED, never
    written in CSS: a feature row and an action row are different heights, and a collapse that
    changed `display` to animate a grid track would rearrange an inventory row's insides mid-drag.
    Easing is always OUT — a gesture decelerates into place, it does not accelerate away from the
    hand. And the Web Animations API is outside the reach of the global
    reduced-motion rule in `app.css`, so that action asks `motionWanted()` itself.
18. **Controls a hover reveals out of an element stand ABOVE it, never under it.** The element's
    own popover (rule 3) opens under it, and a row hung in the same place is covered by the note
    explaining its neighbour, invisible exactly while the pointer is on the element. Raising the row over the popover is not the fix: then
    each covers the other's words. The concentration and form chips' `.conc-drop` is the case;
    controls revealed IN place (a panel head's auto-calc switch, a row's pin) are not this rule.
19. **Enter in an editable field does what a press on its context's main button does.** The owed
    save's DC field rolls the save, as the concentration chip does; a pack's folder-name field
    installs or renames it; an editor's fields save it. A field inside a `<form>` gets it from the
    form's submit; anything else puts `use:submitOnEnter={main}` (`actions/submitOnEnter.ts`) on the
    PANEL, so a field added later is covered without remembering, and passes `undefined` while the
    main act is unavailable. A field that answers Enter itself (`preventDefault`) is left alone, so
    a nested builder's own Add wins over its form's Save. Not this rule: a multi-line field (Enter
    is the newline), the roller line (Enter is its completion menu, the main act is Ctrl+Enter), a
    list's search (rule 5's arrows and Enter pick a row), and a field that writes as you type with no
    main button beside it — a coin count, a theme's name, the builder's character name.
20. **One action says one toast, and only one toast is ever on screen.** Everything said in the
    same task — a roll's card and the notice the cast left, a failed save and the roll that failed
    it — is one card: the rolls, then the notices under them. The next thing said REPLACES the card
    rather than stacking under it, because a stack shows only its newest and keeps the rest
    collapsed until hovered. A notice said with `duration: Infinity` is STANDING: it rides every
    card after it until dismissed. A notice said with an `id` is said once however often it
    repeats. All of it is `#lib/toast/toast`, the only module allowed to import `svelte-sonner`
    besides the `<Toaster>` in `+layout.svelte` — the linter refuses the import anywhere else. A
    lone notice keeps the toaster's own card; a roll's card and the log stay the place a past roll
    is read again. On the phone a roll raises no card (`announceRoll`): the last-roll strip under
    the thumb is where its result lands, and a card over it would say it twice.
    **A card stands where the press that raised it was.** A pane the player works in holds the
    toaster at its head (`anchorNotices`, `#lib/toast/notice-anchor`): the builder's inspector puts
    every card under its title, at the pane's width — beside the sheet, over it and on the phone.
    While no such pane is on screen, the card keeps the toaster's own place.
    **A card never stops the list under it**: a finger drawn up or down on it and a wheel turned over
    it scroll what lies beneath (`scrollUnderToast`), and a swipe sideways puts the card away. A press
    stays the card's own, or it would cast the row that happens to lie there.
21. **A dashed border means optional capacity: something can go here.** It is neutral, not a
    required-choice warning. Empty builder slots, an optional portrait or custom class, and the
    roller's additive controls use the strong muted border token. Required choices are named in the
    builder's todo list; a conditional equipment answer uses a solid accent border. Draft status,
    explanatory tags, inherited damage types, reference-only rules notes and spent spell pips use
    solid borders: none offers room for an optional addition.
22. **The circular-arrow chip, Ctrl+R and F5 are one act, and it can break nothing.** To someone
    who is not technical the three are the same thing, so they never diverge, on any screen: each
    re-reads the disk into the live stores and says under the chip that it did. Nothing a press of
    them does may lose a state, a seat at a table or a keystroke — which is why the act is the
    refresh and not the page reload. The reload is the deliberate, deeper key (Ctrl+Shift+R,
    Ctrl+F5, Shift+F5), says so in the chip's tooltip, and still flushes pending writes first
    (`overview.md` ▸ the reload keys). The web demo is the exception the browser imposes: its
    keys are the browser's own.
23. **Nothing on screen jumps.** A control, a panel or a line of text does not change its size or
    place in one frame because something next to it changed. What has to grow or give way moves
    there — a width that widens, a row that folds its own width as it fades — and whatever can
    show texts of different lengths in one place keeps the height of the longest, so what lies
    under it never shifts. With reduce motion on the move is instant, still with no jump in
    between (`Reduce motion is one switch`).
24. **A choice explains the option you are looking at, not only the one you took.** Where a choice
    carries an explanation, pointing at an option or reaching it with the keyboard shows that
    option's explanation, and leaving shows the chosen one's again; a press chooses. A person
    compares by looking, and an explanation that changes only after the choice makes them choose
    to find out. The explanation's box holds the height of its longest text (23).

The Combat view is the reference implementation. Reuse the existing primitives (`Switch`,
`EyeToggle`, `RollButton`, `DialogShell`) — grep `surface.md` before building another one.

## The builder is a live sheet, not a form

Two panes, full-bleed, each scrolling on its own. **Left: the whole character sheet, always live** —
every block renders what the draft currently derives, every changeable thing on it opens the inspector
on that choice, and an unfilled thing renders as a neutral, grey-dashed slot saying what can go there.
The todo list, not the slot's border, says which choices are required.
**Right: the inspector** (`clamp(520px, 40vw, 880px)`), one choice at a time. Below 1100px the two
cannot sit side by side: the sheet takes the whole width and a choice takes the whole window over it.
Its first line keeps the name, the Armor Class and the hit points the choice moves, and **Sheet**, the way
back; Escape is the same way, and the focus goes back to the slot that opened it. The list keeps one side and
the article the other (`data-article-dock`, `card-placement.ts`), so two options are compared without
closing one. At rest there is no inspector, and the review bar under the sheet carries the todos. On a
phone (640px and under) one picker or one article is in view at a time; the review bar sticks to the
bottom of the screen, its todos one line that scrolls sideways, so what is owed and Create are always in
reach. Once the sheet is scrolled the bar folds with the head to one line, what is owed and Create, and a
press on what is owed opens it. After a finger's press the picker's search box does not take the focus on entry, since a
focused box throws the keyboard over the list; search is one tap away.

**The head folds to one line once the sheet scrolls under it** — the name, the level, undo and the rules —
and opens again only at the very top: two thresholds, since the height it gives back would move the sheet
across a single one.

**The table's rules are one button in the head** (`TableRules`): it says the edition and Strict or Free, and
opens a window with the edition, the enforcement and the short rest, each with what it means. **A section
can go its own way** (`character/rule-enforcement.ts`): `SectionRules`, on the section's card and in the pane
that edits it, says the rule in force there and turns green when it is not the character's. The origin,
the scores and the languages have it in their pane alone, the origin only on a level-up, where Strict holds
it. Read a rule with `isStrictIn(draft, section)`, never from `draft.strict`: that is the character's
setting, and a section may stand against it. An override is kept when the character's setting comes to
match it, and goes when its own switch is pressed back.

**"Walk me through it" is a second way into the same builder**, offered in the resting inspector and in
the review bar while anything is owed. It walks the inspector through the draft's todos one target at a
time (`guide.svelte.ts`), so every step is the ordinary picker with its article and its diff, and a
level-up walks the level's own todos with the sheet still on the left. **The walk is always the same eight
chapters** (`GUIDE_CHAPTERS`): species, background, class, abilities, skills, spells, equipment, name. A
todo a pick raises (a species that owes a lineage) is a step inside its chapter, so the count a player saw
first is the count they finish on. The pane's first line is the walk's: the chapter's number and name, the
step within it, and eight bars. A bar's colour says here, done or owed; a chapter with nothing in it is
dashed (`closedChapter`: it waits for a class, or this character has nothing to choose there), and Back
and Next pass it. Hovering or focusing a bar opens a card with the chapter's name, its state, what it owes and
**Open**; a press on the bar opens the chapter, except a finger's first press, which only shows the card.
The walk's line stands in place of the pane's title, which stays for a screen reader, and over the two long
lists, spells and items, in place of the sentence under the title too.
**Next waits for the step's answer**: until there is one it is muted and says what is missing in the todo's
own words, with how many are left, under it a line that the choice can be changed later, and pressing it shows
how to take an option; it is not disabled, since the press does something.
Skip for now is the way past. Closing the inspector ends the walk, and a step that was done and is owed again
is said in a notice. The last chapter is the walk's own: the name, what is still owed, and Create; for a character that
has its name it is called Save. While
the walk is on, the sheet scrolls to the place the step is about (`show-inspected.svelte.ts`) and lights
it: a place marks itself with `data-inspected`. A spell step opens the one section it asks from. Point buy
and the standard array are one scores step, whichever method is on.

**Nothing is picked blind, and that is the whole point of the page.** An option shows the reused
`WikiDetail` — one article renderer, never a builder-only summary — plus **what taking it would do to
the sheet**, computed by applying the candidate to a trial draft and diffing the two derived sheets
(`BuildVM.previewSheet` → `diffSheets`). That runs the real pipeline, so it builds a whole second
`BuildVM` per preview: call it for the ONE option a player is reading, never per row. The cost buys a
`$derived` that stays pure, which this doc requires above.

**Taking has no confirm step, and it is not the same click as reading.** The toggle on a row takes and
untakes; the row body opens the article, which repeats the take where the eyes already are. A one-of
pick replaces another option; taking its current option again clears it. The article's action reads
`Clear` once taken, and the pane footer offers the same way out. This includes the first class:
clearing its choice keeps an empty class row. In Strict level-up a settled choice stays `Taken`,
focusable and `aria-disabled`, with the existing Strict explanation on hover or focus. Free, on the
section or on the character, removes that lock, as it does for the other builder controls. Strict narrows what a list offers, never what the draft
holds: a spell taken in Free that Strict would not offer stays listed, in its own open section at
the top ("Picked outside the rules"), one press from being let go.

**The whole draft has undo** — Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y plus a pair of header buttons, because a
shortcut is not a way in for someone who never learns it. A step is a snapshot of `DraftState`
(`draft-history.svelte.ts`) taken on the autosave's debounce, so a name being typed is one thing to
take back rather than one per keystroke. Nothing there knows what a class is, which is why a new field
on the draft is undoable the moment it exists — and it is what makes the fast gestures safe to offer.

**Level-up reuses this page** (`?levelup=<slug>`), and opens as the walk, on the one question it is for: the
inspector asks which class gains the new level (`level-up-pick.svelte.ts`, `LevelUpPane`), a blocking
todo until a class has it, so Save waits on the answer and nothing is chosen for the player. One line
per class says its next level and what that level is named for; a press gives the level, moving it
from the class that had it, and the line opens on what the level brought, each feature a collapsed
article that a press reads in full. A level that owes a pick of its own — a feat slot, a subclass —
moves the inspector straight to it. The sheet marks what the level brought with a green badge and
"new"; red stays the subclass's. A new class takes the level back and opens its class picker.
A character may be built at ANY starting level:
every subclass and every ASI/feat slot the chosen levels opened is its own todo line, and the
class-features list shows every level up to this one plus a three-level look-ahead. A species that
grants a feat by choice (`species.feat_choice`) adds one more line and one more slot, under the
reserved `species` key — a slot that offers feats and NOT an ability improvement, because the
improvement is what a level offers and a species grant spent on one would be a grant the species never
made. A class feature that grants one (`class_feature.feat_choice`, a 2024 Fighting Style) does the
same under `<rowId>:<feature id>`, named for the feature. Jumping straight
to level 8 cannot silently skip three choices. A todo is `required` or a nudge: `blocking` gates
Create, and the nudges — the starting equipment and the items it still asks for — sit under their own
heading in the resting inspector, quieter, because a table that buys its kit with gold has nothing
left to do. `blocking` gates Create; leaving is not intercepted, for a new build or an edit,
because the draft autosaves and waits — on the roster, and for an edit on the play screen too
(`characters.md`).

**Starting equipment is a pane of cards** (`StartingEquipmentPane`, `starting-kit-picks.svelte.ts`),
opened from the Equipment card or its nudge, while creating only: a row of cards per line the book
prints, one card per alternative, each listing what it holds. The first press takes the kit — every
other line on its first card the rules allow, a default the player sees — and a press on another card
swaps that line's rows and no other (`starting-kit.ts` remembers each row by the part that put it
there). The rows arrive ready for use, as a character starts play: weapons in hand, armour and a
shield worn into a slot nothing else fills — a second suit is carried. A pick ("a martial weapon") is
asked on the card with the item popover the Add list uses.
"Put it back" removes exactly what the kit added, and a different starting class or background drops
its kit the same way. The coins are not rows: they go into `play.currency` when the character is
created.

**One shared inspector shell** (title, blurb, footer) with a body component per target — a feat slot
and an ability allocator are not the same question. `/dev/inspector` renders every target at once, so
a regression in one is visible at a glance.

Two derived read-outs earn their place by re-presenting numbers the sheet already computed, changing
no mechanic: the **social bars** (Sway, Read the room, Lore — each the best passive among its skills,
scaled 5…30, `lib/build/social.ts`), whose hover carries the winning skill's provenance; and
**story**, free prose in `build.notes`, one bullet per line, for the GM.

**Prose on the sheet is markdown-stripped** (`rowText`): a two-line clamp is not an article, and
`_Origin Feat_` reading as literal underscores is worse than losing the emphasis. The full article,
markdown intact, is one click away in the inspector.

## Choosing one row out of many — the picker contract

Every "pick a content row" surface in the builder follows this. The research behind each rule, with
screenshots of how other TTRPG tools and non-game apps solve it, is in
`design-preview/inspector-picker-research.md`; `design-preview/inspector-scroll-variants.html`
renders the variants it weighs, of which V6 and V9 are the two this contract describes.

It lives in `src/routes/build/`. `OptionGrid` is the small pickers, `SectionedPicker` the big two;
both open a `PickerCard` on click, and `SectionedPicker` a `PickerPeek` on hover. The card carries
the shared `LangSwitcher`, because it is where a player reads an article while choosing; the peek
does not, because it is gone before a press could land on one. `PickerSearch` is
the search row they share, `option-walk.ts` the keyboard walk, `picker-reading.svelte.ts` the state
behind both — which option the card is up for, and where the arrow keys go — and `card-placement.ts`
where a card lands. `InspectorGrid` is every `pick` target's body, so the diff's own rule (what it
WOULD do while you read, what it DID once you clicked) is stated once; a feat slot passes its
sub-choices in as `extra` rather than rebuilding the grid. `LanguagesPane` is the same search row and
the same walk over a multi-select chip list: Strict refuses a pick past what the rules leave to choose
and says so, Free takes any number and can drop a language the rules give (`droppedLanguages`, which
Strict ignores). `ToolsPane` is a pane of its own, opened by its own button. `MasteriesPane` is a
`SectionedPicker` with a section per mastery property, whose `note` is the property's text. The pane itself is not a scroll container; which element
is depends on the target, and `Inspector.bodyScrolls` decides.

**The caret stays in the search box** — and gets there on its own. `PickerSearch` focuses itself when
a picker opens, and `Inspector` hands focus back to whatever opened it when the pane closes: the pane
is the last column in the DOM, so without those two the walk this whole contract describes was 89 Tab
stops away from the card that started it. An option is a real button, so it can be tabbed to — and a
walk started from there hands focus back to the search box rather than leaving a ring on one option
while Enter takes another. That is why the search box is a `searchbox` naming the highlight through
`aria-activedescendant`: with focus that never moves, it is the only thing a screen reader has to go
on. Enter is the search box's to interpret; on a focused option the browser's own Enter is right —
which is why `fromOptions` drops `onenter` before delegating, rather than merely not supplying one.

**Not a `combobox`, and the big list is not a `listbox`.** APG's combobox is single-select with
selection following focus; these walks are multi-select and deliberately commit nothing, so the role
promised a behaviour the pickers refuse to have. `CommandPalette` is the one place the
combobox/listbox pair is right — single-select, selection follows the highlight, a transient popup —
which is why it keeps both while the builder's pickers do not.

`SectionedPicker` is a one-column **`grid`**: a row there carries two independent controls (take, and
read), `option` is Children-Presentational, so a take toggle inside one flattens to text an AT user
cannot reach — `listbox` structurally cannot express rule 6. A section header is a `row` carrying
`aria-expanded` around one `gridcell`; an option is a `row[aria-selected]` around one `gridcell`
holding both buttons, and that **gridcell is what `aria-activedescendant` names** (NVDA leaves forms
mode when it names anything else in a grid, nvaccess/nvda#16414). One column, so there is no
Left/Right walk to define and nothing to mirror in RTL. Its tab stops **rove**: the highlighted row
holds them, the first row when nothing is highlighted, so an open spell list is two stops rather than
1316. Section headers keep their own — the jump rail only ever expands, so a header that cannot be
reached is a section that cannot be collapsed.

`OptionGrid` stays a single-select `listbox` (its one taken row is its `aria-selected` one) and
`LanguagesPane` a multi-select one that says `aria-multiselectable`.

`PickerCard` is also what the **sheet's** clamped prose opens — a class feature is two lines and an
ellipsis on `SheetClasses`, and two lines with no way past them is the same defect as picking blind.
Anything that clamps a content row's text owes a click that shows the rest.

1. **The pane is never a scroll container around another scroll container.** A wheel goes to the
   innermost scrollable ancestor under the pointer, so two nested scroll surfaces in one column make
   "scroll the pane" unreachable wherever the list happens to be. The pane is a fixed-height grid;
   exactly one region inside it scrolls. (Baymard names this failure mode *scroll hijacking*; the
   compendium already avoids it with `overflow:hidden` + `min-height:0` panes.)
2. **No magic list heights.** Height comes from the layout: the grid shrinks before it scrolls, the
   sectioned list takes what is left. A `max-height` in px is rule 1 in another disguise.
   **What stands over a long list is one line each.** The list is what the rest of the pane leaves it,
   so every row above it is spells a player cannot see: the counters are one line, a switch over the
   list shares the search's line (`SectionedPicker` `beside`) and wraps only where the two do not fit,
   and the filters are one line that scrolls sideways. At 1536×790, inside the walk, a new Wizard sees
   nine spells. Measure it there, since the walk's two lines make that the tightest case.
3. **Six of the eight pickers have no big-list problem** — background 5, subclass ~4, species 18,
   feat 18, class 24, language 35 rows across both editions. They render as a **grid**, not a list,
   and have no scroll at all. Only spells (658) and items (773) need more.
4. **For the big two, the level (or category) is STRUCTURE, not a filter.** Collapsible sticky
   sections, all headers always visible with their counts, everything collapsed by default. A filter
   that hides the rest reads as being cut off from the list; a section does not. School /
   concentration / ritual stay real filter chips — those genuinely narrow.
5. **A collapsed section must never hide a search match** — typing expands everything with a hit.
6. **Being read and being taken never look alike.** A white outline is the option whose article is open;
   the accent red with a ✓ and the word “chosen” is the one the character has. Hover is neutral.
   **Reading and taking are separate controls.** The row body opens the article; the left-hand
   toggle takes it. A click that both reads and commits means you cannot read before you commit.
   A **double-click** takes the entry outright, in the grid and in the list alike — the same gesture
   everywhere, under the hand that is already on the row. In the list it is a shortcut to the toggle
   beside it; in the grid it skips the diff, which is the one thing that pane exists to show, and
   that is a deliberate trade: it is for someone who already knows what they want, and Ctrl+Z is the
   way back. The teaser announces it, because a shortcut nobody is told about is not one.
   Either way a take closes the article and lands back on the list: a card left open over a choice
   already made says nothing new, and on a phone it covers the list and the walk's Next.
   A take carries the row's own button to whoever hears it, and a question about the row (which weapon,
   which +N) opens beside that button. The pressed control will not do: the card's Take is gone with
   its card, and a surface anchored to a removed element opens at the window's corner.
7. **Two tiers of reading**: hover/focus shows a compact teaser card (meta line + a clamped few
   lines, `pointer-events: none` so it needs no hover-bridge and can never be the thing you try to
   scroll); click opens the full popover. Baldur's Gate 3 is the reference for both.
8. **Cards escape the column**, so they spill over the sheet and cost the pane no height. They are
   `position: fixed`, which is what gets them out of the pane's `overflow: hidden` with no portal.
   Anchor them **horizontally to the picker container**, never to the clicked entry — in a grid the
   clicked cell's left edge is not the picker's, so anchoring to it covers the entries to its left
   and the take toggles with them. A card that would land off-screen flips to the other side of the
   picker. Below ~1100px there is no sheet to spill over: the builder's inspector keeps a place beside
   its list and the card fills it, and a pane that reads articles says so with `readsArticles`.
9. **Any click outside a card closes it**, in the capture phase, plus Escape. A click inside the
   PICKER is explicitly not "outside": the picker's own handler then reads it as "open that one
   instead", or on the entry already open as "close", so swapping and toggling need no special case.

Two traps that only a driven browser catches:

- **`hidden` loses to an author `display`.** `.popover { display: flex }` beats the UA's
  `[hidden] { display: none }`, so the element never hides and nothing about it looks wrong in a
  screenshot. Hide with `{#if}`, as the cards do, or say `[hidden] { display: none }` yourself.
- **Never scroll a section into view with `offsetTop` arithmetic.** `offsetTop` is measured from
  each element's own `offsetParent`; `h.offsetTop - list.offsetTop` only cancels while both resolve
  to the same ancestor, and one `position: relative` wrapper between them breaks it silently. Use
  live `getBoundingClientRect()` deltas, and snap the first section to a true `0` — the list's
  padding plus the header's margin otherwise leave a few px you can still scroll up past.

**Spells use one picker across every caster profile.** Profile counter buttons choose the destination
above one shared search, school/concentration/ritual filters, level rail and list. Switching profiles
changes that list's accessible pool and taken state without creating another scroll region; the
search stays shared. Every profile keeps its own cantrip and prepared/known counters. Feat profiles
also name their chosen class list and casting ability so repeatable instances remain distinguishable.
Class spell attribution follows the core; a feat's choices are stored under its own instance key in
`slotFeatSpells.spells` and `build.featSpells.spells`, independently of class picks in `build.spells`.
Untaking one profile's spell does not untake another profile's copy. A changed feat list clears that
instance's spell choices; changing only the casting ability preserves them.

A legacy feat answer with no owned spell refs stays unspecified on hydrate and save: no inference
from the flat spell list, and no implicit empty selection. The spell pane explains that gap using
the derive's localized ownership warning. Explicitly selecting a spell initializes that profile's
own list; the legacy flat spell refs and their preparation flags remain untouched.

Caps are per profile, not per spell level: `cantripCap` + `preparedCap`
(`src/lib/build/derive.ts`). A per-level "2/3" counter is invented game data and must never be rendered.

## Every interactive element says so

Give every clickable thing a visible affordance: `cursor: pointer`, a hover state, and a visible
`:focus-visible` ring. Users cannot discover or confidently hit a target that gives no feedback,
especially a tiny one.

The builder's ability-score tiles carry a visible pencil beside the score before hover; their
expanded state names the open allocator. Inside it, standard-array values use bordered native
selects and other methods use the shared plus/minus stepper, including an inset keyboard focus ring.

Make the hover halo contrast with the row-hover background — a same-coloured halo blends away
invisibly. Enlarge small hit areas with a transparent `::before` inset.

## Shared controls and dialogs

A control that appears in more than one place is **one shared component**, not re-inlined per site.
Copies drift. The language switch is `LangSwitcher.svelte`, used by the topbar and by dialogs alike.

**What is true of a character's body is one strip, `DefenseStrip`**, mounted by the play sheet and by
the builder's card alike — a statement the builder shows is one the player still has in front of them
during the fight it is for. **Whose die it is decides where a statement stands**: a zone at the head
holds being hit — the Armor Class, its case bonuses (`QualifiedDefense` with target `ac`) and what an
attacker rolls at you (`IncomingAttack`, which has no target at all) — and the rows under a divider
hold the rest: damage you take, conditions, each other qualified target (`Your saves`), senses. A
sense is said here and nowhere else: the Effects panel lists no tag for it. A
host that prints the AC beside the strip — the play sheet's tile, the narrow AC popover — passes
`showArmorClass={false}`.

**Every statement reads case first, effect after** — "Against spells advantage", "Fire resistant" — so
two statements sharing an effect open with what tells them apart; the case's first letter is raised by
CSS, whatever word the locale put first. **A circled plus or minus says good or bad news for this
character, and colour only repeats it.** Advantage and disadvantage stay the game's words and never a
shape: on a die somebody else rolls, the word and the news point opposite ways, and the sign is what
the eye reads. A sense is neither and wears no sign. Nothing is a chip — a statement is text whose
source opens on hover and focus through `provenance`. Below 560px of its own box (a container query,
because the builder's card is narrow on a wide screen) each label goes above its statements and the
AC above its zone; the host owns that box and its heading.

**Every full-screen dialog, modal, or banner carries `LangSwitcher` in its top-right corner. No
exceptions.** It can appear before the user has reached the topbar switch, or while covering it, so
it may be the only text on screen — someone who cannot read the current locale must still be able to
change it. A backdrop is also a DISMISS target, so while a dialog is open reaching for the topbar's
switcher cancels the question. `DialogShell` bakes it in (`.dialog-lang-corner`); a bespoke
full-screen component adds it by hand, and `components/dialog-lang-switcher.test.ts` holds the line —
five dialogs built from the house template missed this clause equally, which is what a rule enforced
only by memory costs.

The **house dialog shape**, which every dialog the app raises is built on (`DialogShell`; the
variants it was picked from are `design-preview/service-dialogs-all.html`): a centred modal on a dim
backdrop, whose head is **words only** — no badge, no accent line, no rule under it. What is
happening is said small (`ask`); the thing the person must recognise is said large (`title`) — a
character, a table, a theme — or the event itself where the event is the news ("Data moved. The old
folder stayed"); what it concerns sits under it (`sub`, a path smaller still); what follows from the
answer is a paragraph (`subtitle`). A dialog with something to compare shows it side by side —
the two versions of one character, the two folders file by file, an orphaned draft beside the row it
might belong to, differences picked out. **The footer puts no on one edge and the answer on the
other**: what declines, defers or skips at the start, a `.dialog-spacer`, the answer at the end, so
the two are never mistaken for each other; "don't ask again" is a link, not a third button. In a
dialog the answer is the light `.btn.primary`; **crimson stands only where something will be gone
for good**, as a framed `.btn.danger`. Share the shell rather than re-building a head per dialog.

**The shell is for a QUESTION the app is asking** — a confirm, a collision, a review it wants
settled before anything else happens. A working surface the user reached for on purpose is not one,
and wearing the shell hands it the whole apparatus of an alert: a flag badge over an ordinary verb, a
subtitle explaining itself to somebody who already knows why they opened it, and no visible way out.
That is its own surface, sharing the picker but not the chrome.

**A step inside a panel is a POPOVER on the control that opened it** — adding an item from the
inventory panel (`AddItemPopover`), an effect's duration menu. No backdrop and nothing dimmed: the
sheet stays readable around it, a press anywhere else closes it, the control that opened it closes
it again, and Escape closes one thing per press — the picker's card first, then the surface. The
keyboard starts inside and goes back to the control. Placement is one action, `anchored`
(`lib/actions`): below the control with right edges aligned, above it when there is no room below,
and travelling with the control while the page scrolls, on the side it opened on. A scroll inside
the surface — its own list, a rail of chips — moves nothing. A floating part that lives in the body
— a picker's card — is named to it as a companion, so a press there is not a press outside.
A finger's press outside is spent on closing (`spendDismissingPress`): the row under the finger
does not also cast or roll — every popover, menu, the roll tray, the hit points' choices and the
compendium's dropdowns (`detailsMenu`) alike; a dialog's backdrop takes the press itself. A mouse
click passes through, as on any desktop.
**The focus never falls to the page.** A control that takes itself off the page — a deleted row's ✕,
a pane a mode switch redraws — would leave the keyboard on `<body>`, so `keepFocusOnPage` (installed
once by the layout) moves it to the first control of the nearest region still standing. It watches
the document for the removal, since WebKit fires no `focusout` for one, and sends that event itself
where the engine was silent. A surface
that knows a better place says so itself first: a menu hands it back to its trigger, a hit to 0 puts
it on Death save (`rescueFocus`), a page the palette opens starts at `main`.
On the phone there is no room beside the control, so the same picker opens as a bottom sheet.
**A picker mounted outside the builder brings the builder's stylesheet and its scope with it**
(`import '#lib/styles/build.css'` and `build-page` on the surface): the round ✓ that takes a row
and the picker's scrollbars are styled there, under that scope, and without both the picker is
drawn with the browser's own buttons. A rail that overflows sideways takes `wheelSideways`
(`lib/actions`), so a mouse wheel moves it; a turn past the rail's end goes on to the page. Not being
full-screen, a popover carries no `LangSwitcher`: the topbar's is still in reach.

## The hit-point block

`routes/combat/blocks/HpPanel/`. Two faces of ONE height — 117px, and 157px where the block is
narrow — because the first rule it answers to is that its height never jumps: nothing appears inside
it, no banner and no extra row. The concentration save a hit owes therefore stands UNDER the block
(`OwedSave`), on every layout: the spell and the damage, the DC the player may overrule, the roll,
the way to wave it off, and "one hit" when two are owed. On the phone it stays under the head
however far the tab has scrolled. 0 hit points is a face rather than a row added under the bar.

**The rules a change to it is checked against**, each learned from a drawn variant that broke it:
room is scarce — no empty cell, no inflated button, no number said twice; damage types and healing
never stand together, since a type beside a Heal reads as a kind of heal; red is the damage press
and nothing else; one hit is one type and one press; no act costs more than a press, a number and
Enter; a word in a press never widens it — the presses share the row equally and a long word is cut;
a damage type is its `DamageIcon` and its mark (`∅` immune, `½` resistant, `×2` vulnerable), never a
word, with the name and what the type would take in the provenance popover; height is spent before
width; temporary hit points do not blur with healing; the hit's type reaches the roll log.

**First what happened, then how much, in the same place** (`HpActs`). At rest the block has three
presses: Damage, Heal, Temp HP. One of them turns that row into its own line with the caret in the
number, and saying it, Escape or the ✕ turns the row back with the focus on the press it came from.
Only the hit's line asks for a type. In the narrow head's line the three are their signs alone. Under
a finger a press opens the number pad drawn for that act (`HpPad` ▸ act); the phone's head opens the
pad with all three acts on it, one press fewer.

**The hit is said as the dice tray says a damage line** (`HitLine`): one field holding the amount
and then the type that owns it — amount, type, press, the order a table says "12 fire" in, and one
pass for a pointer. The type is the tray's own pill and opens the tray's two-column menu, in one
order on every sheet with a defended type marked where it stands, or is typed without leaving the field (`12 f ↵`) and found by the
tray's own matcher, in whatever language it is typed (`hit-line.ts` over `roller-vocabulary`). The
pill and the menu rows are the tray's classes, shared in `components.css`; ←/→ in the menu cross
its two columns, and the whole box of the amount takes the press that focuses it. The minus says a number
only when a defense changed it, and its width is reserved so saying it moves nothing. The line is
one width whatever the sheet defends; a defended type costs two presses here, or two keys. Two
other ways of saying a hit were drawn and stand as mocks, not built: the defended types as glyph
chips before the amount, and a type joined to a factor `∅ ½ 1 ×2` the player may overrule. They are in
`design-preview/damage-type-under-temp.html`, with the pencil's other placements and the fields
at 0 hit points that were not built; every motion runs live in
`design-preview/death-saves-motion.html`.

At 0 hit points, and Stabilized, healing and temporary hit points are one green control and one
popover: one number, Heal on Enter, Temp HP beside it.

**At 0 hit points the whole block is the fight** (`HpDown`). Rescue pulls from one edge and death
from the other at the colours' full strength, each ground a third further per save; a save is a
glyph — wings under a halo, the skull necrotic damage wears — and each is also pressed by hand,
which is how a critical's second failure is said. There is no amount and no minus: a hit taken
while down is a failure pressed. The death-save controls fade in when the fight face appears with
motion enabled, including when both grounds are empty. Under a right-to-left locale the grounds
turn over whole.

**A ground is a window, not a fill** (`DownSide`). Each side's scene is laid out once, in pixels
from the block's edge, and the ground is moved over it by `transform` while the scene inside is
moved back by the opposite one — so a wider ground uncovers more flames or more shafts of light and
nothing stretches. What travels with the front rides a third layer. Death's side is rescue's side
mirrored, so a motion is written one way. What loops is `transform` and `opacity` and nothing else,
with one exception that says so in the list: Liquid keeps the filter that fuses it. That is why the
page's main thread stays idle under every motion; what a motion costs is the drawing, where
Liquid and Rays & Hellfire are the dearest, and `DEAR_MOTIONS` is the list of the ones marked
`heavy`.

**The third save ends it on one face, whatever motion led there.** The side that won crosses the
block as the other gives its ground up, still moving as itself, and only then does the word stand: `Stabilized` on rescue's own
ground, `Dead` in `--color-death-text` on a block gone `--color-death`. A death the track did not
cause — massive damage, exhaustion — is crossed the same way, from death's edge, before the verdict.
Under `Dead` stand the cause and `I was revived`, since healing does not raise the dead; under
`Stabilized`, the healing control. Once the verdict stands on black the motion under it is let go.
A character already dead when the sheet opens is shown dead, with nothing played.

**A dead character's sheet cannot act.** While `play.death` stands (`combat.dead`), every press that
would use something — an ability, a spell, an attack, a resource, a check or a save, the dice tray's
roll — is dimmed and `inert` (`.stilled`, `components.css`). It is one switch where the surfaces
are made — `PanelCard`, `MinePanel`'s runs, `Abilities`, the combat strip, the tray — not a check in
each control. What stays live: the inventory, since a body's belongings are still handed out; the
conditions and effects on it, which are facts, the Exhaustion level a revival reads among them; the
notes and story; the head, where `I was revived` is the way back.

**Nothing is raised over the block while it is the thing to watch.** A death save is recorded
without its card (`PlayLogLine.quiet` → `RollJournal.logRoll`): it is still the last roll in the
strip and a row in the log, but the card would land on the block that is lighting the save. For the
same reason dying, stabilising, a natural 1 or 20 and a revival raise no notice — each stood in for
a block that could not say it.

**A death save's number stands on the press that threw it**, on the d20's own hexagon (`D20Face`, the
last roll's): teal from 10 up, red under it, gold on a natural 20. It replaces the die sign in the same
room, so the press keeps its size, and under a verdict it moves to the corner across from the take-back
arrow. It says the LAST save alone, and only while the track stands where that roll left it
(`HitPoints.lastDeathSave`); the ones before are in the log.

**A concentration save is answered where it was asked.** `OwedSave` turns into the same hexagon, the spell
and whether it holds, in the question's own height, and goes after a moment; with another save owed the
next question takes the line at once and carries the number at its start. So the roll raises no card and a
held save no notice; a lost one keeps its notice, since the spell is gone after the line is. The hexagon
tumbles in (`lands`) only for a save that decides something; the last roll's stays still, because it turns
over all fight long.

**Getting back up is played too, as a wipe.** A natural 20, a heal and a revival are one way back.
The face the character just left — the fight, `Stabilized`, `Dead` on black — is wiped away from
rescue's edge, and the block on its feet is what the wipe uncovers. Two things make it seamless,
and both were learned by getting them wrong. **It is the SAME face**, not a copy drawn over: the
wipe's wrappers stand around the 0 hit points face for as long as it is on screen and the wipe is
put ON them, so the motion that was playing is the motion that leaves, its animations still
running where they were. That is also why the rise is DERIVED from the character rather than set
in an effect — set a tick later, the face is taken down and put back for a frame between. And
**the face is held as it stood** (`DownShown`, the override the pencil's preview draws from):
the character has already changed, and drawn from the live state the face under the wipe would be
the fight as it was before the ending, with the verdict gone. What leads the wipe is a slit onto
rescue's own ground, moving as the chosen motion. Reduced, the face simply changes.

**The player picks the motion** — `ui.downMotion`, eight members with `none` among them — from a
pencil: a tab on the block's own side, outside its frame, there while the pointer or the focus is on
the block and always where there is no pointer to rest. Its list never covers the block: it opens
past the tab, or under the block when the window has no room beside it, and while it is open the
block shows its 0 hit points face playing what is picked, at one success against two failures. `No
animation` stills the light at two failures as well.

**A narrow block lays itself out** by its own container query, not the window's: the number, the
bar, then the row of acts, every press 44px, the pencil inside by the label. At 0 hit points it is two
storeys: the six saves with the number between them, then the roll with its words across the block
and healing as a plus — in one storey the saves and the presses ran together. The grounds follow the
saves' share of the line (`--side-share`). The block is a query container and so has no width of its own to insist on; its
`min-width` is what makes the block beside it wrap under rather than squeeze it.

**On the narrow layouts' head, 0 hit points puts the block itself in the head** (`HpPanel
fingered`, the phone mock's Z3): smaller, the Death save with its words between the saves, and the way
back under it at a finger's size — Heal · Temp HP, or I was revived under Dead, since healing does
not raise the dead — sharing its line with AC, initiative and speed. Every target inside is as
large as what it is drawn on: each save fills its share of its ground, and the arrow that takes the
last save back fills the block's corner, 44px. The hit points' popover closes at 0, since the head
is the block, so exhaustion is stepped from its own chip, which stands at 0 even at level 0. The
phone's last-roll line says which concentration the act took ("Concentration ended — Hex") ahead
of the act itself: all the head shows of it is a chip gone, and the player has to know what to
stop describing.

## Preparing is a mode of the play list

At play the Spells panel shows what can be cast as things stand (`atHand`): cantrips, what is prepared,
rituals the character may cast, and pinned spells. A row's mark only says that it is prepared, so a hand on
the list in a fight changes nothing. **Change** beside the count turns the list to choosing: every spell
with a mark to tick, the whole row the target, no row casting; **Done**, or leaving the panel, ends it. The
limit is the spellbook's (`canTogglePreparedFor`): a cantrip never counts against it, whatever its entry
says, a refusal always says why, and the second press of a double one is ignored. A character with nothing prepared sees every spell.

## Text size is one multiplier

The player's text size (`app.textSize`, Settings ▸ Appearance: standard, large, larger) is written on
the root as `data-text-size` — by `static/theme-first-paint.js` before the first paint and by the
root layout after — and `tokens.css` turns it into `--text-scale`, which every `--font-size-*`
token is multiplied by. Spacing stays, so a layout keeps its widths and the header's navigation slides
sideways rather than pushing the page. Under a mouse only the type grows. Under a finger the two larger
steps also draw every control at `--size-touch`, and at the standard step the two smallest sizes are a
pixel larger than a mouse's, while a control of the phone's play screen is pressed in the 44px around it
and drawn at its own height (`components.css`). The system's own text size reaches a phone's page
(`app.html` ▸ text-scale) and multiplies with the step.

## Reduce motion is one switch

Whether anything moves by itself is ONE answer, written on the root element as `data-motion` by the
root layout from `motion.reduced` (`stores/motion.svelte.ts`). It weighs the app's own setting — `app.reduceMotion`: follow the
system, on, or off, on Settings ▸ Appearance — against the system's `prefers-reduced-motion`, and every
rule and every script asks the attribute: the global rule in `app.css`, a component's own
`:global(:root[data-motion='reduced'])`, and `motionWanted()` for what CSS cannot reach. A stylesheet
reading the media query beside a script reading the setting is two switches that can disagree; the
media query survives in `app.css` only for the moment before the attribute is written.

A choice of animation that belongs to a CHARACTER — what its hit-point block plays at 0 hit points,
`ui.downMotion` — sits under that switch and is not changed by it: reduced, the block plays nothing
and the choice is kept.

**A change of height never jumps.** Whatever grows or shrinks the layout — a band that appears, a
line that leaves, a block that changes form — eases into its new height, entering from the edge it
grows from (ease-out, bottom-up for anything that rises from the foot of the screen), so the rows
around it slide instead of skipping under the pointer. The motion is quick — long enough to read as
a slide, never long enough to wait on. Reduced, the change is immediate. An entrance that moves a
height takes `use:playFromStart`: its clock starts with the frame that mounts the block, and a slow
first frame would otherwise eat the motion before any of it is drawn.

## Icons are drawn, never typed

A character that is **text** stays text: `−`, `≥`, `∞`, `×`, an arrow inside a sentence. A character
standing in for an **icon** is drawn — `<Icon name="…" size={13} />`
(`src/lib/components/Icon.svelte`, Lucide paths bundled locally, keys spelled the way Lucide spells
them), or plain CSS geometry when the shape is trivial. No emoji as an icon, no icon font. One
exception worth naming: a −/+ pair goes together, because half-drawn and half-typed reads worse than
either choice made consistently.

A font glyph doing an icon's job fails three ways, all worse as the display shrinks: **rasterisation**
(a small filled glyph with no vertical stem has nothing to hint against, so `◆` renders as a blob),
**font fallback** (a glyph the app's fonts lack is substituted at another font's metrics, which is why
`⇈` drew its two arrows at different heights), and **presentation drift** (`⚠`, `☀`, `✦` render as
colour emoji on one platform and monochrome on another, so the same build is not the same UI).

Three icons stay hand-drawn because no set has them: `DamageIcon` (the thirteen damage types),
`DiceIcon` (a d20 with a d4) and `EyeIcon` (the open/closed pair). **Each carries
`class="hand-drawn"`**, which is what the global rule in `components.css` matches alongside
`svg.lucide`: a drawn glyph needs the same `flex: none` and the same hair below the baseline, and one
that misses it sits ON the baseline and floats above the label beside it.

**An icon-only control names itself** — an SVG has no accessible name of its own, so pass `label` (which becomes `aria-label` plus `role="img"`). Beside a text label, leave
`label` unset or a screen reader reads it twice.

**The app's own mark is one SVG**, `src/lib/assets/favicon.svg`: a crimson miniature on a gold base
holding a gold sword, every end of the sword square or pointed, and its hilt one shape. The tab
uses it as it is; `pnpm tauri icon src/lib/assets/favicon.svg` renders the desktop set in
`src-tauri/icons/` from it, keeping only the files `tauri.conf.json` names and the store logos beside
them; with `-o static/icons -p 192,512` it renders the two sizes the web manifest names. The picks
and what was turned down are `design-preview/archive/favicon-variants.html`.

**An icon never lives in a string** — not in an i18n catalog, where a translator would carry or drop
the app's iconography, and not in a status or kind map. Map to an `IconName` and render it.

## Strings live in the catalogs, and so do the things that produce them

**A language a player adds is a file.** One `<code>.json` shaped like `locales/en.json`, kept under
`locales/` in the data folder, naming itself under `locale.name`; desktop reads the folder at start,
and Settings ▸ Appearance adds one from a picked file on either platform (written through `Storage`, so
on the web it lives in IndexedDB) and removes it again (`i18n/dropped-locales.svelte.ts`). It joins
every switcher, the roller's vocabulary and the translate page through `installedLocales`, falls back
to English key by key, and cannot replace a built-in language. Its strings are untrusted: a message
that does not parse as ICU is dropped at load and counted to the player — formatting it later would
throw inside whatever screen asked — and every `{@html}` of one goes through `sanitizeHtml`.

**A thing has one name on every screen**, and `guide/glossary.md` says which: open it before writing a string.

A user-facing sentence is a key in `src/lib/i18n/locales/*.json`, rendered with `$_('ns.key', {
values })`. That much is the AGENTS.md rule. The part that is easy to get wrong is everything
*upstream* of the component.

**A view-model or a pure module returns a KEY plus its values, never a sentence.** `buildTodos`
yields `{ key: 'skills', values: { count: 2 } }`; the inspector's target descriptors carry
`titleKey`/`blurbKey`. Those modules have no locale and must not acquire one — importing a store into
a pure function to format a string is how a "pure, node-testable" helper stops being either. Where a
helper genuinely has to compose text (`why()`, `abilityProvenanceText()`), it takes the translator as
a parameter.

**A closed vocabulary maps to keys, it is not a table of words.** A recharge kind, a stat-generation
method, and a writing prompt are each a fixed id list in code and a set of catalog entries beside it.

**Copy names what a player sees, not how it is stored.** A content file is a "table" (uk
«таблиця»), "spreadsheet" in English where "table" is the game table; never "CSV". What a player
made themselves is "homebrew" (uk «хоумбрю») — one word, everywhere. An edition is "5e (2014)" /
"5.5e (2024)" (`content.md` ▸ What a source is called).

**Data is not copy.** A content row's own word for something — a species option labelled "Subrace" vs
"Lineage" — passes through as an ICU *value*, because no UI catalog can know what a user's pack calls
its columns.

**A phrase is ONE key, never a noun substituted into a frame.** "Перевірка СИЛ" is not what
`{ability} check` produces in any inflected language, so the twelve flat roll labels are twelve keys
and a translator sees the whole sentence. Where the wording branches — a count, a mode, a
suggestion being close enough — it is a whole key or a whole ICU branch per case, never a sentence
glued from halves. The same rule is why a *grammatical gender* gets its own catalog: `heavy` describes
an armour and a weapon with one English word and two Ukrainian ones, so `armorCategory` exists rather
than sharing `itemTag`'s.

**A label the PLAYER can rename is written in their language, not kept as a key.** A custom
modifier's default name ("+1 to AC") is their own effect's title and editable the moment it exists, so
`modTargetLabel` composes it through `translator()`. That is the opposite call from a roll's name,
which the log re-reads long afterwards and therefore keeps as a key — the difference is who owns the
string after it is written.

**One name per fact, one home per catalog.** An ability's short name is `abilityShortLabel` and
nowhere else; an item tag's word is `itemTagLabel`, a lookup whose default is the raw tag, so the
app-known vocabulary reads as a catalog entry and a homebrew tag reads exactly as its author wrote it.
A tag's VALUE (`versatile 1d10`) is data and passes through.

**A pure producer upstream of a component hands over FACTS, not a rendered line.** An attack row's
notes are `Note`s, a detail view's cells are `SaidText`, a compendium heading is a key plus the
value in it. Threading a translator into the producer instead freezes the language: the view-models
here derive off `app.activeLocale`, which the layout pushes into `svelte-i18n` in an EFFECT, so a
translator read at derive time is one locale behind and never re-read. Where a helper genuinely
composes text it takes the translator as a PARAMETER and is called from the view.

**Deliberately untranslated, so it is not re-proposed:** the `/dev/*` previews, whose copy describes
the harness and not the app; a theme's TOKEN names, because the token is the key the user types into
their own theme JSON and a translated label would name something they cannot find in the file. A VM
toast reads the store one-shot inside a function (`get(_)`) — a toast is fire-and-forget, so that is
correct; at module top level it would freeze at the load-time locale.

**A locale is not free of layout consequences.** The turn bar's container-query thresholds are the MAX
over shipped locales (Ukrainian labels run ~15px wider than English), and `container-type` zeroes the
min-content floor, so a too-narrow threshold clips rather than pushes. Re-measure per the recipe in
`Turnbar.svelte` when a locale is added.

**The catalogs are loaded at RUNTIME, and the locale list is discovered.** A user drops a JSON file
in and switches to it live — a locale is never a release we plan or a list we hardcode. A missing key
falls back to English rather than showing the key; sorting goes through `Intl.Collator` for the
active locale, because an alphabet is not ASCII order; and an RTL locale is served by setting `dir`,
not by a second stylesheet.

**A scan for literal English is a hint, not the check.** The regions a scan misses are found by
driving the app in Ukrainian and reading the screen — a text run followed by `{` hid three strings
from a rule written to find them.

`src/lib/i18n/catalogs.test.ts` is the guard: every bundled locale must carry the same keys as
English, no value may be blank, and a placeholder used in one locale must exist in every other. A key
added to English and forgotten elsewhere otherwise renders an English sentence inside an otherwise
translated screen, and nothing complains.

## Error copy

Any string a user can see when something goes wrong is a sentence in their words answering three
things: **what happened**, **what it means for their sheet**, **what to change**. The exact technical
particular — the effect token, the column name, the validator's own complaint, an id — is **demoted,
never deleted**: it goes in the `detail` field of `ContentIssue` / `EffectIssue`, or a toast's
`description`, so the homebrew author still gets the fault while the CSV owner gets the sentence.

The app is for people who own their data as plain CSV, and the same panel serves both audiences.
`duplicate source:id "spell:SRD 5.1:x"` is a complete explanation to whoever wrote the loader and no
explanation at all to anyone else.

Name things as the UI names them: a resource by its name, an edition via `SYSTEM_LABELS`, a source
via `sourceLabel`, a form field by its own label, a route by the path the user clicks. Say the
consequence in the same sentence — *skipped*, *changes nothing*, *not offered*, *nothing was changed*.
Where a closed vocabulary was mistyped, offer the nearest candidates — as the candidates, in a key of
its own, so the guess and the plain wording are two whole sentences rather than one composed of
halves. Where a dozen internal reasons share one
meaning and one fix (every plugin failure), collapse them to one sentence at the seam and keep the
reason in `detail`. Copy for content issues lives in the catalogs under `contentIssue.*` and for derive-time ones under
`effectIssue.*`; `content/issue-text.ts` and `ISSUE_KEY` hold the CHOICE of sentence and its values,
and nothing is written inline at the `push()`. Neither producer has a locale, so an issue travels as
`{key, values, detail}` (`SaidText`) and `sayText` says it where the translator is — a panel re-read
after a language switch has to change with it. Tests assert the durable fact — the identifier in `detail`, the level, the file — never the
sentence, which is copy and will be rewritten.

## Accessibility

Keyboard navigation is there from the start: correct Tab and Shift+Tab order, visible focus, ARIA
roles and labels.

**The keyboard works by one standard**, from the WAI-ARIA APG
(<https://www.w3.org/WAI/ARIA/apg/practices/keyboard-interface/>, the Toolbar, Grid, Dialog and Menu
patterns), WCAG 2.2 (2.1.4, 2.4.3, 2.4.7, 2.4.11) and Microsoft's desktop guidance (F6 between panes),
and every new surface is built to it: **Tab moves between widgets, never between items** — a list, a
strip of pills or a row of pips is one Tab stop with the arrows inside (roving tabindex or
`aria-activedescendant`), remembering its last item; ↑/↓ in a list, ←/→ in a strip (mirrored right to
left), Home/End to the ends, Enter as a click; a popup takes the focus when it opens and gives it back
to its trigger when it closes; Escape closes one layer; after an action the focus lands on something
real (the next row, then the previous, then the list), never on `<body>`; a shortcut of printable
keys works only inside its widget (2.1.4), a global one takes Ctrl and matches `e.code`. Every stop
shows a ring — a control that drops the browser's (`all: unset`, a borderless input) gives its box
one — and no sticky bar covers a focused control at 1280, 768 or 512px, walked both ways.

**Scroll areas stop at their ends**: `overscroll-behavior: none` is the default in `app.css`, so a
touchpad pulls nothing past an edge. Roll log labels clip for ellipsis and pass vertical wheel
input to the log, which scrolls.

**Every dialog traps focus** (`trapFocus`) and hands it back to what opened it. It opens on the first
answer in its footer — what declines, by the house footer — so an Enter pressed by habit says no,
and takes the focus back if a navigation settling hands it to `<body>`. **A dialog's answers show
their focus from the start** (`focusHalo`, on `DialogShell`): a soft halo that travels between them
and the key that presses the focused one under it (`↵ Enter`, `↩ Return` on a Mac), in place of the
ring — a halo that moves reads as "you are here" where a still ring reads as the button's own look.
The left and right arrows walk only the footer's buttons and links, in the order they stand.
Picked from rendered variants,
`design-preview/question-focus-ring.html`; the table's native question window does the same. Two things are
deliberately NOT trapped: `CommandPalette`, which restores focus itself — a second restorer fights
it — and the combat popovers, which are anchored menus rather than modals: one takes the focus as it opens,
closes once the focus lands outside it, and Escape closes it and hands the focus back to its trigger.

**A list of rows is ONE Tab stop** (`rowGrid`, on every panel of the play screen): ↑/↓ walk the
rows, a row's own controls are its cells on ←/→ (mirrored right to left), Home and End go to a row's
first and last cell, Ctrl+Home and Ctrl+End to the first and last row, and Tab leaves from — and
comes back to — the cell last used. The APG grid pattern by roving tabindex; a control that answers
an arrow itself keeps it, and so does anything editable. **Alt+↑/↓ moves the row** from whichever
cell holds the focus, as an editor moves a line, and the focus stays on that cell in the row's new
place (`RowGrip`, which listens on the row it belongs to). The drag handle is a pointer's alone: it
is no cell and no Tab stop, though `svelte-dnd-action` hands it one and the grip takes it back.

**F6 and Shift+F6 walk the regions** (`cycleRegion`, from the root layout's key handler): every
element marked `data-region` in page order — the top bar, and on the play screen the hero, the
controls, the status row and each panel — wrapping round, landing on a region's first control (a
panel's title) or on the region itself when it has none. A desktop convention rather than a W3C one;
a region joins by being marked.

**A row's secondary acts are its menu** (`contextAct` → `openRowMenu`, `lib/combat/row-menu.ts`).
A right click, the context-menu key, or Shift+F10 opens it. In compact play, holding a finger on a
row opens the same menu and consumes the release. A moving finger scrolls. While arranging, holding
is for dragging. The menu shows what makes up the row's number, its check with a swing, its pin,
its article and its own acts. The player's advantage or disadvantage joins the sheet's, and one of
each cancels. A row whose control opens its roll in the dice tray on a Shift-click offers that
too, with the shortcut beside it — the menu sends the row's own control that Shift-click, so the tray
opens under the row as it would by hand. A weapon's properties are read here, not on its hover, which
keeps only the row's notes. Spells show the casting profile's parts and a feature opens the shared
own-words editor. Escape leaves the editor first, then returns from the row menu to its trigger.
On a row the menu takes the browser's own context menu's place, and the
open menu refuses the browser's too, since the context-menu key sends one to wherever the focus went
after it opened ours. A second finger or a scroll cancels a hold. Dismissing the own-words editor
saves, an arrow restores the original, and a toast offers Undo (P45–P45b).
`tools/visual/row-menu.mjs` drives every row kind by each of those ways on the wide and the narrow
desktop and by a real held finger on the phone and the narrow desktop.

**`Ctrl+K` opens the command palette** — all content and every character. Its rows name their
chords only where there is a fine pointer, since a finger alone has no keys to press them with. **`Ctrl+Shift+K` opens
the same palette over what the open character has** — its spells, items and features
(`character/owned-rows.ts`), named in the box — and running a result goes to that row on the play
sheet with the focus on it; a row no panel shows (hidden, folded away) opens its article instead.
The panels mark those rows with `data-ref`, the row's effective id. The other key while it is open
switches what is searched. **`Ctrl+Shift+1..4` open the views** in the navigation's order.
**`Ctrl+1..9` on the play screen** go to Mine, Actions, Attacks, Spells, Items, Skills, Effects,
and the Character panel's Features and Notes, in that order. On narrow desktop the shortcut opens the tab and moves focus
into the requested panel. Actions and Attacks share one tab there.

On desktop, **`Ctrl+E` toggles the focused row's pin** and **`Ctrl+D` opens its roll in the tray**
where the row offers that action. The row menu shows both shortcuts where they apply. **A hint names
the key the player's keyboard has** (`commandChord`): ⌘ on a Mac where the handler takes Cmd as well
as Ctrl. The view, panel, pin and tray chords stay Ctrl there, and say so — Cmd+Shift+3 and 4 are
macOS's screenshots. In the
browser, the menu and Shift+click offer the corresponding actions.

**The palette's indexes are built when it first opens**, never at a page's load: they run over every
article.

**Every search box compares through `foldForSearch`** (`lib/util/search-fold.ts`): case-blind, and
every apostrophe-like mark (`’ ‘ ʼ ´ \``, primes) reads as `'`, so «м'ята» finds «мʼята» however the
keyboard typed it. A new filter uses it on both the query and the text it searches.

**Shortcuts match the physical key** (`e.code`: `'KeyK'`, `'Digit1'`), never `e.key`, which is
layout-dependent — on a Cyrillic layout the K key yields `"к"`. **Every internal link and navigation
goes through `resolve()`** from `$app/paths`, including the palette's `goto`, or it 404s under the
GitHub Pages subpath; a file in `static/` through `asset()`. `resolve` takes each route as a literal,
so a typo is a type error: a list of links resolves each entry where it is named. The few places that
join a path themselves take the prefix from `BASE_PATH` (`lib/config/base-path.ts`).

Ukrainian UI copy uses the formal **«ви»**, never «ти», and prefers impersonal phrasing where that
reads naturally.
