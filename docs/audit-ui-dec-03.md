# Audit — the UI, for use (2026-12-03)

What a player meets on every screen: what is broken, cut off, unreachable, unclear, or takes more
steps than it should, and what the mocks do not cover. Read on `d8cbd3aa`, web build, three zones in
parallel: **A** the play screen in its three layouts (phone 393 and 320 with touch, narrow desktop
512 and 768, wide 1280 and 1536); **B** the roster, the builder and level-up (desktop 1024–1536);
**C** the compendium and its editor, Settings, the Table screen, translate, and a first start
(desktop). The builder and the compendium have no phone layout yet, so they were not read on a phone.

Each finding was reproduced by a Playwright drive against the running app, and carries the
measurement where one was taken. **blocker** — a task cannot be finished, or a number or a row is wrong; **major** — a real
player struggles or misreads; **minor** — friction and polish. A finding is closed in the commit that
fixes it, and its box ticks by the rule in `internals/work-artifacts.md`. The file is deleted, with
its line in `README.md`, once every box is ticked or the item has moved into a tracker.

## A · the play screen

- [x] **A1 · blocker · the turn controls are invisible in combat on every compact layout.** At 393,
      320, 512 and 768 the strip shows "Combat ON · Short · Long" and nothing else: `.turnbar` is a
      size container in a strip whose children do not grow, so its width is 0 (scrollWidth 228). Next
      turn cannot be tapped and still takes Tab. P2 and D4 draw the strip BECOMING the turn.
      **Closed:** in a fight the turn takes a line of its own at full width with the round on it, and
      the rests leave the strip; Next is under the thumb at 320–768.
- [x] **A2 · blocker · on the narrow desktop the weapon attacks are nowhere.** At 512 and 768 no
      column tab holds the attacks panel, Arrange offers none, and the "Attack → Attacks" row does
      nothing. D1 puts the attacks at the top of Actions.
      **Closed:** the Actions tab opens on the attacks, as D1 deals it.
- [x] **A3 · blocker · on a phone at 0 hit points the death-save controls overlap.** The popover is
      166px wide; the centre of "Death save" hits Failure 3 and "Heal · Temp HP" hits Failure 1. The
      top block says only "0 / 73".
      **Closed:** the 0 hit point block takes the popover's whole width, each control its own; the
      head that says nothing of dying moves to AT-ZERO-HP (`work/play-layout.md`).
- [x] **A4 · blocker · on a phone a tap that closes an overlay also acts on the row under it.** Tap
      outside the dice tray onto a spell: the tray closes and the spell is cast, its slot spent. Tap
      outside the log onto an attack: it rolls. P20 draws a backdrop that catches the tap.
      **Closed:** a finger's press outside a popover, a menu, the log or the tray only closes it.
- [x] **A5 · major · the phone dice tray.** The Roll button hangs below the tray over the tab bar;
      the line input is 7×20px; a 30×30 button carries no label. P20 has a full-width Roll.
      **Closed:** a menu stops above the phone's tabs and stays put while its own list scrolls; the
      line's advantage and ×2 buttons are named. P20's bottom sheet itself is PHONE-PLAY's.
- [x] **A6 · major · the phone's effect chips open nothing.** Hex, Bless and Poisoned are spans; off
      Mine, nothing says what an effect does or how long it lasts. P27.
- [x] **A7 · major · dropping to 0 adds or suggests no Unconscious, and concentration ends without a
      word**, at 0 hit points and when Rage starts alike. P38 says the notice names what ended.
      **Partly closed:** a drop to 0, a Rage or Incapacitated now names the spell concentration lost.
      the drop puts on Unconscious (variant A), as `internals/characters.md` says.
- [x] **A8 · major · the phone's hit-point popovers overlap**: Heal opens 35px under the first one,
      its header hidden.
- [x] **A9 · major · phone Spells does not say a cast cannot be paid for** until after the tap. P24.
- [x] **A10 · major · focus falls to `<body>`** after ending concentration, after damage to 0 and
      after a heal applied with Enter (768, 1280).
