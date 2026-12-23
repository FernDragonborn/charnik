# Roller — open work

> Tracker. What is left on the roller and the surfaces a roll appears on. The design of record is
> [`../internals/roller.md`](../internals/roller.md); the ORDER these are done in is
> [`plan.md`](../plan.md) ▸ Implementation order.

- [ ] **SAVE-RESULTS · a player wants to see the results of their saves.** A player's request, as
  worded: they want to see their saves' results. Which saves and where is not said yet — a saving
  throw's total in the log beside its DC, the death saves' history, or a save asked by the table.
  Where the app knows the DC it already says the result: a concentration save (held or failed, with both
  numbers), a death save on its track, a save the table asks for with a DC announced. A save rolled off
  the sheet has no DC to be held to, so it shows its total alone.
  **Left:** the maintainer asks that player which save they meant; then it is shown where that roll lands.

**Won't-do, recorded so it is not re-opened:** advantage and disadvantage stay ONE cycling button in
the tray. A switch is not needed: the button reads well as it is, and the state is already said in
three places.
