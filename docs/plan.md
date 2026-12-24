# Charnik — D&D Character Tracking System (Plan)

> Index doc. Companions: [testing.md](internals/testing.md) · [security.md](internals/security.md) ·
> [research/existing-generators.md](./research/existing-generators.md). Frontend UX pattern
> contract → [internals/ui.md](internals/ui.md) ▸ The UX pattern contract; live component inventory → generated
> [surface.md](./surface.md).

## Context

FOSS, **standalone desktop (Tauri)** app for
D&D **5e (2014) + 5.5e (2024)**. **Scope is a full character TRACKING system**, not just a
sheet generator. Three roles in one UI:
1. **Build & level-up** — create a character and advance it level by level.
2. **Play tracking** — live state during play (HP, slots, resources, conditions,
   concentration, rests, XP…).
3. **Compendium / database browser** — view, search, sort everything loaded from CSV.

Core intent:
- **Standalone desktop app (Tauri)** — the 99% use case; data is **local files on disk**.
  **Windows + Linux** (macOS ~free). **No HTTP server** → reaching your own data over LAN or remotely is **not** a
  goal; players linking their apps at one table is a layer of its own (`internals/table-link.md`). **Responsive** kept as a light nicety (window resize), not a phone-over-LAN driver.
- **Max simple, minimal over-engineering.** FOSS.
- Content stored in **CSV** (not a DB) — obvious, editable by non-technical users in
  Excel/LibreOffice. Ships **SRD-only by default**; adding more is **very easy**.
- User can do **everything from the visual UI** — never forced to touch files.
- **Localization** (UI + content), **EN + UK**, extensible to ANY locale incl. RTL.
  Locales are data-driven, never hardcoded.
- **3.5 OUT OF SCOPE.** 5e + 5.5e only.
- Stat-generator UX reference: the point-buy screens of existing generators

### Licensing basis
- 5e on **SRD 5.1**, 5.5e on **SRD 5.2.1**, both **CC-BY-4.0** (permanent, app-ok,
  commercial-ok; attribute). Default data = SRD only; excluded stuff (Beholder,
  Artificer, Aasimar…) not shipped — users add their own. WotC Fan Content Policy bans
  apps but is irrelevant (we use the CC route). Show attribution in the UI (About).
- **Three-layer repo licensing**: **code = MIT** (root `LICENSE`; keep the
  copyright notice, nothing else — AGPL-3.0-or-later up to 0.5.0, dropped because we don't
  oblige reusers to publish their code; no SPDX header per file, the root licence is the
  declaration) · **bundled data = CC-BY-4.0** (`LICENSE`
  + `ATTRIBUTION.md` in `charnik-content-srd`, WotC SRD credit) · **user homebrew = author-owned** (app
  relicenses nothing). Summary lives in root `COPYING.md` + README "Licensing".
- **Per-source license metadata**: every `source` carries its own `license` +
  `attribution` columns in the content model, so shipped SRD (CC-BY) and community/homebrew
  sources (any license) coexist and the About/Compendium UI can credit each correctly.

---

## Effects & modifier engine

The pivotal design: derived stats update automatically from species traits, class features, feats,
equipped items and conditions, and the player can see and trust what happened. It is a **bounded
vocabulary of interpreted data, never code in a CSV**, folded through ONE stacking pipeline, and it
is **removable** — the core computes base stats without it and every value keeps the same
`{value, trace, notes}` shape whether effects are on, off, or the module is deleted.

That is the whole of what belongs here. The normative spec — the token vocabulary, the L2 formula
grammar, the derive pipeline, the state model, and the reasons behind each — is
[`internals/effects.md`](internals/effects.md), with [`plugins.md`](internals/plugins.md) for L3 and
[`security.md`](internals/security.md) for why content is never executed.

## Feature requirements

### Calculators / automation
- Point-buy stat generator + standard array + manual/rolled.
- Ability modifiers auto; **proficiency + expertise** toggles on skills/saves.
- ASI from correct source per system (5e: species; 5.5e: background) + level-up
  ASIs/feats. **Feat/ASI slots are per-class at class-specific levels** (Fighter
  4/6/8/12/14/16/19; most 4/8/12/16/19; Rogue +10); prerequisites respected.
