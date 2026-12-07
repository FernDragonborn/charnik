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

## Controls the layouts share

- [ ] **NUMBER-PAD · one pad for every amount** (P7, P15, P20b). A keypad with the amount on top,
  never the phone's keyboard. For damage it shows every damage type as its glyph with the
  character's defenses marked on them, and says what the hit becomes after them ("Fire · ½ resist →
  takes 6"), then Damage, Heal, Temp HP (P7 — *new idea*). For coins it spends or gains an amount
  instead of five fields (P15 — *new idea*). In the roll tray "± mod" adds to the lit line (P20b).
  On the desktops it is an option, not a replacement: a keyboard types the number.

## New behaviour the phone mock proposes

- [ ] **INITIATIVE-OFFER · starting combat offers the initiative roll** (P30 — *new idea*). The app
  starts round 1 and asks nothing; the strip offers "Combat started · initiative · Roll +4". It only
  suggests — ignoring it changes nothing (`AGENTS.md` ▸ a play-tracker never auto-applies).
  **Shape:** the view-model notes when combat was entered here; the last-roll line (`Playbar`, every
  layout) shows the offer while the character is in combat, still in the round the fight began, and
  nothing has been rolled since — the first roll of any kind, or leaving combat, takes it away. Its
  Roll is the same initiative roll the strip's tile makes.

- [ ] **MINE-STARTER-SET · a new character's Mine is never empty** (P39 — *new idea*). Its attacks,
  prepared spells and resources are offered as a set, with the line "Rearrange or unpin anything
  later" and how to pin by hand. Offered, not imposed: declining leaves Mine empty with that hint.

## The table on each layout

- [~] **TABLE-REQUEST-PLAYBAR · a GM's request waits beside the sheet, not over it.** The wide
  desktop's and the narrow desktop's forms are built (`../internals/table-link.md` ▸ A request
  waits beside the sheet): the wide playbar holds it, the narrow desktop's band stands over the
  last roll (N2), the log puts it first with every answer, and the dialog asks on every other
  screen and on a phone. The guarantees stay on every layout: no answer by Escape or a click elsewhere, the hit
  after defenses, the count waiting behind it, a blocked answer with its reason, and nothing applies
  itself. Left:
  - **Phone — drawn** (P2, P11, P12, P35): the request sits in the log's own strip on every tab,
    under the thumb ("GM asks · DEX save · Roll +2"); its count opens the queue — what is owed, then
    the log — and incoming damage shows what it becomes after your defenses with Take it.

- [~] **TABLE-ENTRY · where a player looks for the table.** A table is sat at AS a character, so the
  Roster is where the thought starts. **Built (T2,** `design-preview/archive/table-entry-variants.html`**):**
  the Roster's Tables, the portrait slot on every card and the seat badge, the Sit as list, and the
  bar's Table entry only while a seat is held (`../internals/table-link.md` ▸ The screen).
  **Left:** the badge says "Seated at a table" where the mock names the table — a player's seat does
  not hold the table's name yet, which the remembered tables already keep.
