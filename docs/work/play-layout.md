# The play screen's layout — open work

> Tracker. How the play screen is laid out at each width, where a pin and a request land, and the new
> controls the layout mocks carry. The UI contracts are [`../internals/ui.md`](../internals/ui.md);
> the ORDER is [`plan.md`](../plan.md) ▸ Implementation order. Every open item gates 0.9.0.

The play screen has THREE layouts, each drawn as a mock in `design-preview/`:

| layout | who uses it | mock |
| --- | --- | --- |
| **wide desktop** | a desktop window at full size | today's two panel columns; COMBAT-RAIL redraws it |
| **narrow desktop** | a desktop window dragged small — mouse and keyboard | `narrow-desktop-variants.html` |
| **phone** | a finger at 360px, phone-sized text | `narrow-combat-variants.html` |

A frame is cited by its mock and its number: **D4** is frame 4 of the narrow desktop mock, **P11**
frame 11 of the phone mock. A frame the phone mock labels *new idea* is behaviour the app does not
have; *layout*, *flow* and *hard case* place behaviour the app has.

Every surface here follows the keyboard standard (`../internals/ui.md` ▸ Accessibility). A column is a region F6 can reach,
and a panel's rows share one Tab stop with their controls on the arrows.

## The layouts

- [~] **LAYOUT-WIDTHS · what tells the three layouts apart.** The phone layout requires
  `pointer: coarse` and a width of up to 800px. Other windows below 1024px use columns, with
  three columns from 760px. At 1024px and above the play screen uses the wide desktop layout.
  **Built** ([UI](../internals/ui.md) ▸ A narrow window): `narrow.mjs` and `shot.mjs` check 512px,
  768px and 1280px with a mouse and 393px with touch. [to audit]
  **Decided:** the wide and the narrow desktop share one saved arrangement — panel order, row order,
  hidden panels and pins — and the phone keeps its own, the maintainer's call: a player does not
  carry one sheet from a phone to a desktop.