- **Free-feat mode**: default RAW; user may add extra feats at ANY level (house rule);
  RAW slots vs free additions tracked distinctly.
- Initiative, spell save DC, spell attack, weapon attack+damage — auto (via engine).
- **All passive senses** (Perception, Investigation, Insight, extensible) = 10 + mod
  (+prof/expertise, ±5 adv/disadv).
- **Carrying capacity + carried weight** — **optional (toggle)**: carry = STR×15×size
  (Tiny ×0.5, S/M ×1, Large ×2, Huge ×4, Garg ×8); push/drag/lift = ×2; over carry →
  speed 5 ft (5.5e core). **Variant encumbrance tiers** — separate toggle, **5e-only /
  optional in 5.5e**: STR×5 → Encumbered (−10), STR×10 → Heavily (−20 + disadv on
  STR/DEX/CON checks/attacks/saves). Size-scaled.
- **Metric in parentheses** next to imperial (ft→m ×0.3048, lb→kg ×0.4536).

### Character lifecycle (build → level-up → play)
- **Creation**: choose system, species, background, class, ability scores, etc.
- **Level-up flow** (first-class feature): advance a level → apply HP (roll/avg/fixed),
  new class features, ASI-or-feat at slot levels, new spells/slots, proficiency growth.
  Works for single- and multiclass.
- **Multiclass** (in scope, incl. spellcasting): ability prereqs, partial proficiencies
  on entry, HP per class, ASI count by total level, **multiclass spell-slot table**,
  per-class spell save DC / prepared lists, Pact Magic kept separate.
- **XP tracking** — **fully optional**: `play.xp` + a per-character `ui.levelingMode`
  (`milestone` | `xp`). In `xp` mode accumulated XP is tracked against the edition's own
  advancement table and the sheet marks a level as EARNED; taking it is the level-up flow, because
  a level asks questions only the builder can take answers to. Milestone mode ignores XP.

### Play-state tracking
- HP current/temp/max, hit dice used, **death saves**, exhaustion.
- **Spell slots used**, prepared/known management, **re-prepare on long rest**.
- **Resources** used (Ki, Rage, Sorcery/Channel/Bardic, item charges…) AND **custom
  resources** declared by homebrew (name, max formula, recharge: short/long/dawn/custom).
- **Conditions** (poisoned/frightened/prone/exhaustion…) that feed the effects engine.
- **Concentration**: track which spell; prompt on damage. (Aurora failed here.)
- **Active effects**: list of content/condition/custom effects currently applied, each
  with optional remaining **duration (rounds)**; a **round counter** advances and
  auto-expires them (see Effects engine).
- **Equipped vs carried / attuned (3 slots)** — equip/attune state drives AC, attacks,
  and effect bonuses.
- **Rests**: short/long rest actions restore HP / hit dice / slots / per-rest resources;
  5.5e long rest −1 exhaustion.

### Character sheet fields (verified vs official UA 5.5e sheet)
Identity: name, player, species, class(es)+levels, subclass, background, alignment,
XP/level, **size**, **photo**. Abilities + mods + saving throws; skills w/
prof/expertise; AC, **shield**, initiative, speed (ft+m); HP/temp/max, hit dice,
death saves; **proficiency bonus**; passive senses; conditions. **Heroic Inspiration is
deliberately NOT tracked**: the roller already lets a player amend any landed d20, which is the whole
of what spending it does, and a flag whose only effect is to unlock a second way to do that is a
control that earns nothing.
Attacks: name, atk/save bonus, damage & type, **mastery (Прийоми)**. Spellcasting:
ability mod, save DC, attack; slots (lvl 1-9, total/used); spells table (level, name,
casting time, **concentration/ritual/material К/Р/М**, notes, prepared/known). Inventory
w/ per-item weight → totals + (optional) capacity; **attunement (3 slots)**; currency
cp/sp/ep/gp/pp. **Optional appearance** (age, height, weight, eyes, skin, hair, marks).
**Notes** (free-form). UA official terms (CON = Статура) seed the `uk` locale.

