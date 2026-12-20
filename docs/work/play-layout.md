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
     desktop takes the same answer is decided on a rendered variant.

  **Decided: C** (`design-preview/archive/combat-rail-variants.html`). The rail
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

## The phone, on a real device

Read off a phone at the web demo's play screen: the layouts above hold in a 360px Playwright window
and fall apart on a device, where the browser's own bars, the keyboard and a thumb take their share.

- [ ] **PHONE-EDGE · the play screen uses the whole width and most of the height.** The page keeps a
  desktop's side margins, the tab bar is an inset rounded card rather than an edge-to-edge bar, and
  the head card, the rest row, the last-roll strip and the tab bar leave about half the screen to
  the tab's own content once the browser's bars take theirs. Edge to edge at the phone's width.
- [ ] **PHONE-HEAD · the head card is noticeably smaller.** On the phone it takes about a quarter of
  the screen before anything is played. **Decided** (`design-preview/phone-head-variants.html`): three
  tight lines at rest — the name with the class short beside it, a rest button and the settings; hit
  points with their bar, then AC, Initiative and Speed on the same line; the condition pills — and
  one line while the tab scrolls: the name, hit points, AC and how many conditions are on. The rest
  row under the card goes behind the rest button. The bottom tab bar carries icons alone.
  **Left:** the build.
- [ ] **PHONE-ROWS · rows fill their width.** The pinned resources on Mine are pills of ragged widths
  instead of rows; on Spells a row's name, level and damage wrap onto two uneven lines and the slot
  row (`1ST 0/0 Restore`) does not line up with the spells under it.
- [ ] **PHONE-LOG · the last-roll strip reads as a roll, and its two buttons differ.** The strip is
  cramped (`[2] ◆ 1`), and the dice tray's button and the log's carry the same icon.
- [ ] **PHONE-TOAST · a roll's result is said once.** The toast opens a large card right above the
  last-roll strip, which already shows the same roll; on the phone the strip is where a result lands.
- [ ] **PHONE-TRAY-KEYBOARD · the dice tray stays above the keyboard.** Its field opens the keyboard,
  which covers the Roll button even on a low keyboard; most keyboards are taller.
- [ ] **PHONE-SWIPE · a swipe sideways changes the tab.**
- [ ] **PHONE-DRAWER · what opens is a drawer, a drawer closes by a swipe down, and Back closes it.**
  The standard actions, the tray and every menu open as a bottom drawer; a swipe down closes it; the
  system Back closes the open drawer or tray first and leaves the page only when none is open, since
  a press beside it lands on another control.
- [ ] **PHONE-TOPBAR · the top bar slides in, not snaps in.**
- [ ] **PHONE-PILLS · the condition pills hold still while they scroll.** Scrolling them sideways
  brings the last pill in at once and every pill jumps along the row.
- [ ] **PHONE-HINTS · search offers no keyboard shortcuts on touch.** The search's hints name
  Ctrl+Shift chords a phone has no keys for.
- [ ] **PHONE-COINS · the inventory's coins are one row.** They wrap onto two, and the old coin block
  still stands beside the new one.
