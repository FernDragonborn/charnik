# Authoring from the UI — open work

> Tracker. The compendium editor, homebrew, drafts and translation — the surfaces that make
> "everything is doable from the UI" true. How they work is
> [`../internals/content.md`](../internals/content.md) ▸ Authoring from the UI; the ORDER is
> [`plan.md`](../plan.md) ▸ Implementation order.

- [ ] **ITEM-AT-THE-TABLE · make a custom item from where you are holding it, and share it with the table.**
  A big goal, not a gap in the homebrew editor. That path authors a CONTENT ROW: you leave play, open
  the compendium, pick a type, fill a schema-driven form, and the row joins the graph for every
  character. This one is the other moment — the GM hands you something mid-session and you want it in
  your inventory now, named, weighed, and swinging. The two differ in where the act starts, what it is
  scoped to, and how much form a player will tolerate mid-fight.
  **Decided** (the maintainer's call): the item is a homebrew ROW written from a short form, so it
  enters the graph through the existing write path rather than living on one character. A GM — or
  any player — can share an item with the whole table: it travels as a temporary file over the table
  link, every seat sees it while the table lasts, and a player who keeps it saves it as their own
  homebrew. It closes before 0.9.0.
  **Left:** the short form (what the minimum row says, and seeding "like a Longsword, but…" from an
  existing row); the share over the table and the temporary file's lifetime
  (`../internals/table-link.md` names what may cross the wire, so the item kind joins it); keeping a
  shared item. Where the form starts and how a shared item reaches the other seats are drawn two ways
  each in `design-preview/item-at-the-table-variants.html`; the build waits on the maintainer's pick.
  Nothing is blocked on code: `inventoryEntry` already carries a player's own answer (`base`), the
  homebrew write path already exists end to end, and `resolveItem` already merges an authored row
  over a mundane one.