- [~] **COMBAT-RAIL · the wide desktop: a scrolling body beside a rail that does not scroll.**
  Three parts, and the third is the reason the other two are not a CSS tweak:
  1. **The roll log, and some blocks, move to a PINNED right rail.** The two scroll independently:
     the combat body scrolls under a log that stays put, and the log scrolls without moving the body.
     Today everything is one page scroll, so the log — the thing you look at right after acting —
     leaves the screen exactly when you acted.
     The log holds the whole turn now — what an action spent, began, ended and said
     (`../internals/roller.md` ▸ Conventions) — which is what makes it worth a place that stays.
  2. **The play screen moves to the LEFT edge.** It is centred now, which spends the widest part of
     a desktop window on gutters while the rail has to come from somewhere.
  3. **Which blocks live where is re-decided.** `combat.layout` already holds two drag-reorderable
     columns persisted on `ui.panelColumns`, so a THIRD region is a change to that model and to what
     a saved layout means for a character who has one — not a wrapper div. That is the design
     session: which panels are rail-shaped (log, and what else), whether the rail is reorderable and
     collapsible like the columns are, and how an existing `ui.panelColumns` migrates rather than
     being thrown away. The narrow desktop's fixed top block and bottom log line (D1–D6) are the
     same idea at a smaller width, and the two are drawn to agree.
  4. **How much stands on the resting screen — "too much of everything" from the playtest, counted.**
     At 1536×864 the Combat screen carries **225 controls inside `main`**, 50 visible at once, over
     3.2 screens of scroll. **96 of the 225 are LAYOUT CONTROLS** — drag grips, pins, eyes, own-words
     pencils, show/hide — against 129 that do something to the character. **45 are drag grips alone.**
     So 43% of the controls on the play screen exist to rearrange the play screen.
     The reason that reads as clutter rather than as richness: layout controls are BIMODAL. A sheet is
     arranged once and played for months, so those 96 stand permanently for an act performed rarely,
     while the 129 are wanted every turn. The phone mock answers it with ARRANGE-MODE; layout controls
     revealed on row hover are rejected (dead on touch, twitchy across twenty rows). Whether the wide
     desktop takes the same answer is this session's call, made on a rendered variant.

  **Decided: C** (`design-preview/archive/combat-rail-variants.html`, the maintainer's call). The rail
  holds the character's head — name, hit points, exhaustion, combat and concentration, rests, time
  passing — above the roll log; the body is the panels alone and scrolls on its own. Changed from
  the render: the exhaustion block is narrower — its title over the pips, the number and the two steppers
  beside them (the M2 render) — the playbar's "log ›" goes (the log is on screen),
  the log scrolls inside its own part of the rail, and **the border between head and log is dragged
  up or down**, its height kept per player. The rail is not a third panel column, so
  `ui.panelColumns` keeps its meaning and nothing migrates.
  **Built** (`../internals/ui.md` ▸ Panels, and the views made of them): the rail, the narrower
  exhaustion, the log in place of its cue, the border dragged or moved by ↑/↓. **Left:** Mine
  between the head and the log (M2), which waits for RESOURCE-PIN's pins.
  **Decided, part 4:** the wide desktop keeps its layout controls at rest — it is a pointer's screen, and
  the keyboard already has Alt+↑/↓ and the row menu. Arranging as a mode stays the phone's and the
  narrow desktop's.

- [~] **NARROW-DESKTOP · the column layout for a small desktop window** (`narrow-desktop-variants.html`).
  A fixed top — the character in one block, one strip that becomes the turn — the last roll at the
  bottom, and between them columns about 250px wide, each a card whose title is its tabs; the window
  decides how many stand side by side.
  **Built** (`../internals/ui.md` ▸ A narrow window): the layout below 1024px for a mouse, two
  columns dealt as the mock deals them and three from 760px; the top block with the name, the hit
  points and AC opening their popovers — the hit as one line with healing and exhaustion beside it
  (D5), the field standing open in the block from 760px (D6), the whole block with its saves at 0
  hit points — (D10, D11) and the effects as chips under them, exhaustion among them once above 0, concentration
  first with its way out and the way to add one last; the Skills tab carrying the abilities, the
  passives, the defenses and the resources; a spell row in two lines in a column; the top bar as one
  row with the rest behind ⋯; the strip as the mock's one line — pills without glyphs, concentration
  there only while a save is owed, the dice tray beside the log at the bottom.
  Each group of column tabs keeps its selection across reloads. [to audit]
  The spell column shows slot cells with spend and restore pips, total dice in the slot picker,
  ritual casting, per-profile DC and attack, and the global casting block above greyed rows
  (D12–D15). [to audit]
  **Left:** the D4 turn strip needs enough width for its controls inside the compact header.
  A column does not scroll on its own: at 512×700 its rows (`.dnd-rows`, 963px) spill past the
  window and the whole document scrolls to 1463px, so the last-roll line leaves the screen.
  - **D1–D3 · a third of the screen, 512px: two columns, six panels.** Actions beside Skills (what
    the character does on the left, what is looked up on the right; neither scrolls), Spells beside
    Effects (concentration, bonus action and reaction marked; an action carries no mark), Items
    beside Features (a count opens under its ×N; twenty features fit while closed).
  - **D4 · the mouse in combat.** The strip is the turn; a number explains itself at the pointer
    (the provenance popover, `internals/ui.md` ▸ rule 3); a feature opens in place.
  - **D5 · clicking the hit points** opens damage, healing and temporary hit points in one popover;
    exhaustion lives there too and becomes a chip in the top block once above 0.
  - **D6 · half the screen, 768px: three columns**, the six tabs dealt into three groups; the
    hit-point field has room to stand open in the top block.
  - **D10 · clicking the AC** shows what it is made of, then the defenses and the senses — the same
    `DefenseStrip` as the wide sheet, without its own AC number.
  - **D11 · clicking the name** shows level, proficiency bonus, species, background, rules edition
    and advancement mode — what the title line carries today. In the narrow window only, so the top
    block keeps the name and the numbers; the maintainer's call.
  - **D12–D15 · spells with slots in one column.** A level-20 wizard: one cell per level on top says
    what is left, and the pips on a level's own line spend and restore (D12). The arrow at a row's
    end picks which slot pays, with the dice each level buys; R casts as a ritual (D13). Two casting
    classes: each tag carries its own DC and attack, so nobody asks which applies (D14). When
    nothing can be cast, the reason stands on top and everything under it greys out (D15).
  - The 0-hit-point states (D7–D9) are AT-ZERO-HP's.

- [~] **PHONE-PLAY · the play screen on a phone** (`narrow-combat-variants.html`, 360px, phone-sized
  text). It replaces MOBILE-ALPHA's narrow layout. A top block — name, ⋯, hit points, AC,
  Initiative, Speed, the effects row — then the tab's content, then the log's strip, then a tab bar:
  **Mine · Actions · Spells · Skills · Items · Bio**.
  **Built** (`../internals/ui.md` ▸ A narrow window): the layout for a finger, the narrow top block
  with the name on a line of its own, the controls and time in one sliding strip, the six tabs with
  Spells left out of a sheet that casts nothing, the last roll above the bar. The bar omits hidden
  tabs and uses the space for the sheet when only Mine is visible. [to audit]
  Actions groups attacks and ability options by turn cost. A Standard actions row opens the
  edition's available choices in a sheet and closes after the player picks one (P3, P3b). [to audit]
  Items shows one row per stack in folding categories. Its detail sheet has large quantity
  controls and the item's acts (P13, P14). The equipment picker adds one per row press and lets
  the player reduce each stack (P41). Using the last consumable removes its row and the strip
  says how many remain (P47). [to audit]
  What Use does and which items offer it is `mechanics.md` ▸ ITEM-ACTS.
  **Left:** Mine as the pinned set — until RESOURCE-PIN it shows the attacks and the effects;
  the item detail's Pin to Mine; Bio's About /
  Features / Notes (P16–P16c); and every *new idea* frame,
  which are their own items.
  **Built against the mock's frames:** the top bar tucked and pulled down from the sheet's top (the
  maintainer's call), the strip's time behind the clock (P36), Skills (P4) and Items' top card (P13).
  **Left:** the effects row slides sideways where P27 counts what does not fit as "+N ›".
  - **The tabs.** *Mine* is the character's pinned set — RESOURCE-PIN's answer (P1). Out of combat,
    combat, rests and time sit under the vitals on every tab (P1); in combat that strip becomes the
    turn — round, movement, Next, ✕ ends combat (P2). *Actions* lists what this character does by
    action, bonus action and reaction; the standard actions wait behind one row that opens a list of
    words, not icons, and closes after the tap (P3, P3b). *Skills* is the six abilities with their
    skills grouped under them, tools last, passives at the foot (P4). The bar is the character's tabs
    spread evenly; a tab with nothing in it is not drawn, a tab the player hid is not drawn, and a
    character who wants only Mine has no bar at all (P8).
  - **Rows.** Holding a row — right-click on a desktop — opens why its number is what it is, the
    roll's swing (disadvantage · roll · advantage), Pin to Mine and Open in the compendium (P10).
    Tapping a feature opens its text, the player's own wording and the pin (P17); closing the own-words
    box keeps the text, an arrow restores the original, and a toast offers Undo (P45, P45b).
  - **Items and Bio.** Items is one line each under foldable categories — Equipped & attuned,
    Consumables, Armor & weapons not in use, Gear — with load, attunement and coins on top (P13);
    tapping an item shows everything it can do: damage, weight and value, quantity, equip, pin,
    compendium, remove (P14). Adding an item makes the whole row the target and shows a taken item's
    count with the way back (P41); using a consumable spends one and says so, and the last one leaves
    the list (P47). Bio has three inner tabs: About (portrait, backstory), Features (everything the
    character has, with the app's own filters), Notes (P16–P16c).
  - **Spells.** Filled dot prepared, ring always prepared, a mark for concentration (P21). Tapping a
    spell casts it: the slot is spent, the dice rolled, the save named (P22). Holding one shows what
    pays for it, whether it is prepared, and the pin (P23). The reason a spell cannot be cast stands on
    top and the rows grey out (P24). Which slot pays lists every level that can, with the dice it buys
    (P33), a number when a higher slot buys something else (P33b, Hold Person), and the spell's own
    sentence once on top when it says it only in words (P33c). A ritual offers both ways with what
    each costs (P34). A level-20 wizard's slots: the whole level header is the target and opens a
    stepper with Restore (P5) — which is what MOBILE-ALPHA's too-small slot pips lacked.
  - **Rolling.** One tap on an attack rolls to hit and damage, and the log's strip grows into the
    result (P18); a natural 20 is gold with doubled dice (P19); the dice button, or "Roll…" in a
    row's menu, opens the tray, where a tap on a token changes it (P20) and "± mod" opens NUMBER-PAD,
    never the phone keyboard (P20b). Tapping an ability opens a box with its check and its save as two
    big buttons (the unnumbered frame after P31). Two attacks in one action are MULTI-ATTACK-RESULT.
  - **States and resources.** AC shows its parts, the shield where its number is, the defenses and
    senses (P6). The hit-point block is the app's own, photographed at 360 (P25, P25b, P40 — its
    redraw is AT-ZERO-HP). Short rest spends hit dice here; a long rest needs no sheet, it restores
    and says so (P26). "+N ›" opens every effect behind the row's chips (P27); adding a condition is a
    list to tap, typing only narrows it (P28); the effects row never disappears, its last chip is the
    way in (P31); how long an effect lasts sits behind its duration (P42); a custom modifier is a stat,
    a sign and an amount (P43). Resources sit in one card, and an active Rage shows where it bites
    (P29). Wild Shape shows the beast's numbers, says the character's own hit points wait, and offers
    the table choice of what the form keeps (P32). Passing time sits behind the clock, each step
    expiring what runs out; dawn and dusk appear only when something on the sheet returns then (P36).
    A notice takes the log's strip for a moment, then is a line in the log (P37); a second
    concentration spell moves concentration without asking and the notice says what ended (P38). A
    question before something is paid shows what each choice costs, and closing it spends nothing
    (P48). Movement: a tap spends a step, the chip counts down, holding it sets the step or resets,
    and the next turn refills it (P49); tapping Speed in the top block only explains the number (P49b).
  - **The table** on a phone is TABLE-REQUEST-PLAYBAR's phone answer and TABLE-ENTRY's seat mark.

- [~] **MOBILE-ALPHA · the narrow layout is usable, not finished.** Nothing overflows any more: at
  393px and 320px, in English and Ukrainian, no route scrolls the document sideways and no box inside
  `main` escapes it. The one threshold and the rules behind it are
  [`../internals/ui.md`](../internals/ui.md) ▸ A narrow window; the check is `tools/visual/narrow.mjs`.
  The banner stays and says alpha rather than absent. The hit-point block's narrow form — one row
  under the bar, and at 0 hit points the roll and healing as icons between the saves — is the one
  built for now; a second, with the field on its own row and two worded halves under it, is drawn
  in `design-preview/damage-type-under-temp.html` and was passed over, not rejected. It closes when
  PHONE-PLAY replaces it; until then two tails stand, and PHONE-PLAY answers both:
  - [ ] **The row drag handle cannot pass the finger probe, and should not try.** `span.row-grip`
        is 6px wide and misses 2 of 8 probe points — the two horizontal ones, 11px either side of the
        mark: the left lands on the card's own border, the right INSIDE the row's hover pill. Passing
        needs a 24px target and the whole gutter between card edge and row is 10px, so the only way
        through is to overlap the row — and a handle that swallows taps meant for the row it sits
        beside is worse than one that is hard to hit. An invisible `::after` expander reaching back
        across the card's padding was TRIED and removed — measured, it changed the count not at all.
        The answer is ARRANGE-MODE: grips appear only while arranging (P9).
  - [ ] **Four tap targets, all of them in combat.** Hit-tested at 393px rather than measured as
        boxes: the controls that LOOK broken (`.prep` at 8×8, `.pin-star` at 18×18) already carry a
        `::before` expander and fill a finger square, and every route but combat comes back clean.
        What is left is `.slot-pip` (12×12, misses 4 of 8 probe points), `.resource-pip` (12×12,
        misses 1), exhaustion's `.pip` (22×10, misses 2), and the inventory row's quantity stepper
        (22×22, misses 1). Each sits ~4px from a neighbour, so the `::before` trick cannot grow it
        without stealing the neighbour's taps. PHONE-PLAY replaces each with a larger target: the slot
        level header opens a stepper (P5), the quantity lives in the item's own box (P14), exhaustion
        sits behind the hit points (D5). `tools/visual/narrow.mjs` prints the list on every run.

## Controls the layouts share

- [~] **ARRANGE-MODE · one switch for all the layout controls** (P9; COMBAT-RAIL ▸ 4). A sliders icon in
  the title bar turns arranging on: grips, pins, eyes and the tab switches appear together, and Done
  hides them. While it is off, a row carries no layout controls. Its reverse state is the same switch, and
  a hidden tab or panel is shown again from inside arranging ("Show the Actions tab").
  **Built:** the phone and narrow desktop show grips, pins, eyes and visibility switches while
  arranging. Done hides them. Each hidden tab can be selected and shown while arranging. [to audit]
  **Decided:** the wide desktop takes none of it — its grips, pins and eyes stay where they are
  (COMBAT-RAIL ▸ part 4).

- [~] **ROW-MENU · hold a row, or right-click it** (P10, P14, P17, P23): the one place a row's
  secondary acts live — why the number is what it is, the roll's swing, Pin to Mine, Open in the
  compendium, and the row's own acts (Remove, own words). It is reached from the keyboard too, by the
  context-menu key and Shift+F10, per the keyboard standard. On a row it takes the browser's own context
  menu's place — the maintainer's call.
  **Built** (`../internals/ui.md` ▸ Accessibility): the right click, the context-menu key and
  Shift+F10 open it on a skill (its parts and the check with a swing), a spell and a feature (the
  pin, the article) and an item (the article, Remove). Attack and action rows open the same menu,
  spells show their casting parts, and a feature opens its own-words editor in the menu. [to audit]
  A finger holding a row in either compact play layout opens its menu. A tap uses the row.
  Scrolling or adding a second finger cancels the hold. Arrange keeps the drag gesture. [to audit]
  **Decided:** dismissing the own-words editor saves, an arrow restores the original, and a toast
  offers Undo, as P45–P45b draw it.

- [ ] **RESOURCE-PIN · pin ANY trackable thing to the play surface, not only spells.** Asked for in
  feedback. Today `ui.spellsPinned` pins spells to the top of the combat spell list and nothing else
  can be pinned — so a Barbarian hunting Rage, or a player who wants the two potions they are actually
  carrying within reach, scrolls a panel for them mid-turn.
  **The shape already exists and is the cheap half**: a pin is a per-character array of refs on `ui`,
  and `spellsPinned` is exactly that, keyed by the same `type:source:id` identity everything else uses.
  So a resource and an inventory row pin by their own refs through the same mechanism.
  **Where a pin lands is the phone mock's Mine tab** (P1): one surface that spans attacks, spells,
  actions, resources, skills and items, reached by ROW-MENU's Pin to Mine. **Decided** (`design-preview/mine-desktop-variants.html`, the maintainer's call): on the
  narrow desktop Mine is the first tab of the first column, as on the phone; on the wide desktop it
  stands in the rail between the head and the log (M2), and the dragged border is the one between
  Mine and the log.
  **One rule it must not break:** a pin is a VIEW preference. It never changes what a character has,
  and un-pinning is always one click from where the pin shows (`AGENTS.md` ▸ Reverse states).

- [ ] **NUMBER-PAD · one pad for every amount** (P7, P15, P20b). A keypad with the amount on top,
  never the phone's keyboard. For damage it shows every damage type as its glyph with the
  character's defenses marked on them, and says what the hit becomes after them ("Fire · ½ resist →
  takes 6"), then Damage, Heal, Temp HP (P7 — *new idea*). For coins it spends or gains an amount
  instead of five fields (P15 — *new idea*). In the roll tray "± mod" adds to the lit line (P20b).
  On the desktops it is an option, not a replacement: a keyboard types the number.

- [ ] **AT-ZERO-HP · the top block at 0 hit points is redrawn** — both desktop mocks mark it *to be
  redone*. Dying: the number's line becomes the saves, the roll and healing, and the block keeps its
  height (D7). Stabilized: the verdict in a word and the way back (D8). Dead: the reason on hover, the
  one button the way back (D9). The phone mock photographs today's block (P25b, P40); the hit-point
  block's options behind its pencil choose which motion plays at 0 (P44). On the phone the head shows
  "0 / 73" and nothing says dying until the hit points are opened; the redraw puts the
  saves in the head itself. Around the block, no mock yet draws what 0 hit points does to the rest:
  Unconscious goes on, the concentration that ended is said, the effects still on stay in sight —
  and every end the player did not ask for (Rage, 0 hit points, a duration running out) is a notice.
  **Decided for the phone: Z3** (`design-preview/phone-undrawn-variants.html`, the maintainer's
  call): the head at 0 is the desktop block itself, smaller — rescue's ground from one edge, death's
  from the other, the Death save between them — because its tension is the point. The heal is a
  full finger-sized button under the block, never a pill inside it; AC, initiative and speed share
  its line. Unconscious and Prone go on, and the strip says which concentration ended. Stabilized
  and Dead are the desktop's: the winning ground covers the block with the verdict and the arrow
  that takes the last save back; under Dead the finger-sized button is Revived, since healing does
  not raise the dead. The arrow's target is the block's whole corner at finger size, not the glyph;
  so is each save glyph's, which a player may press — its target fills its share of the ground's
  height and width, never the 22px drawing.
  Every step between the forms — down, stabilized, dead, back up — and the condition line that
  changes with them follows `../internals/ui.md` ▸ A change of height never jumps.

- [ ] **PLAY-UNDRAWN · three play states no mock draws.** A tap outside a sheet must not reach the
  row under it — only P20 draws that. A phone strip with a concentration save owed, and the phone's
  death saves beyond today's block photographed. What a standard action does to the sheet after its
  tap. Each is drawn before it is built.
  **Drawn and accepted** (same file): U1 — the strip asks "Keep Hex? · CON save DC 11" with Drop it
  and Roll, and the chip reads "Hex · save owed"; U2 — after Dodge the action is spent on the strip,
  a "Dodging" chip joins the row with no duration words, and the strip says what it gives with an
  undo.

- [ ] **MULTI-ATTACK-RESULT · two attacks in one action, shown at once** — Eldritch Blast's beams.
  Two variants, picked from the render: **46A** a sentence per attack (hit, an arrow, its damage)
  packed together with the dice filling the rest, **46B** the single attack's card once per attack.
  **Decided: 46B** (`design-preview/multi-attack-variants.html`): with two and three damage types per
  attack the sentence runs out of room, while the card holds the total large and its parts by type
  beside it.

## New behaviour the phone mock proposes

- [ ] **INITIATIVE-OFFER · starting combat offers the initiative roll** (P30 — *new idea*). The app
  starts round 1 and asks nothing; the strip offers "Combat started · initiative · Roll +4". It only
  suggests — ignoring it changes nothing (`AGENTS.md` ▸ a play-tracker never auto-applies).

- [ ] **MINE-STARTER-SET · a new character's Mine is never empty** (P39 — *new idea*). Its attacks,
  prepared spells and resources are offered as a set, with the line "Rearrange or unpin anything
  later" and how to pin by hand. Offered, not imposed: declining leaves Mine empty with that hint.

## The table on each layout

- [~] **TABLE-REQUEST-PLAYBAR · a GM's request waits beside the sheet, not over it.** The wide
  desktop's form is built (`../internals/table-link.md` ▸ A request waits beside the sheet): the
  playbar holds it, the log puts it first with every answer, and the dialog asks on every other screen and below the narrow
  threshold. The guarantees stay on every layout: no answer by Escape or a click elsewhere, the hit
  after defenses, the count waiting behind it, a blocked answer with its reason, and nothing applies
  itself. Left:
  - **Phone — drawn** (P2, P11, P12, P35): the request sits in the log's own strip on every tab,
    under the thumb ("GM asks · DEX save · Roll +2"); its count opens the queue — what is owed, then
    the log — and incoming damage shows what it becomes after your defenses with Take it.
  - **Narrow desktop — decided: N2** (`design-preview/narrow-desktop-variants.html` ▸ The table
    asks): while a request waits, an amber band stands above the last roll's line with the request,
    its count and its answer; the last roll and the dice tray stay in sight. The band eases in from
    the bottom (`../internals/ui.md` ▸ A change of height never jumps).

- [ ] **TABLE-ENTRY · where a player looks for the table.** The maintainer, the first time, looked
  for tables beside the roster and did not see the Table item in the menu. A table is sat at AS a
  character, so the roster is where the thought starts; the Table screen is where it lives now. The
  phone mock puts a seat mark in the title bar once seated, which says so and leads to leaving (P35b:
  "Seated. The GM sees this character's sheet and can ask you for rolls."). Open: whether a
  character's card carries a way to the table — join as this character, return to the table they sat
  at — and whether the menu item stays beside it. Decided with rendered variants, not names.
  **Decided: T2** (`design-preview/table-entry-variants.html`, the maintainer's call): the Roster
  holds a Tables section under the characters — Join a table and Host a table, the table you sit
  at with Open and Leave, the tables sat at before with Return — and the Table menu item goes; the
  seat mark in the bar stays. Join opens in place: the GM's invitation pasted, who sits picked in one
  field that opens a list to type in (the character open on the play screen first and already
  chosen, the ones played lately next, then the rest by name),
  then the native question and the six digits (`../internals/table-link.md` ▸ The invitation and
  the door). Each roster card gains a portrait slot on its left; a seated character's portrait
  carries a small seat badge naming the table on hover, so the card keeps its height.
