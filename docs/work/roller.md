# Roller — open work

> Tracker. What is left on the roller and the surfaces a roll appears on. The design of record is
> [`../internals/roller.md`](../internals/roller.md); the ORDER these are done in is
> [`plan.md`](../plan.md) ▸ Implementation order.

- [ ] **DICE-LETTERS · the tray reads `1в20`, `1к20`, `1д20` as `1d20`.** `в` is the `d` key on a
  Ukrainian layout left on by mistake; `к` (кістка) and `д` (дайс) are how a Slavic-language player
  writes a die. The tray takes them as `d` and shows the line corrected. **Left:** build, a test.

- [ ] **SPELL-ROW-ADVANTAGE · a spell's row menu rolls with advantage or disadvantage**, as an
  attack's does. **Left:** build.

**Won't-do, recorded so it is not re-opened:** advantage and disadvantage stay ONE cycling button in
the tray. The playtest asked for a switch; the maintainer's call is that the button reads well as it
is, and the state is already said in three places.
