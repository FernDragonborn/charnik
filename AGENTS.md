# Charnik

Charnik is a character tracker for D&D 5e (2014) and 5.5e (2024). It is FOSS, runs standalone as a
Tauri desktop app with a free web demo beside it, and keeps every rule the game needs as plain CSV
the user owns and can edit in any table processor.

It is a full tracking system, not a generator: build and level up a character, play them (HP, slots,
resources, conditions, concentration, rests), and browse a compendium over everything loaded.

## What Charnik must never stop being

Five things the product is. A change that erodes one of them is wrong even when it is convenient.

**The data belongs to the user.** Content is CSV in folders they can open, edit, and share. There is
no database, no account, no server of ours — the desktop app talks to the filesystem, and to the
network only where the user said so: a pack or an update it fetches, and a table they opened or
joined, app to app (`docs/internals/table-link.md`). A user who deletes Charnik keeps their
characters.

**Every number can explain itself.** The rules core returns a value plus the trace that produced it —
each `{source, op, amount}` contribution and every rule note or block. Never a bare number. The UI
can explain any stat on hover because the core hands it the reasoning.

**Mechanics are data, never code.** Auto-calculation flows through one stacking pipeline fed by a
bounded effect vocabulary. Effects are interpreted, never evaluated: there is no `eval`, no DSL that
executes, no code in a CSV cell. An unknown effect degrades to text plus a manual modifier and is
surfaced — never silently dropped.

**Two editions, one engine.** 5e and 5.5e share a core with per-system overrides, switchable live. A
character is bound to the edition it was built in and always renders in it; the global switch only
sets the browsing context. Converting a character between editions is out of scope.

**Everything is doable from the UI.** Adding content, enabling sources, resolving collisions,
switching language, system, or theme — all in-app, all live, no restart, no file editing required.
Editing the files directly still works and is picked up in real time.

## How we think about it

Prefer the smallest model that makes the correct behavior unsurprising. Do not preserve complexity
because it is already there, and do not add machinery because it looks architecturally serious.

The rules are RAW by default and RAI where RAW is ambiguous, self-contradictory, or an obvious
artifact of a huge ruleset — but say which one you followed, and where the two diverge as a real table
choice, offer both instead of picking. Charnik is a tool, not an enforcer.

A proven library beats hand-rolled code. Do not ration dependencies and never argue from dep count.

**The question is never WHETHER, only WHEN.** A rule the game has, Charnik will have. So a tracker
item says what it costs and where it sits in the order — it does not argue that a mechanic might not
be worth having, and "only one row needs it" is a scheduling fact, not a reason to leave a number
wrong. When something looks too expensive to build, SIZE it before saying so: read the code and count
the lines. An estimate from memory that talks a feature out of existence is the failure this rule
exists to stop.

Treat what follows as good defaults rather than law. If a rule here fights the task in front of you,
say so out loud and get a human sign-off instead of quietly breaking it.

## A small glossary

- **you** — the agent reading this file and changing Charnik.
- **we, us, the maintainers** — whoever is building Charnik and directing your work. That is who you
  are talking to. Everything here is written for the role, not for a particular person.
- **the user** — a person playing D&D with Charnik. Not a maintainer.
- **article** — one content row as the compendium presents it (a spell, an item, a species).
- **source** — the book or pack a row claims (`SRD 5.1`), kept exact for attribution and shown to
  users as a friendly label (`D&D 5e`).
- **`type:source:id`** — a row's effective identity, so the same `id` from two sources coexists,
  and a `shield` spell does not collide with a `shield` item.
- **pack** — one folder under `content/`, discovered by scanning, describing itself in-band.
- **token** — a raw effect **string**. It becomes an **effect** (`ParsedEffect`) once `parseToken`
  turns it into an object. String-form names say token; object-form names say effect.
- **system** — `5e` or `5.5e`. Also called an edition when talking about content.
- **build vs play** — a character's definition versus its runtime state. The schema keeps them apart.
- **trace** — the provenance a computed value carries.

## The ways to hurt yourself

**Inventing game data.** Never author a spell, item, stat, cost, or mechanic from memory. Game data is
transcribed from a real CC-BY SRD source, and the row count of what ships is asserted rather than
trusted. Schema tests validate shape, not truth, so a hallucinated damage die passes every gate you
have and poisons the app. Need a dataset? Fetch it.

**Naming a repository that is not this one or `charnik-content-srd`.** Refer to any other sibling by
its role alone — the rule is under "The content lives in another repo".

