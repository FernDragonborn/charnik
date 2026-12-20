# UI and builder — open work

> Tracker. Screens, the builder, accessibility and UI copy. The contracts are
> [`../internals/ui.md`](../internals/ui.md); the ORDER is [`plan.md`](../plan.md) ▸ Implementation order.
> Every open item gates 0.9.0, except ONBOARD, which is the 1.0.0 release's.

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

- [ ] **INPUT-MODES · a finger, a mouse and a keyboard never get in each other's way.** Touch and
  pointer are two modes of one app, and a tablet or a phone may have a keyboard or a mouse joined to
  it. The common shape (React Aria, `what-input`) is two layers kept apart: what the DEVICE can do —
  static media queries — decides the layout and the size of a press; what the player is USING now —
  the last press's `pointerType`, or a key — decides everything passing: hover feedback, putting the
  focus back, taking it on open, the number pad over the keyboard. Charnik has the first layer and not
  the second. `pointer` and `hover` speak of the primary input only, and some devices misreport them
  (Samsung's touch-only phones have claimed `hover: hover`), so a static query cannot be the second.
  What stands on the wrong layer now:
  - **No one "using now".** The number pad and the picker's search box read `FINGER_QUERY`, so a
    phone with a keyboard joined still gets the pad, and a touchscreen laptop never does.
    `keepFocusOnPage` and `contextAct` each track the last press for themselves.
  - **One fact, several spellings.** `FINGER_QUERY` in code and `pointer: coarse` written out in ten
    stylesheets; `@custom-media` through the PostCSS step already in the build would give the
    stylesheets the code's one name.
  - **Paths a finger may not have.** A dice-tray pill unfolds on a double click (or Enter) and moves
    by HTML drag and drop — neither driven under touch yet.
  - **A mouse on a tablet** gets no hover feedback, since `hover: hover` speaks of the touch screen.
    Usable — the touch fallbacks stand — but a layer that knows a mouse is moving could give it hover.
  **Left:** one input-modality module (the last press's type, a key) writing an attribute on `<html>`,
  and `keepFocusOnPage`, `contextAct`, the number pad and the picker's focus reading it; the
  stylesheets' `pointer: coarse` under one `@custom-media` name; the pill's two paths driven in
  Playwright under touch; then whether hover follows the modality rather than `hover: hover`.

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

