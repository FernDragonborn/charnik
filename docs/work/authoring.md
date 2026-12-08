# Authoring from the UI — open work

> Tracker. The compendium editor, homebrew, drafts and translation — the surfaces that make
> "everything is doable from the UI" true. How they work is
> [`../internals/content.md`](../internals/content.md) ▸ Authoring from the UI; the ORDER is
> [`plan.md`](../plan.md) ▸ Implementation order.

- [ ] **EFFECT-HEALTH-UNWORN · an effect nothing carries is still checked.** A homebrew item saved
  with `frobnicate:ac+1` in its effects lands in content health as healthy: effects are parsed by
  the derive, which runs over what a character carries, so an unknown token surfaces only once some
  character wears the row — and the author who just typed it is told nothing. The loader cannot parse
  a token itself (the effects module is removable; `src/lib/content` never imports it).
  **Left:** where the effects module is present, run `parseToken` over every `effects` cell once per
  load through the same seam the derive joins at, and list each `unknown` with its file and row; the
  homebrew form's Effects field says the same as it is typed.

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
  homebrew. It is built in the release after 0.9.0, the first thing in its wave — the maintainer's
  call; 0.9.0 carries the description only.
  **What the build is**, sized from the code:
  - **The row.** A new item row through `saveHomebrewRow` (it de-duplicates the id and stamps the
    file), seeded from the item it is like by `rowToDraft` the way a fork is: its `category`, `tags`,
    `damage`, `weight_lb` and `cost` are COPIED into the new row, which then stands on its own. It
    does not name the item through `base_item_id`: that column resolves within the row's own source
    by a settled decision (`resolved-item.ts` — one pack is never authoritative over another), and a
    Homebrew row naming the SRD's longsword would resolve to nothing. The player's changes are those
    cells, typed into fields — never read out of a sentence (prose is not data) — and the one line of
    what it does is `text_en`. A magic bonus (+1) is not one of the fields: the shipped `+N` rows
    carry it through `bonus_choice`, a question asked per instance, not a number on a row.
  - **The two ways in.** The Add list (`AddItemPopover`, the same `SectionedPicker` the builder
    mounts) gains a last line, "Make <search text>", and the inventory row menu gains "Make one like
    this…"; both open one form, which adds the saved row with `combat.inventory.add` once the
    content graph has reloaded with it. Phone: the form is the sheet the Add list already opens in.
  - **The share.** "Share with the table" sends the row as an offer. A player's app can send no
    `request` today (`wire.rs`: each side parses only what the OTHER sends), so a player's share goes
    to the GM, who hands it on the way a log record is handed on; the offer frame is closed and
    bounded like every other (one row, its cells capped). It arrives in the request bar with Read
    it, Decline and Take; Take writes it into the player's own homebrew and adds it. It lives as a
    temporary file while the table does. `internals/table-link.md` ▸ What crosses the wire gains it.
  Nothing is blocked on code: `inventoryEntry` already carries a player's own answer (`base`), the
  homebrew write path already exists end to end, and `resolveItem` already merges an authored row
  over a mundane one.