- [x] **A11 · major · the narrow desktop's hit-point popover takes no typing**: Enter opens it with
      focus on the dialog itself; the condition picker's arrows do not move.
- [x] **A12 · major · a concentration save owed pushes Short, Long and the clock off a phone's
      strip.**
- [x] **A13 · minor · log lines carry engine keys**: "deathSaves.successes 1 → 0".
- [x] **A14 · minor · touch targets off the known list**: end-concentration ✕ 10×10, the damage
      field 15×21, the damage-type button 24×20, exhaustion ± 25×15.
      **Closed:** under a finger the ✕ takes the chip's end at 24px, and the damage line and the
      exhaustion steps are 44px at any width.
- [x] **A15 · minor · the narrow desktop cuts the name** to "Karroth the Re" at 512 and 768; D1
      shows it whole.
      **Closed:** the name takes the line's free space first, and where there is none it wraps to a
      second line instead of an ellipsis.
- [x] **A16 · minor · removing an effect has no Undo**, and its duration is lost.
      **Closed:** the removal is said, and its Undo puts the effect back with the rounds it had left.
- [x] **A17 · minor · unnamed controls**: the duration stepper's +, short rest's hit-dice ±,
      `.pin-star`, the row-hold menu's top button.
- [x] **A18 · minor · light-theme text below 4.5:1**: teal 3.69 at 10px, gold 4.1–4.3 at 10–13px,
      the "·" separator 1.48.
      **Closed:** the light theme's teal and gold read at 4.9:1 or more on every ground they stand on,
      a separator is muted text, and the skip link is text on its surface in both themes.
- [x] **A19 · minor · Ukrainian tab labels touch at 320** ("Навички Предмети").
      **Closed:** the tab bar shares its room by the words' widths, each tab a finger wide at least.
- [x] **A20 · minor · notices are a toast over the hit points**; P37 puts them in the log's strip.
      **Closed:** in a narrow window a toast stands over the log's strip, above the tab bar.
- [x] **A21 · minor · the last-roll strip cuts the roll's name** ("Gr…") and shows Bless +1d4 with
      Bane −1d4 as "2d4".
      **Closed:** on a phone the name is a line over the numbers and the log cue is its glyph; the
      folded dice count each sign apart ("1d4 − 1d4").
- [x] **A22 · minor · "Tap any check…" is said to a mouse** on the desktop layouts.
      **Closed:** a mouse is told to click.
- [x] **A23 · minor · Dash and the other standard actions change nothing visible** out of combat.
      **Closed:** out of combat the press says what the action does instead of "action used". The
      three the app does not model (Dash, Disengage, Dodge) stay as `internals/actions.md` says.
- [x] **A24 · minor · unpinning a spell takes Arrange, the star and Done.**
      **Closed:** a pinned spell keeps its star outside Arrange, and the row's menu pins and unpins.
- [x] **A25 · minor · each ability tile, save and resource pip is a Tab stop** on the wide desktop,
      outside any F6 region.
      **Closed:** the abilities, each resource and the exhaustion pips are one Tab stop walked by the
      arrows; the combat block and the abilities are F6 regions.

## B · the roster, the builder, level-up

- [x] **B1 · blocker · a picker's card lists raw columns instead of saying what the option is.**
      High Elf: `SPELLS prestidigitation,detect_magic@3…`, `SPECIES ID elf`; Magic Initiate:
      `SPELLS TAUGHT 0:2,1:1`; a class: `SKILL LIST`, `ASI LEVELS`, `STARTING EQUIPMENT` as cells, its
      labels English in Ukrainian; a subclass card holds `CLASS wizard` and nothing about what it does.
      A subclass is picked blind.
      **Closed:** references read as names in the reader's language, the engine's columns are left
      out, a subclass lists its features by level. Left: "Caster full", "Category origin" and the
      proficiency words read as their cells; class and species names wait on the pack's `name_uk`.
