# Roller — open work

> Tracker. What is left on the roller and the surfaces a roll appears on. The design of record is
> [`../internals/roller.md`](../internals/roller.md); the ORDER these are done in is
> [`plan.md`](../plan.md) ▸ Implementation order.

- [ ] **TRAY-BY-MOUSE · everything the dice tray does, done with the mouse alone — 0.10.0.** A player who
  does not want to type is a case of their own, designed for rather than left to the keyboard: today
  a damage type reaches a line only as a typed word, so a mouse alone cannot give one. **Left:** walk
  every thing a line can hold — a die, a modifier, an effect's die, a damage type, a test's mode, a
  note — and list which have no press that adds it; give each one (a damage type picked from the
  known types, as the pill already knows them), and drive the whole tray in Playwright with clicks
  only.

- [ ] **SAVE-RESULTS · a player wants to see the results of their saves.** A player's request, as
  worded: they want to see their saves' results. Which saves and where is not said yet — a saving
  throw's total in the log beside its DC, the death saves' history, or a save asked by the table.
  **Left:** ask which one, then show it where that roll already lands.

**Won't-do, recorded so it is not re-opened:** advantage and disadvantage stay ONE cycling button in
the tray. A switch is not needed: the button reads well as it is, and the state is already said in
three places.
