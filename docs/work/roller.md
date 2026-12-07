# Roller — open work

> Tracker. What is left on the roller and the surfaces a roll appears on. The design of record is
> [`../internals/roller.md`](../internals/roller.md); the ORDER these are done in is
> [`plan.md`](../plan.md) ▸ Implementation order.

- [ ] **UPCAST-NOTE-ONCE · an upcast roll says what the slot added once.** A Warlock's Burning
  Hands from a 3rd-level pact slot logs `3d6 fire base + 2d6 @ slot 3 · slot 3 · +2d6`: the upcast
  note and the upcast preview both name the slot and the dice, and the roll's name already carries
  the slot. The preview is for what a slot scales BEYOND dice (targets, area, duration).
  **Left:** keep the preview note only for what the upcast note does not already say, and assert the
  line for a damage spell and a target-scaling one.

- [ ] **PACT-ROW-DICE · a pact caster's spell row shows the dice it will roll.** Every pact slot is
  the same level, so a Warlock casts Burning Hands at 3rd and rolls 5d6, while the row reads 3d6 and
  only the log says otherwise. **Left:** when every castable slot sits above the spell's own level,
  the row shows the dice at the lowest castable slot, with the slot named in its provenance.

**Won't-do, recorded so it is not re-opened:** advantage and disadvantage stay ONE cycling button in
the tray. The playtest asked for a switch; the maintainer's call is that the button reads well as it
is, and the state is already said in three places.