- [x] **B2 · blocker · a 5e standard array with a score set back to "—" still creates**, at 8, with
      no todo.
- [x] **B3 · blocker · a 5.5e ASI taken with no ability chosen counts as done.**
- [x] **B4 · blocker · the 5.5e background's ability boost is never a todo**, so +3 is skipped
      silently.
      **Closed (B2–B4):** each is a required todo — array values not given out, background boosts
      not placed, an ASI slot's abilities not chosen — so creation waits for it.
- [x] **B5 · blocker · a built character speaks no language**, not even Common, in either edition.
      The species rows carry no language column (their languages stand only in `text_en`), and the
      Languages pane says "Chosen 0" with no count to reach.
      **Closed:** the 2014 species name their languages, 5.5e grants Common and two of choice, and
      the choices left are a todo. The 5.5e choice is not held to the Standard Languages table yet.
- [x] **B6 · major · leaving a level-up halfway loses it without a word**: no prompt and no draft.
- [x] **B7 · major · "Point buy" in a strict level-up wipes a played character's scores** to the
      point-buy floor; Strict blocks ± but not the method chips.
- [x] **B8 · major · at 1024 the inspector opens 2,750px below the click**, so a press shows nothing.
- [x] **B9 · major · "Choose 1 more Magic Initiate spell" opens the Wizard's list**, which is full,
      and the pane that says "pick them in Spells" has no way there.
- [x] **B10 · major · the starting kit arrives unequipped**: a Fighter's chain mail and shield leave
      AC 11, and no weapon reaches Attacks.
- [x] **B11 · major · the demo character opens level-up on six open todos.**
- [x] **B12 · major · a character is edited only through its "Level N" button**, whose hint says
      "Level up to 2"; at level 20 there is no way in at all.
- [x] **B13 · major · switching a draft's edition claims Human and Rogue have no match** in 5e;
      the check compares the edition, not the base id.
- [x] **B14 · major · a multiclass prerequisite is invisible while choosing**, and Strict takes the
      class without a word.
- [x] **B15 · major · rule to verify · the 5.5e Wizard is never asked for a spellbook**, only for 4
      prepared spells.
      **Moved:** the rule holds in both SRDs; the work is `work/mechanics.md` ▸ WIZARD-SPELLBOOK.
- [x] **B16 · major · the small pickers take no option from the keyboard**: Enter on a card does
      nothing, Take is 13 Tabs away, every grid cell is a Tab stop.
- [x] **B17 · major · focus falls to `<body>` after every roster delete or discard.**
- [x] **B18 · minor · the level stepper shows no focus ring; each skill costs three Tab stops.**
      **Closed:** every stepper's buttons ring on focus; the skills are one Tab stop walked by the arrows.
- [x] **B19 · minor · a second Escape neither closes the inspector nor clears its search.**
      **Closed:** Escape takes off one layer at a time — the card, the highlight, the search, then the
      inspector, the focus back on what opened it.
- [x] **B20 · minor · light-theme accent text at 3.5–3.8:1**, and a boosted score drawn in red reads
      as a penalty.
      **Closed:** with A18's colours, and a raised score is drawn in the positive colour.
- [x] **B21 · minor · Ukrainian mixes units and languages**: "30 фт (9.1 m)", the species line in
      English, the "ELVEN LINEAGE" eyebrow.
      **Closed:** feet, metres, pounds and kilograms are catalog words with the reader's decimal
      mark, a bare range in a list or an article included; the species line's size and type, a
      background's tools and the spell schools read in the reader's language, and the branch of a
      species is headed by its kind's word where the pack has no translation.
- [x] **B22 · minor · rule to verify · Magic Initiate takes a cantrip the character already has**
      without a note.
      **Closed:** RAW in both SRDs does not forbid it, so the pick is taken and a note says it adds
      nothing.
