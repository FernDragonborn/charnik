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
     while the 129 are wanted every turn. The phone mock answers it with Arrange (`../internals/ui.md` ▸ A narrow window); layout controls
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
  exhaustion, the log in place of its cue, the border dragged or moved by ↑/↓. Mine stands
  between the head and the log (M2). **Left:** the maintainer's own check of dragging the border with a mouse and of the rail's look on an installed build — the ↑/↓
  path, the stored height and the double click are driven in Playwright.
  **Decided, part 4:** the wide desktop keeps its layout controls at rest — it is a pointer's screen, and
  the keyboard already has Alt+↑/↓ and the row menu. Arranging as a mode stays the phone's and the
  narrow desktop's.

- [ ] **VOLLEY-LOG · a volley reads badly in the log.** Eldritch Blast's beams in the rail's log are
  the maintainer's "looks terrible": the log's entries are one line now (name beside its boxes),
  and a run of several throws under one bracket does not take that shape well. Redrawn as rendered
  variants, picked, then built — before 0.9.0, the maintainer's call.
  **Left:** variants.

- [ ] **PANEL-SHORTCUTS · Ctrl+digit walks the play screen's panels.** On the play screen `Ctrl+1..9`
  switches between its panels (and, on a narrow window, moves the focus into the panel it opened);
  the app's views move to `Ctrl+Shift+1..4`. The maintainer's call: the panels are what a player
  switches between at the table, the views far less often. `internals/ui.md` and this plan's
  shortcut lines say `Ctrl+1..4` today and change with it.
  **Left:** build, both widths; the palette's hints and the docs.

- [ ] **NARROW-LOG · the log opened on a narrow window.** Opening it shows a hover hint for an entry
  the pointer is not on, and its list does not scroll. **Left:** find why the hint opens (focus
  landing on an entry with a hint) and what holds the scroll; fix both; drive it in Playwright.

- [ ] **NARROW-ARRANGE-DRAG · Arrange on a narrow window moves panels, not only hides them.** A panel
  is dragged to another place in its column's tabs, or into another column. Mouse, finger and a
  keyboard path (the row menu's move-to). **Left:** build; the drag itself is the maintainer's check.

- [ ] **NARROW-HEADER-KEYS · the narrow window's head is too many Tab stops, and their focus ring
  is cut.** Everything above the panels is one Tab stop per control; group them so Tab enters a
  group and arrows walk it (the toolbar pattern, `internals/ui.md` ▸ Accessibility). The focus ring
  is clipped top and bottom in several places there. **Left:** the groups, the clipping, a keyboard
  drive.

- [ ] **NARROW-ACTIONS-TEXT · an action's description runs the card's full width.** On a narrow
  window an Actions row's text (Magical Cunning) wraps in its left column beside the controls; it
  takes the row's whole width under them instead. **Left:** build, look at it.

- [ ] **ITEMS-NARROW · the Items panel breaks below about 45% of the screen.** Its rows overflow
  their blocks. A design session, not a patch: rendered variants, picked, built — before 0.9.0.
  **Left:** variants.

- [ ] **HP-FIELD-TARGET · the whole box of the damage amount takes the click.** A press on its padding
  misses the input today; it focuses it and opens the types, as a press on the input does.
  **Left:** build.

- [ ] **TURN-PILLS-DOWN · an unconscious character's economy pills keep their height.** In a fight at
  0 hit points every slot's maximum is 0, no pip renders, and the pills collapse to their labels;
  they show one spent pip instead. **Left:** build, look at it.

- [ ] **LOG-WHEEL · the log does not scroll under the pointer over a rest entry.** Reported over
  "Short rest — resources restored"; a headless drive at the wide layout scrolls. Suspects: a hover
  hint opening under the pointer (a popover is in the top layer, so a wheel over it never reaches
  the log), and the app-wide `overscroll-behavior: none`, which also stops a nested scroller handing
  the wheel on. **Left:** reproduce on the real app, then fix.