**Reading a number out of prose.** Nothing in `src/` mines `text`/`text_<locale>` for a value. A die,
a damage type, a category — it comes from a declared column or it does not exist, and a missing column
shows as missing rather than as the first number the paragraph happened to contain. There is no
exception: the SRD *is* prose, so whatever turns it into columns has to mine it, and that work
happens in a producer sibling whose output a human reads as a CSV diff. Nothing in this
repository does it. `prose-is-not-data.test.ts` guards the usual shape; `docs/internals/content.md`
has the rule.

**Pushing.** Commit whenever you have a meaningful, verified checkpoint — straight to `main`, this
project does not use feature branches. That covers BOTH repos: a content change is a commit you make
in `charnik-content-srd` yourself, never a question and never something you leave dirty for us to
find. Pushing is the one git action that needs explicit permission in the current turn, and a single
"push" authorizes that turn only.

**Killing by a name.** Never `pkill -f` or kill a PID found by matching a name or a path: other servers and
other agents run here. Kill what you started, by the PID you kept or the owner of your port.

**Skipping a re-stamp.** After hand-editing a content CSV, run `pnpm restamp <file>`. The
`#content-hash` is not decoration: a file whose body no longer matches its stamp is treated as the
user's own, so seeding and every pack update skip it forever. A missed stamp freezes that file on disk.

**Hardcoding a colour or a size.** Charnik ships user-authored themes, so a literal hex or px is a
spot that stays wrong under someone's theme. Style only through the tokens in `styles/tokens.css`; a
genuinely new shade is a semantic token added to both theme blocks. Stylelint guards colours and the px
of font sizes, radii and borders; spacing (`--space-*`) and control and icon sizes (`--size-*`) are on
you. A layout width and a value inside `@container`/`@media` stay literal.

## Hit every surface

The most common defect here is a change that works on the path you tested and is missing everywhere
else. Before calling something done, walk this list and say which entries applied.

- **Systems.** 5e and 5.5e. Rules tests are parameterized over both, and the known divergences (ASI
  source, weapon mastery, encumbrance, over-capacity) are asserted, not assumed.
- **Platforms.** Desktop (Tauri) and the web demo differ *only* at the `Storage` seam. Nothing above
  that interface may import Tauri; on web there is no file watching and no folder picker.
- **Locales.** UI strings come from runtime catalogs; content carries `name_<code>`/`text_<code>`
  columns with English fallback. Never hardcode the locale list — discover it. Support RTL via `dir`.
- **Themes.** Dark, light, and whatever a user wrote. See above.
- **The effects module.** It is optional and removable. Core computes base stats with no dependency on
  it, and the `{value, trace, notes}` contract is identical whether effects are on, off, or the module
  is deleted. Core tests must not import it.
- **Both editions of a row.** An article that exists in both gets an edition toggle in the view and in
  search; they are two rows grouped by base slug.
- **Reverse states.** If you added a way in, add the way out and the way to see it. A one-way door is
  a bug.

## The content lives in another repo

The shipped SRD content is its own repository, `charnik-content-srd`, cloned as a sibling of this one
(`README.md`; another location goes in `charnik.dev.json` or `$CHARNIK_CONTENT`). Content edits are
commits there, app code is commits here. **`tools/content-repo.mjs` is the one seam that knows where the
content is**: never hardcode a content path. `docs/internals/content.md` ▸ The content repo has the rest.

**Charnik is more than these two repositories.** Every one is a sibling directory named
`charnik-<role>`: `charnik-content-<name>` is a content pack, any other is tooling that PRODUCES or
maintains content. **Scan the parent directory for `charnik-*` before assuming this repo is the whole
project.**

**What may cross into `charnik-content-srd` is only SRD-derived content.** Its `ATTRIBUTION.md` and
CC-BY licence assert the provenance of every row, and both are public, so a row from anywhere else makes
two shipped files untrue. Anything else is a user's own homebrew folder, which the app already loads.

**Name only two repositories anywhere in this one: `charnik` and `charnik-content-srd`.** Every other
sibling is "a producer sibling" or "another `charnik-*` repository": never its name, its contents, its
origin, or what it reads. **This repository is public and git history is permanent.** When you cannot
describe something without naming it, describe less. The rule covers everything that lands on disk here
— docs, code, comments, commit messages, fixtures, config, branch names — and in the content repo too.
Work notes about a sibling belong in that sibling.