- [x] **B23 · minor · counters that say nothing**: "known 0/0", "Feats 0/0 slots" beside an origin
      feat, a 5.5e unarmed strike showing "Bludgeoning" without a number.
      **Closed:** a count with nothing to count is left out, and damage with no dice says its number.
- [x] **B24 · minor · the kit's weapon choice is a native select starting on "Base item not set"**,
      with no damage or properties.
      **Closed:** each weapon offered says its damage and properties, under "Choose one…".
- [x] **B25 · minor · copy**: "Create them" with no antecedent, "lineage" vs "Subrace" in 5e, an
      "ability boosts (5.5e)" chip on a 5e background, "Calligraphers Supplies".
      **Closed:** the sentences name what they mean in both editions, the boosts chip stands only
      where a background carries them, and a tool is its item's name.
- [x] **B26 · minor · drafts look alike in the roster**: no time, and "Discard this draft" without
      a name.
      **Closed:** a draft says how long ago it was left, and its discard names it.
- [x] **B27 · minor · the change preview leaves out senses and proficiencies.**
      **Closed:** a sense gained or lengthened and a tool, armor or weapon proficiency gained are rows.

## C · the compendium, Settings, the Table, translate, a first start

- [x] **C1 · blocker · the compendium list stops at 500 rows without saying so.** Spells end at
      Prismatic Wall and items after P, while the chip says 658 and 853; the rest are reached only by
      search (`rows.slice(0, 500)`).
      **Closed:** the list shows every row; 853 items render in a quarter of a second.
- [x] **C2 · major · "Only 5e" in Collisions hides every 5.5e copy**, the shipped row with it: a
      5e/5.5e pair is one article in two editions, not a collision. A plain fork lights an amber badge.
- [x] **C3 · major · Back leaves the compendium**: an entry replaces the history entry, and a linked
      row has no way back to its parent.
- [x] **C4 · major · an article lists engine keys and raw cells** (`SKILLS arcana,history`,
      `SAVES int, wis`, `OPTION OF class_feature:…`), labels stay English in Ukrainian, and no id is a
      link.
      **Partly closed with B1:** the keys and raw cells read as words, the labels in the reader's
      language. Left: no id is a link.
- [x] **C5 · major · the 2014 subclass names have no spaces** ("PathoftheBerserker"), in the content
      pack's `name_en`.
- [x] **C6 · major · the web's Settings ▸ Data says "Use Export"** and there is no character export.
- [x] **C7 · major · focus falls to `<body>`** after the palette, the editor's modes, a save, a
      delete, a theme clone and a linked row.
- [x] **C8 · major · Group, Filter and Edit compendium ignore Escape and the arrows.**
- [x] **C9 · major · Home and End do nothing in the compendium's search list and the palette**, and
      the list's scroll box is a dead Tab stop.
      **Closed:** neither scroll box is a Tab stop. Home and End stay with the search box's caret, as
      `option-walk.ts` ▸ `jumpKeys` settles after the editable-combobox pattern.
- [x] **C10 · major · facet chips show raw values** (`very_rare`, `epic_boon`, English schools in
      Ukrainian) and monster types split into "or small humanoid".
      **Closed:** chips and headings say their catalog words. **Moved:** the monster rows of two
      sizes are `work/content.md` ▸ STRUCTURE-FROM-TEXT.
- [x] **C11 · major · no edition toggle in an article or in search**: both editions stand as two rows;
      deleting a fork falls back to the other edition's row.
      **Closed:** a deleted fork lands on the row it was forked from; an article in both editions is
      one row and one search result, with a switch beside its title and a line naming what differs
      (variant C, `internals/content.md` ▸ One article, two editions).
- [x] **C12 · major · translate shows raw type ids, no edition on its rows**, opens English→English,
      and "reviewed" is not in the catalog.
- [x] **C13 · major · translate overflows at 1024 in Ukrainian**: the status control and the stat
      cards are cut.