**Separate sections — NOT one blob**: Class features · Species traits · Feats ·
Armor/weapon proficiencies · Tool proficiencies · Languages — each its own section.

**Attacks — proficiency model:** `classes` carry `weapon_profs`/`armor_profs` (normalized
categories + specific weapon ids). A weapon you lack proficiency with drops the proficiency bonus and
says so; worn armour you lack proficiency with blocks spellcasting and says so. A class that declares
no proficiency column stays proficient with everything — old homebrew is never wrong-downward.

### Compendium / browser
- Browse every content type. **Search respects active system, or across both** when the
  user picks "all". Sort/filter: spells by level/school/(class, casting time…); generic
  sort/filter elsewhere (groupings: level/school/source/A–Z + school/source facets + edition; the
  class and casting-time spell facets are an optional nice-to-have).
- **Content-health view** (Settings ▸ Books & packs): diagnostics over loaded content — broken
  references, missing translations, ID collisions, malformed rows. Valuable since content is
  user-edited.
- **Two-dimensional source filtering + collision resolution.** Settings ▸ Books & packs (per-source and
  per-file switches; a row shows iff its file AND its source are enabled) and ▸ Collisions (the same
  `type:id` overlapping an edition → keep-all / keep-one, the `collisions.json` resolution). It is
  browse-layer only — the loader's graph is untouched, so it is live and never drops data.
- **Settings ▸ Appearance.** Users author their own colour themes without a rebuild: clone a built-in,
  edit its tokens, export or import one as a file. Colours only — `internals/ui.md` ▸ Theming.

### Custom content types (add + persist via UI forms)
Species (+subraces), Backgrounds, Classes, Subclasses, Class features (per level),
Feats, Spells, Weapons (+mastery), Armor & shields, Gear (weight), Tools & tool profs,
Fighting styles & maneuvers, Languages, Conditions, Damage types/schools, Skills,
**Effect packages** (`effects.csv` — predefined buffs/debuffs feeding the effects-panel
catalog; carry bounded-vocab `effects` + optional default duration), optional Magic
items. Each may carry **effects** (bounded vocab).

### Roster, dice, logging, runtime switches
- **Roster**: manage many characters — list/create/duplicate/delete/search.
- **Dice roller** (in scope): roll with computed modifiers (attacks/saves/skills/damage),
  adv/disadv.
  - **3D physics dice — DEFERRED, not dropped.** An off-the-shelf overlay
    (`@3d-dice/dice-box` — WebGL/BabylonJS + wasm physics, themeable, returns per-die results) on the
    roller's seam, **off by default** and especially gated on the web demo, because the bundle is
    heavy (WebGL + wasm + textures). **Variant A: the physics engine owns the rolled
    number** (maintainer: *"нам не треба детермінізм"*), which drops the hard part of forcing a 3D
    roll to land on a pre-computed RNG value. **What that must not break:** `rules/dice.rollFormula`
    is not deleted — a roll resolves through a result *provider* (`dice3d` when the toggle is on,
    else `rollFormula`), so the fallback path (web, toggle off, headless), the dice tests, and every
    downstream consumer (`log.jsonl`, damage totals, HP) keep working off the same integer.