## Where code lives

- `src/lib/rules` — the pure core. Every piece of D&D math, framework-agnostic, node-testable, with a
  small shared base and per-system overrides. No Svelte, no effects import.
- `src/lib/effects` — the removable module: `token-parser.ts` and `apply.ts` (the bounded vocabulary),
  `expression-parser.ts` and `expression-evaluator.ts` (value expressions), `dependency-graph.ts` (the
  one resolve stage), `plugin-*.ts` (the sandbox). It joins the core at exactly one seam,
  `applyEffects`.
- `src/lib/play` — play-state actions: pure `(character, intent, ctx) → outcome`, no Svelte, no
  toast. A view-model builds the intent and carries the outcome out.
- `src/lib/content` — loading, merging, validating, hashing, and writing CSV.
- `src/lib/storage` — the `Storage` interface. Tauri fs at runtime, node/in-memory in tests, IndexedDB
  on web. All file IO goes through it.
- `src/lib/components`, `src/lib/styles` — shared components and the one global stylesheet.
- `src/routes/<view>` — a view is a thin shell: a typed view-model class named after itself
  (`CombatVM` → `combat-view-model.svelte.ts`), exported as a singleton, plus pure sibling helpers.
  Components read `const x = $derived(vm.x)` and write through `vm.*`.

## Working on it

`pnpm dev` · `pnpm test` · `pnpm lint` · `pnpm build` · `pnpm check` · `pnpm lint:typed:changed` ·
`pnpm tauri dev` (needs Rust) · `pnpm sweep:rust` · `pnpm restamp <file>` · `pnpm loc` ·
`node tools/surface.mjs`.
Full tool notes: `docs/internals/tooling.md`.

**Reuse before you write.** Before writing any code in `src/`, regenerate `docs/surface.md`
(`node tools/surface.mjs`, well under a second) and grep for the concept — a CSS class, a formatter, a
helper. A shared class lives in exactly one place; a shared control is one component. If something close
exists, extend it rather than forking a scoped lookalike.

**While you work, run only the test files that cover the change** (`pnpm vitest run <file>`); the
machine is in use by someone else at the same time. `pnpm test:webkit <file>` joins it for focus,
touch or `sticky`, and `shot.mjs` takes `--filter=<state>`.

**Run the whole gate once, when the piece of work is finished, before its commit**:
`pnpm test && pnpm check && pnpm lint && pnpm build`, about two minutes. Several commits cut from one
verified tree need one run, and an edit to a comment or a doc after it needs `pnpm lint` alone. Never
commit code on a subset: `pnpm check` is the only one that type-checks, `pnpm build` the only one that
catches a build or prerender failure.

**If you would WAIT for it, run it in the BACKGROUND.** Never edit a file while a run that reads it is in
flight, and never commit on a run you have not read.

Run **`pnpm lint:typed:changed`** (~15 s) as you work too, and full `pnpm lint:typed` (over eleven
minutes) only before a release: it alone sees a floating promise in a caller you did not edit.

## Verifying

**Render it and look.** Visual work is verified by a screenshot, never by describing it, and is never
unverifiable: the harness is here. `tools/visual/shot.mjs` pixel-diffs the covered states; for any other,
write a one-off Playwright script inside the repo, look at the PNG, delete the script. One red run is not evidence: re-run first.

**Reuse the `pnpm dev` that is already running**: another one takes a new port, and the screenshot is
then of a server that is not the one you changed. `docs/internals/tooling.md` ▸ Visual regression has the
flags, the ports and the traps.

**Filesystem and network work is verified on the real desktop app.** A `MemoryStorage` test proves
nothing: fakes overwrite happily, while Windows refuses to rename a directory onto an existing one. Write
a `/dev/<name>` probe that asserts on mount and writes a report into the data dir, open the app on it,
read the report (`docs/internals/tooling.md` ▸ Verifying on the real desktop app).

**Who signs the work off.** A node test, `shot.mjs`, a Playwright drive and a `/dev/` probe are yours to
run and yours to CONCLUDE from: evidence from any of them closes the item without waiting for us. What
stays ours is what no harness can reach: a drag, hover timing, input methods, and the final look on a
real install. A keyboard path is not one of them — drive it.