- [x] **C14 · major · a deleted bundled theme cannot be brought back.**
- [x] **C15 · major · the editor's save and delete say nothing**, leaving with unsaved changes closes
      silently, and a homebrew row carries no mark.
- [x] **C16 · minor · type-chip counts ignore Shown editions, and small text fails contrast**
      (`.count` 2.22:1 light, 2.57:1 dark; `.edition-tag` 3.10:1).
- [x] **C17 · minor · Settings' tabs are buttons**: no arrows, no URL, and the Table pane is reached
      only by its link.
      **Closed:** the tabs are a tablist walked by the arrows, and the open one is in the address.
      The Table tab stands wherever the build has a table: the app asks at every start.
- [x] **C18 · minor · the language chip reads "UK"** — the United Kingdom to many — and stands in the
      corner of every dialog.
      **Closed:** the chip reads "Укр", "Eng". The dialog corner stays: `internals/ui.md` asks every
      full-screen dialog to carry the switch, for a reader who cannot read the language it opened in.
- [x] **C19 · minor · the topbar's moon and sun drop a custom theme.**
      **Moved:** `work/ui.md` ▸ THEME-FOLLOWS-SYSTEM, whose press switches between the two picks.
- [x] **C20 · minor · theme cards nest buttons in a `role=button`; the token editor says nothing about
      where a token is used.**
      **Closed:** a card's name is its button, its actions buttons beside it; each token says where
      it shows.
- [x] **C21 · minor · the editor says "Systems" where the field is "Editions", disables a menu item,
      and widens the page when it opens.**
      **Closed:** the Editor item with no article chosen stays reachable and says why it is blocked.
      "Systems" and the widening did not reproduce in any of the editor's modes at 760–1536: the
      field reads "Editions" and the page keeps the window's width.
- [x] **C22 · minor · empty sections still show** ("OPTION · Nothing here yet."), a monster subtitle
      ends in "·", and Ukrainian keeps "1d6 acid" and "60 ft".
      **Closed:** an empty linked table is its add button alone, or nothing where content is read-only;
      the subtitle drops its dot; a damage type reads in the catalog's words. "60 ft" is B21's.
- [x] **C23 · minor · the palette repeats its group headers out of order** and lists four pages.
      **Closed:** each type is one group, in the order its best match ranks, its heading from the
      catalog. The four pages stay: with an empty query they are the palette's whole use.
- [x] **C24 · minor · sixteen type chips are sixteen Tab stops; the compendium has no F6 regions;
      Shown editions refuses to turn off the last one without a word.**
      **Closed:** the type chips are one Tab stop walked by the arrows; the last shown edition says
      why it stays; F6 walks the types, the controls, the list and the article.
- [x] **C25 · minor · the Table's copy**: "the public relays of number 0"; a request prompt that
      Escape does not close.

## What no screen covers

- **At 0 hit points**: Unconscious, the concentration that ended, the effects still on. No notice
  for any end the player did not ask for (Rage, 0 hit points, a duration running out).
- **A tap outside a sheet** must not reach the row under it — only P20 draws it.
- **A phone strip with a concentration save owed**, and the phone's death saves beyond a photograph.
- **What a standard action does to the sheet** after the tap.
- **Editing a character** other than through level-up, and a level-up kept as a draft.
- **The builder between 1100px and a phone.**
- **Starting languages**: the rule and the count.
- **The roster**: search, sort, duplicate, rename.
- **About and attribution**: no screen states the SRD's CC-BY attribution; an article's footer says
  only `srd-2024 · CC-BY-4.0`.
- **Character export and import on the web**, the way back to the bundled themes, the compendium's
  history, a fork tied to the row it forks, and "Restore demo character" on an empty roster.

## Where the reading stopped

A 5e character in play; F6, drags and Arrange; Wild Shape, coins, rituals and upcasting; table
requests on a real table; the desktop-only panes (content updates, plugins, the data folder, file
watching); the content-health and drift dialogs; RTL; a screen reader; hover timing; a real phone.