- **Change-log** (in scope): optional per-character event history (leveled up, took
  damage, spent slot…), stored as **append-only `log.jsonl`** (NOT in `character.json`,
  so it doesn't bloat it; capped/rotated).
- **Runtime switches, no restart**: language · **active system (5e↔5.5e) for browsing/
  creation** · theme (light/dark + custom). **Live CSV reload** via file watcher
  (debounced; manual refresh fallback).
- **System is a property of the CHARACTER, not a free toggle.** A built character is
  **bound to the system it was created in** (stored in its JSON) and always renders in
  it — you don't reinterpret a 5e character as 5.5e. The active-system switch only sets
  the **compendium/creation** context. **Converting a character between systems is OUT
  of scope** (mechanics differ too much); a character stays in its system.
- **The web demo carries everything a browser allows**: it saves, it
  installs as a PWA, it fetches packs and it sits at a table, rather than staying a read-only
  preview. Where a browser cannot do what the desktop does, the demo says so instead of hiding the
  feature. The work is DEMO-FULL and TABLE-LINK-WEB (`work/release.md`).
- **Accessibility baseline (in scope)**: proper **keyboard navigation** from the start —
  correct **Tab / Shift+Tab** focus order, visible focus, ARIA roles/labels; **command/search
  palette in two scopes — `Ctrl+K` = GLOBAL** (all content + every character) and
  **`Ctrl+Shift+K` = LOCAL** = search the **active character's OWN content** (their spells,
  items, features, actions, conditions, notes) — a "find on this character", NOT page-text
  search; it's only list-heavy on **Spellbook / Inventory / Compendium**, which additionally
  get an **inline list filter**. **Only the GLOBAL search sits in the header**; the
  **local/view search lives INSIDE the view** (the list's own search/filter box, e.g.
  Inventory's item filter, the Spellbook search) — `Ctrl+Shift+K` just focuses it; it is NOT
  a header button. **Views switch** via a **tab bar** (Profile · Combat · Inventory · Build),
  `Ctrl+Shift+1..4`, or the palette. On the play screen, `Ctrl+1..9` go to panels.
  **All shortcuts match the PHYSICAL key (`e.code`, e.g.
  `KeyK`/`Digit1`), never `e.key`** — so they work on any keyboard layout (Cyrillic etc.),
  not only English. (Also: every internal link/navigation, incl. the palette's `goto`, must
  prefix `base` from `$app/paths` or it 404s under the GitHub Pages subpath.)
  **Every scrollable/selectable list is
  arrow-key navigable**: ↑/↓ move a highlighted item, **Enter activates it (identical to a
  left-click)**, Home/End jump, type-ahead where useful — applies uniformly to the command
  palette, spell/attack lists, roll log, compendium, and every dropdown. Cheaper now than
  retrofitting; UX pattern contract in `internals/ui.md`.
- **Content-pack sharing (in scope)**: export a whole **`source`** as a portable set
  (its CSVs, optionally zipped) so users can share homebrew packs; import re-uses the
  collision/health flow. (Distinct from per-character bundle export.)

---

## Implementation order

**The open items live in [`docs/work/`](work/), one file per subject; this section is the ORDER they
are done in.** A wave names items, never files — an item moves between waves as priorities change,
and its file does not move with it.

| file | what is in it |
| --- | --- |
| [work/roller.md](work/roller.md) | the roller and every surface a roll appears on |
| [work/ui.md](work/ui.md) | screens, the builder, accessibility, UI copy |
| [work/play-layout.md](work/play-layout.md) | the play screen's layout at each width, pins, the table's place on it |
| [work/mechanics.md](work/mechanics.md) | rules core, effects, features, resources, play state |
| [work/content.md](work/content.md) | shipped rows, converters, packs, versioning |
| [work/authoring.md](work/authoring.md) | compendium editor, homebrew, drafts, translation |
| [work/code-quality.md](work/code-quality.md) | repo-wide typing, lint, refactoring debt |
| [work/release.md](work/release.md) | packaging, distribution, dependencies |

The order the maintainer and Claude are actually working to. Wave = a coherent chunk, not a sprint,
named after what it does rather than numbered — the order is this list's order, so a wave that
closes leaves the list and nothing else is renamed. The SEQUENCING REASONS matter more than the
position and are given per wave, because most of them were learned the hard way.

- **The release gate — three clauses, and they stand for every version.** What blocks a release is
  **a number we know to be wrong**, **a path a user can start and cannot finish**, and **shipped
  content that visibly does nothing**. A release that ships with one anyway says so in the changelog
  rather than letting a player hunt for it.
  Half the gate is automated, because what a hand pass found twice running was the same thing — a
  mechanism built and never given its first consumer, the worst kind of done, since the suite is
  green and the player sees nothing. Two assertions over the shipped packs hold it now: **every
  effect KIND has a shipped row** (with a pinned list of the two that legitimately have none, each
  carrying its reason), and **every shipped token names a TARGET the sheet consumes**. Losing the
  last user of a kind fails loudly instead of quietly.
  **An absent feature is not a wrong number**, and blocks nothing. `versatile:1d10` ships on every
  weapon and is read by nothing; the Champion's crit threshold cannot be got wrong because the app
  never decides a crit at all. Each is a grip or a choice the PLAYER makes, so each wants state and a
  control before it can mean anything.
- **What a release runs before it is cut** is the routine, not a wave: `work/release.md` ▸
  AUDIT-DRIFT, the full `pnpm lint:typed`, the version in three files (`package.json`,
  `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, with `Cargo.lock` following) and the
  changelog's top heading. Open work a release ships without is named in that release's changelog,
  where a player would look for it.
  **A version is a release or a `-pre`** (`tools/app-version.mjs`; `tests/app-version.test.ts` holds the
  files and the changelog's top heading to it):
  - **`0.10.0`, a release**: one commit, for everyone. A patch number carries fixes and small
    improvements, a minor one new things for the player. There is no beta: a fault found after a
    release is the next patch.
  - **`0.10.0-pre`, every other commit of `main`**, the web demo and any trial file: named by the
    release it leads to, so it never claims to be the one before, and semver ranks it below the one
    the updater then offers. `release.yml` refuses it. Settings and a bug report show its commit,
    `0.10.0-pre (1a2b3c4d)`, with `changed` where the tree held more than the commit.

  The commit after a release sets the next patch's `-pre`, and the first new thing for the player to
  land raises it to the next minor's.

  **An urgent fix while `main` says `0.10.0-pre`.** Where what `main` holds is fit to ship, release it
  as `0.10.0`; the plan for that number moves to the next. Where it is half-built, the fix is
  committed to `main` as always and released from a branch that lives for that one release:
  1. `git switch -c patch-0.9.2 v0.9.1`, then `git cherry-pick <the fix>`.
  2. Version `0.9.2` and a `## 0.9.2` changelog section there; the gate; push the branch.
  3. `release.yml` run on that branch. It takes the content repo's newest commit, so where the packs
     moved on in a way the old app cannot read, pin the `ref` of that checkout on the branch.
  4. The `## 0.9.2` section copied into `main`'s changelog under `0.10.0`. The branch is deleted, never
     merged: the tag keeps its commits, and `main` has the fix and stays `0.10.0-pre`.

- **0.9.0 · a table can play levels 1–4 together.** Every SRD class and
  subclass works through level 4 in both editions, and players can sit at one table across their
  own apps. **The UI comes first**: the table is built on screens that have
  stopped moving. Two parts, in this order.

  **Part 1 · the whole UI, a release gate.** Every open item in `work/ui.md` and
  `work/play-layout.md` closes, design decisions and verification included, at wide and narrow
  desktop and phone-width web, with keyboard, mouse and touch where they apply. Every new surface
  follows the keyboard standard (`internals/ui.md` ▸ Accessibility).
  **This queue is where a session starts.** With no task named, take the FIRST entry that is not
  done, read its item in its tracker, and work its **Left:** — nothing further down the queue, and
  nothing from Part 2, before it. An entry is done when its item's box is `[x]`; an item whose only
  **Left:** is a maintainer's check is done for the queue, and the check waits in the list below it.
  The order is dependency order: a later entry builds on what an earlier one settles.
  Every entry of this queue gates 0.9.0, whichever tracker files it — `roller.md` and `release.md`
  ones included: the playtest's reports close before the release.
  1. **CATALOG-SCREENSHOT**, which the AppImage catalog requires.

  **The maintainer's checks** — what no harness reaches, collected so a session does not wait on
  them: COMBAT-RAIL's border dragged with a mouse and the rail's look on an installed build; the
  larger text sizes on the installed desktop app (Settings ▸ Appearance); the dice tray's `type ⌄` and
  `effects ⌄` and a type pill's × under a finger; ONBOARD's pick among
  `design-preview/onboard-tray-variants.html`; on a
  real phone or tablet, the head scrolling up to its one line under the finger with no jolt, the top bar drawn out of the screen's top edge and slipping back when let go short, both with the system's animations off, the tab bar in sight with Chrome's address bar shown, a swipe sideways changing the tab, a drawer drawn down and closed by Back, the dice tray's drawer above the keyboard on Android and on an iPhone, and no autofill bar (key, card, place) over the keyboard while typing in the tray's line, what the head opens — the rests, the hit points' pad — dropping from under the head, a new deploy offered by the standing Update notice and taken over by its press, a dice-tray pill held, carried and let go under a finger, a mouse on a tablet lighting what it hovers and a tap leaving nothing lit, a tap inside a draggable row pressing once and the slot and resource
  steppers — one 32px capsule — under a thumb, a held row's hint standing above it clear of the finger, the volley strip scrolled sideways by a finger, a bard's Bardic Inspiration row and its used mark, and the 32px floor the pills, selects and search field take under a
  finger (PHONE-ROUTES); a
  survey of players on how TABLE-LINK-LOG hides one roll of an action; the catalog's test of 0.9.0 for CATALOG-SCREENSHOT;
  PICK-CONTROL-STUDY's session with players; a GM's table requests on a real table, where each
  join asks a native question a person answers; the app read with a screen reader, and its hover
  timing felt by hand; on an iPhone, whether Safari keeps the
  web build's data past seven days without a visit once it is added to the Home Screen or its
  storage is persisted (DEMO-FULL); the live table driven once on SvelteKit 3, whose two native
  questions a person answers (KIT3-DRIVES); a touchpad on the installed app, that no scroll area
  pulls past its ends (`internals/ui.md` ▸ Accessibility). What only a Mac
  can answer is in `work/mac.md`, and 0.9.0 does not wait for it.

  **Part 2 · a table, minimally.** TABLE-LINK-MVP, the smallest table worth sitting at, to the
  specification in `internals/table-link.md`: a GM hosts and players join with approval outside
  the webview; the GM sees each player's sheet live (hit points, AC, conditions, saves); the GM
  asks for an ability check, a save or a skill and sees the roll land; damage a GM sends arrives
  raw with its type and the player's app applies its defenses. No chat, no maps, no initiative
  order. Then TABLE-LINK-FIELD: two real networks. **TABLE-LINK-FIELD does not block
  0.9.0**: the release carries the table, and its drive is made on that installed release, since it
  needs a second device and a second person.
  **The 0.9.0 table is desktop players.** The mobile build comes only once
  the base engine supports the SRD through level 20 (the 5–10 and 11–20 waves below), which is
  TABLE-LINK-PHONE. The web demo at a table does not wait for it: after TABLE-LINK-MVP, the
  order is TABLE-LINK-LOG with TABLE-LINK-REMEMBER, then TABLE-LINK-WEB, then DEMO-FULL.

  **Deliberately not in a wave:** RULES-TEXT, which is transcription from the SRD.

- **0.10.0 · the GM's screen redesigned whole** (TABLE-LINK-GM-SCREEN), **and onboarding begun**
  (ONBOARD), a piece at a time, the dice tray first. A character's name offered at random
  (NAME-RANDOMIZER). The compendium drawn again (COMPENDIUM-REDESIGN), numbers explained without tokens
  (NUMBERS-IN-WORDS), a spell slot's mark that is not the action's (SLOT-MARK), sorting inside Mine (MINE-SORT), and translating on a phone (TRANSLATE-PHONE).
  The SRD converted whole by a producer sibling (SRD-CONVERTER), with the facts the packs still hold
  only as prose — a monster's two sizes, an Armor Class's note, a 5e Dragonborn's ancestry.
- **Levels 5–10, after 0.9.0 — a wave of its own.** It opens with ITEM-AT-THE-TABLE, picked and
  described and moved out of 0.9.0: the GM hands an item over the same table
  link the wave's spells travel on. The mechanisms the middle levels lean on, read
  feature by feature: a spell cast on SOMEONE ELSE (E4 — Bless on three allies; with the table link
  the effect can travel to the ally's app, so it is designed with TABLE-LINK, not after it) ·
  COMPANION (Faithful Steed, the Chain familiar, the summon spells) · a spell held outside the class
  list (Magical Secrets, A17's Book of Shadows) · a choice made at the cast (E4 — Enhance Ability,
  Protection from Energy, Enlarge/Reduce) · a feature asking for a WORD (Fiendish Resilience,
  Elemental Affinity — FEATURE-PASSIVES) · SCOPED-BONUS's class and school scopes (Empowered
  Evocation, Potent Spellcasting) · damage taken by halves (Uncanny Dodge, Evasion — the table link's
  raw incoming damage is where they prompt) · Brutal Strike, Cunning Strike and the other dice a
  hit can spend · and pools beside a feature's `spells` (Wholeness of Body, Dark One's Own Luck, Sorcerous
  Restoration, Tireless, Divine Intervention, Contact Patron). ACTION-OPTIONS turns these features
  into buttons using the pool-free executor.
- **Levels 11–20 — a wave of its own, cheaper than it looks.** About a third is content on tokens
  that exist (Primal Champion's and Body and Mind's raised caps, Improved Divine Smite's and Radiant
  Strikes' typed +1d8, Stroke of Luck and Greater Divine Intervention as pools, the Hunter's later
  choices as options). The mechanisms: a pool per SPELL (Mystic Arcanum, Spell Mastery, Signature
  Spells — built once, for all three), dice rolled at their maximum (Supreme Healing, Overchannel),
  EXCEPT-DAMAGE (Superior Defense and Empty Body are its second and third cases), Relentless Rage's
  rising DC at 0 hit points, Hunter's Mark as a spell a feature strengthens (Foe Slayer, Superior
  Hunter's Prey), the 2024 epic boons' remainder.
  **Then the phone path for players**: after the engine is whole, not before
  (`research/adoption-friction.md` ▸ Where we lose ▸ 5).
  **The waves cross-link, which is why they are named here and not merged:** a feature's `spells`
  (0.8.2) carries CIRCLE-OF-THE-LAND, SPECIES-SPELLS, the free casts of the middle levels and Words of
  Creation; the per-spell pool is Mystic Arcanum's; COMPANION serves Faithful Steed and Dragon
  Companion; TABLE-LINK carries spells on allies, auras, Cutting Words and the incoming-damage
  prompts.
- **The content-shaped work**, once the app stops moving under it: N2's three kinds of class feature, with
  FEATURE-PASSIVES naming the passive kind. MASTERY-HALF's tail sits here: the properties whose
  rule is still only text. A17's tail sits here too: a Tome warlock casts rituals, and the Book of
  Shadows' own two are still text. So do Mystic Arcanum, SCOPED-BONUS's class and school scopes and E4.
- **Deliberately in no wave:** RTL-READING, which waits until the screens stop changing;
  PICK-CONTROL-STUDY, which waits for five players while the shipped rendering stands;
  DISTRIBUTION-EXPANSION (the 1.0.0 pre-release, its own session, blocked on
  accounts, not on code), WEB-DEMO-ORIGIN (asked of the maintainer before the 1.0.0 release),
  ANY-HOST-PACKAGE-DISTRIBUTION (post-1.0), COMPANION (four design answers
  await sign-off) and everything in `work/mac.md`, which waits for somebody with a Mac.

## Verification
Automated coverage and conventions live in [testing.md](internals/testing.md) (run
`pnpm test`). Manual acceptance per feature: live switches (no reload); sources
(2nd CSV, homebrew folder, toggle off, collision resolve); live reload (edit CSV on
disk); portability (move JSON to fresh install → renders + flags missing; bundle opens
anywhere); play loop (damage → rest → restore; concentration; level-up; multiclass
slots); sheet (effects panel auto-vs-manual, photo, weight+metric, capacity toggle,
print/export).