**Screenshots go in `design-preview/`**, never the repo root or a temp folder. It also holds the
`*.html` design mocks: when a view has one, **bake it faithfully** and wire live data onto it. The mocks
are tracked and public, so a path or a name in one is a placeholder. **A mock is never deleted**: built or
rejected, it moves to `design-preview/archive/`. When a design choice is open, offer two or three
**rendered** variants.

## Taste

- Comments carry **why**, not what. If a name cannot capture a function's essence, it is doing too
  much — split it, don't comment around it. A comment is not a changelog; git holds that.
- Comments and documentation do not carry any historic data. We have a git for this purpose. All
  records must be written in present time.
- A decision is stated, never attributed: no "the maintainer's call", no who decided or when.
- Names are verbose and self-evident, in code and in CSS. `rollDie(sides, rng)`, not `one(...)`.
  A module that exports one class is named after that class. **Markdown files are kebab-case**
  (`work-artifacts.md`, `rules-core.md`) — the only exceptions are the root files an ecosystem
  already spells for us: `README`, `CHANGELOG`, `LICENSE`, `COPYING`, `AGENTS`, `CLAUDE`.
- One name per fact everywhere. Only the case convention may differ (`is_bloodied` ↔ `isBloodied`).
- Everything is typed, with no escape hatch. If a value can be absent, model that deliberately rather
  than reaching for `T | undefined`.
- Compare against named constants, not bare string literals, and replace one the moment you touch it.
- Related state is one typed object, not a spray of fields. Five positional parameters means a type.
- A data column expressing a policy or kind is an open enum, never a boolean. Rules grow a third case.
- Errors are handled or surfaced, never swallowed. A deliberate best-effort swallow says why.
- `$derived` is pure; anything that acts belongs in `$effect`.
- Small local duplicates are worth extracting.
- Discover by scanning a folder; let each artefact describe itself. No manifest sidecars.
- Identify anything shareable with a GUID, not a local counter.
- Shortcuts match the physical key (`e.code`), and every internal link goes through `resolve()`.
- Imperial first, metric in parentheses. Ukrainian UI copy uses the formal «ви».
- Accessible from the start: focus order, visible focus, ARIA, keyboard-navigable lists where Enter
  equals a left click.

## Working with us

- **A question asks for information.** "Propose", "explain", "tell me", "is there anything that…" —
  all of them want the answer, not the work. Give the answer and the exact change you would make, then
  stop. Act on an instruction, not on a question.
- **Find the root cause before writing a fix.** Do not ship a plausible patch and hope.
- **An approach that keeps failing is missing knowledge — go and get it.** When the same way of
  doing something has failed a few times (about three, judged by the case, not counted), stop
  trying variations of it. First read what this project already wrote about it — `docs/README.md`
  points at the file, and `internals/tooling.md` holds the traps the repo's own tools have hit —
  then, if that does not answer it, search the web for how the platform or the ecosystem does it,
  and switch to that.
- **A play-tracker surfaces and suggests; it never auto-applies.** Highlight the option, pre-fill a
  smart default, and let the player click. Most rules are "you *may*", and the app does not hold
  enough game state to decide correctly anyway.
- **Fix the docs in the change that proves them wrong.** Finishing, renaming, or deleting something is
  not done until the docs describing it are updated in the same commit. A plan that lies is worse
  than no plan.
- **Every line of prose carries information.** One reason, in one place. Before adding a paragraph to a doc,
  ask what a maintainer would get wrong without it; if the code answers that, leave it out.
- **Do not keep dead code in active development** without checking whether it is scaffolding for
  planned work — but do not keep it unmarked either.

## The docs

**A session with no task named starts at the plan's queue.** `docs/plan.md` ▸ Implementation order
numbers the open work; take the first entry not done, open its item in `docs/work/`, work its **Left:**.
Do not pick by what looks interesting or what the last session touched.

**Read `docs/README.md` before anything else in a session.** It is the full map, one line per file
saying what that file rules on — a doc you did not know exists is a decision you are about to re-take or
contradict.

**Touching a subsystem means opening its doc in `docs/internals/` FIRST — before the recommendation, not
just before the code.** These files hold what is already settled, so skipping one re-opens a closed
question and spends a maintainer's attention on it. The trigger is the TOPIC, never the size of the
change: a one-sentence answer about a CSV column is `content.md`'s jurisdiction as much as a rewrite is.

**This file is read in every session, so it stays under 20 KB** (`tests/agents-md.test.ts`). Only what any
task needs belongs here; the rest lives in the subsystem's doc. A new rule replaces an old one or
shortens it.
