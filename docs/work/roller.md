# Roller — open work

> Tracker. What is left on the roller and the surfaces a roll appears on. The design of record is
> [`../internals/roller.md`](../internals/roller.md); the ORDER these are done in is
> [`plan.md`](../plan.md) ▸ Implementation order.

- [ ] **DICE-LETTERS · the tray reads `1в20`, `1к20`, `1д20` as `1d20`.** `в` is the `d` key on a
  Ukrainian layout left on by mistake; `к` (кістка) and `д` (дайс) are how a Slavic-language player
  writes a die. The tray takes them as `d` and shows the line corrected. **Left:** build, a test.

- [ ] **SPELL-ROW-ADVANTAGE · a spell's row menu rolls with advantage or disadvantage**, as an
  attack's does. **Left:** build.

- [ ] **HIT-DICE-ONE-ROLL · a short rest's Hit Dice are one roll.** Each die spent is its own toast
  now, so six dice stack six cards up past the top of the screen, and the rest's last line ("Short
  rest taken") repeats the one above it. One entry carries every die and what they healed — each die
  still heals at least 1 by its own rule — and the rest says what it healed instead of "taken".
  **Left:** build, a test.

- [ ] **HIT-TYPE-COLUMNS · ←/→ cross the damage-type menu's two columns**, as the tray's type picker
  does; ↑/↓ already walk down one. The rows also jump as the highlight moves: the Enter glyph drawn
  on the highlighted row takes room the others do not, so it reserves that room on every row (or
  overlays it). **Left:** build, a keyboard drive, look at it.

**Won't-do, recorded so it is not re-opened:** advantage and disadvantage stay ONE cycling button in
the tray. The playtest asked for a switch; the maintainer's call is that the button reads well as it
is, and the state is already said in three places.
