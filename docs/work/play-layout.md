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

## The phone

- [ ] **VOLLEY-STRIP · the phone's last roll for several attacks.** Eldritch Blast is two beams at
  level 5 and three at 11, each its own to-hit and damage, and the strip above the tab bar says the
  whole action (`ROLL_LAYOUT.boxes`). A tall box per attack took about a quarter of a 360px screen; a
  box per attack on one line (`1 · 13 → 7`) is what ships now, and reads badly — the attack's
  number, its to-hit and its damage run together. The strip says the name, and one small line under it
  with every attack as `to-hit → damage`. The app does not know the target's AC: a natural 1 is the
  one miss it calls and a natural 20 the one hit, and a total that adds a roll of 3 is a number the
  player reads out wrong; the strip turns over too often to hold a press per attack. The ways drawn
  in `design-preview/volley-strip-variants.html`:
  - **B1** — no total; the player adds the hits the DM names.
  - **B2** — the total of all but a natural 1; a press on an attack strikes a miss out.
  - **W1–W5** — five drawn apart from the app's look: the d20s as they fell, the total by the
    target's AC as a ladder, the rolls as pins on an AC axis, the damage as the to-hit's exponent, a
    fanned hand of cards.
  - **N1** — B1 sorted from the highest to-hit, the running total under each attack.
  - **N2** — a range for the total, from the natural 20s to all but a natural 1.
  - **N3** — a column per attack, the damage large and its to-hit small under it; no total.
  **Left:** the pick between them; then the strip draws it and the mock moves to
  `design-preview/archive/`.
