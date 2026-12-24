# Tooling

> For maintainers. The repo ships its own tools. Check here before hand-rolling analysis, and read
> the traps — several of them have already cost a session.

## Reuse before you write

**`node tools/surface.mjs`** (well under a second; `pnpm surface` is the same thing, slower)
regenerates **`surface.md`**, the catalog of everything reusable under `src/lib`: design tokens,
global CSS classes, shared components, stores, library functions and types. A SessionStart hook
regenerates it each session and a pre-commit hook regenerates and stages it. Never hand-edit it.

Read it, then grep for the concept before writing a class or a function. The things most often
re-created here are **CSS classes** and **functions of every kind** — not only obvious helpers, but
derivations, parsers, click handlers, rules math, formatters, and store accessors. A shared class
lives in exactly one place (`styles/components.css`); a shared control is one component.

`surface.md` also carries a **"Duplicate suspects"** section from three detectors: same-name function
or `UPPER_SNAKE` definitions in two or more files, identical parameter-normalized one-liner arrow
bodies, and identical literal arrays. It scans all of `src`, including routes and `.svelte` scripts,
so it catches semantic duplicates that jscpd and knip cannot. It is a review list, not a gate.

### Look-alikes that are separate ON PURPOSE

The detectors flag these every session, and every session runs "reuse before you write", so each one
is a standing risk of a well-meaning wrong merge. **Do not collapse them:**

- **`EFFECT_KINDS`** (`content/schemas`) versus the effect vocabulary in `effects/token-parser` —
  separate so content validation does not depend on the removable effects module. A drift test in
  `effect.test.ts` keeps them aligned; a shared import would defeat the point.
- **`formatModifier`** (`rules/dice`, pure core) versus **`signed`** (`util/format`) — same body, but
  the hot roll path in the core must not pull in `util`. The duplication is the accepted cost.
- **The CSS census's top rows are STATES, not controls.** `css-dups.mjs` counts a hover pair
  (`border-strong` + `text`) across 10 selectors and an accent-selected triple across 6, and the
  obvious reading — "compose `.chip` / `.pill-btn` / `.eyebrow` instead" — is wrong for most of them:
  `.cls`, `.choice` and `.jumpbtn` are `radius-full` at three different sizes and paddings, and the
  `.eyebrow` family carries `text-transform: uppercase` + `letter-spacing` that a weight figure or a
  timestamp must not get. Two declarations shared by two different controls is a coincidence of the
  palette, not a shared class. Merge only where the base rules are the same too — a system chip is
  `.chip` plus its padding.
- **`displayNamesByLocale`** and the translate name reads versus **`localizedName`** — different
  semantics. Search indexes *all* locales with no fallback; translate uses `?? ''`, where empty means
  "not translated" and specifically **not** the English fallback. Merging breaks both.
- The **`cap` / `label` LABELS maps** in `content/detail`, `homebrew`, and `grouping` — they share
  only the `titleCase` fallback, which is already factored out. The maps themselves differ.

"One thing in one place" is about shared *logic*, not incidental similarity of body.

## Visual regression

**`tools/visual/shot.mjs`** takes Playwright screenshots of key routes and states and pixel-diffs
them against a saved baseline. Use it for **every** CSS or layout change.

- `--update` captures the baseline — run it *before* your change.
- A bare run compares and exits non-zero with a per-state drift summary.
- `--filter=<substr>` runs or updates a subset.
- `BASE=http://localhost:PORT` overrides the URL. **The dev server is often not on 5173** — stale
  servers take it and Vite lands on 5174 or 5175. Read `pnpm dev`'s output, or every route "did not
  load (skipped)".

The capture widths are 1280px, 768px and 512px with a mouse, and 393px with touch, all four at once.
Against `pnpm preview` the `/dev/` states are skipped, since a built app has none. The compact
files carry an `@<width>` suffix. Each width has a separate browser context, and `--filter` selects
across widths. The Combat landing state waits for the expected layout. The run reports any
interaction whose controls or ready selector are unavailable at that width.

Each state gets a fresh page load, and animations, transitions, and the caret are frozen, so captures
are deterministic. Coverage includes interaction states (open menus, the command palette, a selected
compendium entry) through per-state `prep` functions with a self-validating `ready` selector — add
more by following the pattern. Baselines in `design-preview/visual/baseline/` are machine- and
font-specific and regenerated locally. Captures and diffs go in `design-preview/visual/current/`.

**One red run is not evidence.** It has failed on different states and then passed twice with no code
change: round- and turn-dependent chips drift on their own, and a dev server that lived through a file
rename serves a stale HMR graph. Re-run, and restart `pnpm dev` after renaming modules, before
believing a drift report.

Each dev server costs its boot, leaves a process behind and takes a new port, so reuse the one that
runs. The same for chromium: put every state you want to look at into ONE script rather than launching
per question, and read `allInnerTexts` or `getAttribute` where the question is what the page says.

For a state the harness does not cover, write a one-off Playwright script **inside the repo** (e.g.
`tools/visual/_verify.mjs`) so `import { chromium } from 'playwright'` resolves `node_modules` — a
script in a temp directory throws module-not-found. Drive to the state, screenshot, look at the PNG,
delete the script. Screenshots go in `design-preview/`, which is gitignored for images.

**`tools/visual/narrow.mjs`** is the other half: `shot.mjs` says whether the narrow layout CHANGED,
and this checks overflow at the same widths plus 320px with touch. It fails on two kinds of overflow: a
`document.scrollWidth` wider than the viewport (which scrolls the whole page sideways and drags every
`position: fixed` overlay off-side), and any box inside `main` wider than `main` that no ancestor
scrolls on purpose. It names the deepest offender rather than every ancestor that inherited the floor.
`--locale=uk` re-runs it in Ukrainian, whose labels run wider than English and are what usually breaks
a row that English clears. `--width=` / `--height=` take one size, e.g. a landscape phone.
`--theme=light` selects the light theme. Both tools run with reduced motion. Same `BASE` caveat as above.

It prints one advisory beside the failures: a **tap-target census** of controls a 24×24 finger square
does not reliably hit, on every route and on each of the phone play screen's tabs. It HIT-TESTS rather than reading boxes, because most of the small controls here
already carry an invisible `::before` expander — a box-size census calls those broken and sends you to
fix what is already fixed.

**`tools/visual/layout-widths.mjs`** says which layout the play screen takes at each threshold's edge,
fresh and with the window dragged across it, and fails on a wrong layout or a document larger than
the window either way. Run it after touching `config/narrow-window.ts` or `play-layout.svelte.ts`.
**`tools/visual/arrange.mjs`** drives Arrange on the phone and the narrow desktop by finger, mouse and
keyboard.

Also here: `tools/visual/css-dups.mjs`, `css-name-collisions.mjs`, `css-classes.mjs`, and the
class-refactor helpers `hoist-class.mjs` and `rename-class.mjs`.

## Size

**`pnpm loc`** reports lines of **code** per file, worst first (`--all` for everything, or pass a path
fragment). It counts the way eslint's `max-lines` counts — skipping blank lines and comments — and
`--verify` asserts that agreement digit for digit, so there is one number for "how big is this file".

`wc -l` is not that number. This repo comments heavily, and the file eslint calls 524 lines is 757 by
`wc`; a planning pass once picked the wrong "top 3" because of it. Reach for `pnpm loc` before
choosing what to split, when quoting a size in a report or commit message, and after a carve to say
what it bought. For a `.svelte` it counts the `<script>` blocks only.

**The machine-enforced limits**, on `**/*.ts` (which includes `.svelte.ts` view-models) and never on
`.svelte`, all **warn-only** so CI stays green — the warning is the "split by concern" signal, not a
gate, and tests are exempt:

- `max-lines` **400**, `max-lines-per-function` **80** (both skipping blanks and comments)
- `complexity` **20** — size is not tangle; 20 rather than 12 so a clean `switch (kind)` dispatch is
  not false-flagged
- `max-depth` **4** — invert with early returns, or extract
- `max-params` **4** — five positional parameters means the arguments want to be a typed object

**400 is the trigger, not the target.** Splitting a file so each half lands just under 400 is not
enough: aim for **~200 logic lines**, treat 300 as the ceiling, and read 400 as "should have split
already". A `.svelte` has **no line rule** — the guideline for a component is single responsibility,
and a line count there measures markup and CSS, the wrong thing. What to measure in a `.svelte` is
the non-comment lines inside its `<script>`; judged that way a 575-line component that is 90% markup
is fine, while a 550-line one carrying 221 lines of script is not.

## The rest of `pnpm lint`

- **`pnpm knip`** — `exports`, `types`, `enumMembers` and `duplicates` are set to `warn`, so those
  report and exit 0. Triage what they list: in active development an unused export is sometimes
  scaffolding for planned work, so read before deleting. Truly orphaned with no plan behind it goes;
  planned stays, marked (`@public` JSDoc silences the warning) with the wiring gap noted.
  > **`files` is NOT a warning — an unused FILE fails `pnpm lint`.** And the failure rarely points at
  > the file that caused it: knip compiles a `.svelte` file to find its imports, and when one trips
  > that step the whole import graph below it disappears, so **every component it pulled in is
  > reported as unused while the file itself is not**. One `$derived` holding a template literal in
  > `PanelCard.svelte` reported eight untouched combat panels; so did a `/** … */` doc comment inside
  > the `$props()` type annotation there — keep a prop's comment above the `let`. A `/** … */` above a
  > `const` did the same in `build/+page.svelte` and in `PanelCard.svelte`, though not in every script
  > that has one (the trigger is not narrowed down); a `//` comment in its place passed both times. Read the list as a POINTER — the
  > culprit is whatever imports them — and bisect the file you actually edited.
- **`pnpm jscpd`** — copy-paste detection, threshold 2.1%, measured over the CSS inside `.svelte` files as well. The config reporter is `silent`, i.e. the
  one-line verdict and nothing else, because a hook that prints two hundred lines of CSS on every
  successful commit trains you to stop reading it. The threshold still fails the commit; the reporter
  only decides what is printed. `pnpm jscpd` overrides it to `consoleFull` when you want the list.
- **`madge --circular src`** — no RUNTIME import cycles. A cycle is usually one module doing two
  jobs, a leaf's policy plus the orchestration on top of it: split the leaf out rather than
  reordering imports. `skipTypeImports` is on, because `import type` is erased and a type-only cycle
  is not a defect — without it, a subsystem that names the class it belongs to (`Pick<BuildVM, …>`
  instead of a hand-written twin of it) reads as five cycles that do not exist. Prove any change to
  this config both ways: a real value cycle must still fail, a type-only one must not.

  The `#lib` and `$app` aliases live there too; without them madge silently **skips** every aliased
  import and reports "no cycles" for a repo full of them, so check the skipped-file count if you
  touch that config. It is the one linter config still in the repo root, because madge has no
  `--config` flag and only reads `.madgerc` from the cwd. Do not try to move it again.
- **`no-restricted-imports`** gates two invariants: `@tauri-apps/*` only in `lib/storage/tauri.ts`
  and `lib/update/**`; `src/lib/rules/**` must not import effects.
- **Nested ternaries are a review call, not a rule.** One nested arm still reads as one sentence
  (`n > 0 ? '+n' : n < 0 ? '−n' : '0'`), and banning it costs more than it buys. A ladder of three or
  more arms is the problem — the reader has to walk all of it to answer "what happens when X" — and a
  lookup table, `if`/`else if`, or early returns say that plainly. There is no linter for the
  distinction: core `no-nested-ternary` bans both, and `unicorn/no-nested-ternary`, which draws the
  line at depth, demands parentheses that prettier immediately strips. Do not re-add either.

### The typed pass is scoped, not skipped

`pnpm lint:typed` runs the five type-aware rules over the whole repo. It is a pre-release and CI gate
because it takes ~11m30 — and nearly all of that is per-file work: building the TypeScript program
costs ~11 s, everything after it is linting. One changed file and eight changed files both finish in
~11 s.

So scope it. **`pnpm lint:typed:changed`** (`tools/lint-typed-changed.mjs`) runs the same config over
what `git diff` reports against HEAD plus untracked files, in ~15 s. Pass a ref
(`pnpm lint:typed:changed HEAD~2`) to take in recent commits as well.

Scoping is the whole trick and also the whole limitation: a rule only fires on a file it was handed,
and widening a return type to `Promise<T>` puts the floating promise in callers you did not edit. The
scoped pass is for while you work; the full one still runs before a release.

It is deliberately **not** on the pre-commit hook. Fifteen seconds on every commit, in a repo where a
verified checkpoint is a commit, is the tax that teaches people `--no-verify`.

### A file that belongs somewhere else MOVES

When a module — or a symbol inside one — turns out to belong in a different folder, move it as part
of the change that discovered it. A thing in the wrong place is a small, real tax: readers look in the
wrong file, and the wrong module ends up importing the right one.

The signals, loudest first: **an import cycle** (almost always one module doing two jobs — move the
leaf out); **a symbol imported from outside its home more often than from inside it**, so its home is
now a detour; **a name that only makes sense once you already know which folder you are in**.

Use `git mv`, never delete-and-recreate — blame is the record of why a line exists, and a recreated
file starts that record over. Then rewrite the imports mechanically, and **if the basename is
ambiguous across folders, the rewrite must be directory-aware**: two modules both called
`state.svelte.ts` once meant a plain string swap pointed `build/`'s imports at the combat view-model,
which was the exact ambiguity the rename existed to remove. `svelte-check` catches it, so run it
before the commit rather than after.

## Hooks

The pre-commit hook runs `eslint .` alongside prettier and jscpd. Both linters keep a cache in
`node_modules/.cache`, so an unchanged file is not read twice; CI starts with none. After an upgrade of
a linter's plugin, delete that folder: prettier's cache does not see a plugin's version. Before that it was prettier and
jscpd only, and the gap was not theoretical — three splitting commits went in green over a red
`pnpm lint`, leaving 35 unused imports behind, because nothing between the commit and pre-push ever
looked. A gate you only meet at push time is one you meet with five commits already stacked on the
break.

**Editing the `simple-git-hooks` block in `package.json` changes nothing on its own.** The command is
copied into `.git/hooks/pre-commit` at install time, and only `postinstall` re-copies it. After
touching that block, run `npx simple-git-hooks` and `tail -1 .git/hooks/pre-commit` to see what will
actually run.

The pre-push test run also writes `.git/last-pre-push-tests.json` (vitest's JSON reporter), so a red
push leaves the failing test's name and message behind even when the terminal kept only the tail of
the output. A test that fails once and passes on retry is read from there, not guessed at.

## How long things take

Set a command's timeout to roughly **2× its expected duration**, never a comfortable ceiling.
Completion detection is unreliable, so a finished command often keeps the turn blocked until the
timeout expires: a 15-minute ceiling on a 15-second test run is 15 minutes someone sits through. The
generous ceiling is not insurance, it is the cost.

`pnpm test` ~50 s (run one project to pay one) · `pnpm check` ~20 s · `pnpm lint` ~11 s, ~45 s with
no cache · `pnpm build` ~12 s · a single `vitest run <file>` ~4 s ·
`pnpm lint:typed:changed` ~15 s · `cargo test --features table-link` ~40 s after an edit · `shot.mjs` ~50 s for the full set without the `/dev/` states · **`pnpm lint:typed` ~11m30**.
For anything genuinely long or unknown, run it in the background instead of buying a big timeout.

The whole gate is about two minutes, so it runs once per finished piece of work and the test files of
the change run in between (`AGENTS.md` ▸ Working on it). It is never narrowed for the commit itself:
`pnpm build` in particular type-checks *nothing*, because vite transpiles with esbuild.

## Toolchain constraints that will bite

- **Rust is 1.91 or newer, for every build** (`src-tauri/Cargo.toml` ▸ `rust-version`). iroh 1.x
  asks for it, and although iroh is compiled only with the `table-link` feature, a crate states
  one `rust-version`: an older toolchain is refused before it reads the feature list. The release
  and CI workflows build on `stable`, which is past it.
- **The table link builds for the browser only with clang's wasm backend** (`ring`'s C, through
  iroh's `tls-ring`). Windows has no such clang; WSL does once Ubuntu's `clang-18` and `lld-18` are
  in — installed, or their packages unpacked with `dpkg-deb -x` and found through
  `LD_LIBRARY_PATH`. Point the `cc` crate at it with `CC_wasm32_unknown_unknown` and
  `AR_wasm32_unknown_unknown`, add `--cfg getrandom_backend="wasm_js"` to `RUSTFLAGS`, and run
  `cargo check --target wasm32-unknown-unknown` in `src-tauri/table-link-web`, which names the
  modules by path since the app crate brings Tauri; CI does the same on Linux. For the page, build it with
  `--release` and run `wasm-bindgen --target web --no-typescript --out-name table_seat` (the CLI at the version
  `Cargo.lock` holds for `wasm-bindgen`) over the `.wasm`; `table_seat.js` and
  `table_seat_bg.wasm` go in `static/table-seat/`, which is ignored, and `/dev/web-seat` then loads
  them. Two traps on the way: WSL inherits Windows' `RUSTC_WRAPPER`, so an `sccache.exe` there is
  run and fails — clear it; and `apt-get download` in a WSL without IPv6 stalls on the archive's
  IPv6 addresses — `-o Acquire::ForceIPv4=true`, and a package checked against the hash
  `apt-get --print-uris` gives, since a dropped connection leaves a file that still unpacks
  its header.
- **The `table-link` feature is a second dependency tree.** 142 more crates than a plain build
  (513 against 371 in `cargo tree`), so the first `pnpm tauri dev --features table-link` or
  `cargo test --features table-link` on a machine compiles all of them before it starts.
- **TypeScript stays on 6.x.** The 7.0 bump is on dependabot's ignore list (PR #7, closed
  2026-07-26). The root cause is not typescript-eslint being slow: **TS 7.0 ships no programmatic
  API at all** — it lands in 7.1, targeted autumn 2026 — so every tool that reads the compiler
  breaks at once. `typescript-eslint` still peers `typescript >=4.8.4 <6.1.0` as of 8.68.0 and
  crashes on `Cjs` if forced; `svelte-check` crashes on `typescript@7` too (sveltejs/language-tools#3063).
  Microsoft's answer is the `@typescript/typescript6` alias package, which keeps the old API under the
  `typescript` name — i.e. the migration buys nothing here, because nothing in this repo runs `tsc`:
  vite and vitest transpile with esbuild, and the two type gates are the tools that are blocked.
  The tsconfig is already 7.0-clean (`target: esnext`, `moduleResolution: bundler`, no `baseUrl`).
  Revisit when TS 7.1 ships its API and typescript-eslint peers it. typescript-eslint#10940 is a
  *different* ask — tsgo as a speed backend — and is explicitly not on their roadmap.
- **Do not try to make `svelte-check` faster.** A full pass is 986 files in ~15 s; there is no room
  left to win, and both accelerators cost correctness. `--tsgo` needs `@typescript/native-preview`,
  which stopped publishing on 2026-07-07, one day before 7.0 GA — a frozen pre-GA compiler under the
  gate that must not lie. `--incremental` is worse than useless here: it checks **132 of the 986
  files** and reports **three errors that the plain run does not have** (`OptionList.svelte`,
  `PickPane.svelte`), so it is a slower way to be wrong in both directions at once.
- **`svelte-check` cannot check one file, and does not need to.** The CLI has `--workspace`,
  `--tsconfig` and `--no-tsconfig`, no file filter — a type gate that skips the callers is not a type
  gate. For a tight loop use `pnpm check:watch`: one full pass, then each save re-checks in about a
  second.
- **The service worker is type-checked on its own.** It runs on the WebWorker lib, which cannot
  share a program with the DOM one, so the root `tsconfig.json` excludes `src/service-worker/` and
  `pnpm check` ends with `tsc -p src/service-worker` against that directory's own config.
- **Browser tests need a local chromium.** `*.browser.test.ts` run under the `browser` vitest project;
  a fresh machine needs `pnpm exec playwright install chromium` first — and so does an OLD machine
  after a playwright bump, because each release pins its own chromium build number and the previous
  one no longer satisfies it. It surfaces as a test FAILURE (`Executable doesn't exist at
  …chromium_headless_shell-<n>`) with 16 files silently unreported, not as a missing-browser message,
  so re-run the install before reading it as a regression. Run just them with
  `pnpm vitest run --project browser`. Under vitest-browser-svelte 3, `render()` is **async** — miss
  the `await` and you get `screen.getByRole is not a function`.
- **CI runs the browser tests in WebKit too; here they are asked for.** `pnpm test:webkit [file]`,
  after `pnpm exec playwright install webkit`. A plain `pnpm test` is Chromium alone, because
  Playwright's WebKit is built for Ubuntu and Debian: on another Linux it stops at a missing
  `libicudata.so.74`. Three ways a test passes in one engine and not the other, none of them the app:
  desktop WebKit has no `Touch` constructor (`test-support/touch.ts` stands in), it focuses no
  pressed button, and an unstyled component moves under the pointer — import `app.css`.
- **A type-aware lint COUNT is not a defect count.** `@typescript-eslint/no-unsafe-*` cannot see
  through a generic `.svelte` component: a fully typed `Entry<LoadedRow>[]` passed into `EntryList`
  (`generics="T"`) makes the rule call the callback parameter `any`, and a prop typed
  `onChange: (value: string) => void` gets the same treatment — while `svelte-check`, the actual type
  gate, reports zero errors on both. Of 58 findings, 19 were in tests and nearly all the rest were
  this blind spot; exactly two were real, both in plain `.ts`. Before acting on such a tally, split it
  by file kind and check a sample against `svelte-check`.
- **Two shells, two syntaxes.** This repo is worked primarily from PowerShell, and the here-string
  habit `@'…'@` leaks into commands sent to a Bash tool, where `@` is not a quote: the delimiters
  survive as literal text and land in whatever the heredoc feeds — a commit message, a file body, a
  patch. Check for a stray `@` at the start or end of anything written this way. For any multi-line
  message use **`git commit -F <file>`**; write file bodies with the Write tool rather than a shell
  heredoc; if you must inline, match the tool (Bash `<<'EOF'`, PowerShell `@'…'@` with the closing
  `'@` at column zero).

## Verifying on the real desktop app

For anything touching the real filesystem or network, a `MemoryStorage` test proves nothing: fakes
overwrite happily, while **Windows refuses to rename a directory onto an existing one** — and the
`.new` → swap → `.prev` design depends on exactly that.

Write a **`/dev/<name>` probe page** that asserts on mount and writes a report into the data dir, then
read the report. `/dev/packs-write` is the worked example.

- The desktop app has **no address bar**, so hand it the probe's address as a config overlay:
  `pnpm tauri dev --config <file>`, the file holding `{"build":{"devUrl":"http://localhost:5173/dev/<probe>"}}`.
  Nothing tracked is edited, so there is nothing to revert.
- A probe of a Cargo feature runs twice, `pnpm tauri dev` and `pnpm tauri dev --features <name>`.
  `src-tauri/permissions/autogenerated/` keeps the feature's permission files after the second
  run, so a later build without it still knows the permission's name; no capability lists it and
  no handler answers it, and the call is refused either way.
- **A `cargo` build in `src-tauri/` while `pnpm tauri dev` runs reloads the app's page**, so a
  probe mid-run starts over. Build first, then run the test binary `--no-run` names.
- **`src-tauri/target` sheds what no build of ours uses, on its own once it passes 20 GiB.** Cargo
  never deletes an artifact, and every dependency bump and feature set leaves another copy.
  `tools/sweep-cargo-target.mjs` runs before every `tauri dev` and `tauri build` — except under a
  `--config` overlay that sets `beforeDevCommand`, as the live table drive does — and prunes once
  `target/debug` is over 20 GiB; `pnpm sweep:rust` prunes at any size (`-- --dry-run` lists). It
  asks Cargo what is in use: it runs the four debug builds (`build` and `test --no-run`, each with
  and without `table-link`) with `--message-format=json`, which names every unit's files, fresh
  ones included, and with Cargo's fingerprint log on, which names every `.fingerprint/` folder —
  those are not always named with their files' hash. What none of them names goes, and the four
  builds stay fresh. It never goes by age, `cargo sweep` included: an artifact every build uses
  but none rebuilds looks as old as one nothing uses, and a folder pruned that way keeps
  fingerprints whose `.rmeta` is gone, so every build after fails with "extern location for
  <crate> does not exist" until the profile is cleaned. Only `incremental/`, a cache of our own
  crates whose loss costs one recompile, is aged out after two weeks. With `sccache` as the
  machine's `rustc-wrapper`, a build from an empty `target/` takes about two minutes instead of
  four.
- **A debugging port on the webview breaks the table's question window.** Playwright reaches the
  desktop webview only through `--remote-debugging-port`, which Tauri takes from the window's
  `additionalBrowserArgs` in a `--config` overlay (it passes its own arguments, so
  `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` is ignored). WebView2 then refuses every later webview
  whose arguments differ (`0x8007139F`), the question window among them, and a question that cannot
  open is a no. Drive a flow that asks a native question through a `/dev/` probe:
  `/dev/data-dir-kind?part=ask` opens the host question and leaves it open, and
  `tools/read-window.ps1 -TitlePart "open a table"` prints what it rendered. That script finds the
  window by an ASCII part of its title — Windows PowerShell 5 reads a `.ps1` without a BOM as ANSI,
  so a title with `—` in it is never found — and walks UI Automation inside that one window only.
  UI Automation reads a webview's text but cannot press its buttons (no InvokePattern). A native
  dialog's buttons are Win32 windows, pressed with `-Press "<its name>"`: `/dev/plugin-consent` lifts
  the kill switch, and `-TitlePart "let plugins run again" -Press "Keep them off"` answers it.
- Stopping `pnpm tauri dev` kills the cargo wrapper but **leaves `app.exe` alive**. Kill it
  explicitly, or windows accumulate and several probe instances fight over the same scratch folder
  and produce nonsense.
- Probe writes go in a **dot-prefixed** folder (`content/.probe-pack`) so pack discovery ignores them.
  A character id cannot take the dot — `newCharacter` refuses anything but a slug — so a probe
  character is a plain slug it deletes at the end (`zz-probe-character`).
- **Editing a probe while the app shows it reruns it** (HMR remounts the page), and killing the app
  mid-run leaves that run's throwaway files behind. Edit, let it finish, or clean up by hand.
- **Windows reserves port ranges, and 5173 can fall inside one.** Hyper-V and WSL take blocks of
  ports, so `pnpm dev` fails with `listen EACCES ::1:5173` although nothing listens there.
  `netsh int ipv4 show excludedportrange protocol=tcp` lists the blocks; pass a port outside them
  (`pnpm dev --port 6173`) and the same port as `BASE` and in a `tauri dev` config's `devUrl`.
- **Stopping a background `pnpm dev` or `pnpm tauri dev` can leave its vite alive**, still holding
  the port, so the next run walks to 5174 while `devUrl` still names 5173 — and serves you from the
  orphan. List what is listening on 5173–5175 before starting and after stopping.

**The Linux build is run under WSL, with the frontend built on Windows.** `node_modules` holds
Windows binaries, so vite does not run there — but the app does not need it to:

- A `/dev/` page is hidden outside the dev server (`routes/dev/+layout.svelte`), so the probe's
  build lifts that gate for one `pnpm build` and puts it back.
- In WSL: `cargo build --features tauri/custom-protocol`, which embeds `../build` instead of
  asking a dev server for it, with `CARGO_TARGET_DIR` on the Linux filesystem (the repo is on
  `/mnt/`, where a build crawls) and `TAURI_CONFIG='{"app":{"windows":[{…,"url":"dev/<probe>"}]}}'`
  to open on the probe. No `tauri-cli` is needed; a first build is about three minutes and 5 GB,
  and WSL needs several GB of memory for it — at 1 GB the VM stops answering while iroh compiles.
- **The Linux credential store is tested in WSL against gnome-keyring**, which WSL lacks until
  `apt install gnome-keyring`: inside `dbus-run-session`, `gnome-keyring-daemon --unlock` (any
  password on stdin) then `--start --components=secrets`, then
  `cargo test --features table-link table_link -- --include-ignored --skip a_live_player`.
- Run it with `HOME`, `XDG_CONFIG_HOME` and `XDG_DATA_HOME` pointed under `/tmp`, so a probe that
  accepts a data folder writes its pointer there and not into the real home. Whether the system
  HAS a Documents folder is a file, `$XDG_CONFIG_HOME/user-dirs.dirs` — run both with and without.
- Nothing reads a window there, so a probe says each line through `logger.info` as well and the
  answer is grepped out of stdout; a report in the data folder cannot be written when the thing
  under test is whether the data folder can be written.
- From Git Bash, `wsl.exe -- bash /mnt/c/…` has its path rewritten to `C:/Program Files/Git/mnt/…`
  and fails as "no such file" with exit 0. Set `MSYS_NO_PATHCONV=1` and pass one quoted `bash -c`.
  The WSL user's login shell may not be bash, and `wsl.exe` hands the command line to it first, so
  a `$` inside that string can be expanded or refused before bash sees it: put anything with a
  variable in a script file and run `bash <file>`.

**The Android app, built and started locally.** Needs a JDK 21, the Android SDK (platform 36, build
tools, an emulator image), NDK r28 and the Rust targets `aarch64-linux-android` and
`x86_64-linux-android`; none of it needs root. `JAVA_HOME`, `ANDROID_HOME` and `NDK_HOME` point at
them.

- `pnpm tauri android build --apk --target x86_64 --debug --ci --features table-link` for the
  emulator, `--target aarch64` without `--debug` for a phone. A release APK comes out unsigned:
  `zipalign`, then `apksigner`.
- `src-tauri/gen/android` is the project's own shell and is tracked: `MainActivity.kt` keeps the page
  out from under the status bar, the gesture strip and the keyboard, and the icons are drawn from
  `src/lib/assets/favicon.svg` by `pnpm tauri icon`. What a build writes there is ignored.
- A debug build's page answers devtools: `adb forward tcp:9333
  localabstract:webview_devtools_remote_<pid>`, then `Runtime.evaluate` over the page's socket.
  Playwright's `connectOverCDP` does not attach to a WebView this way.
- `adb shell am force-stop` within a moment of a press proves nothing about saving: send the app
  to the background first (`input keyevent 3`), as a person does.

**The AppImage, built and started locally**, is how the release's Linux leg is checked without a
release, since every run of `release.yml` publishes one. Nothing here needs root:

- `pnpm build` on Windows, then in WSL the Linux `tauri` binary from an npm install in a folder of
  its own (`npm i @tauri-apps/cli@<the lockfile's version>`), run in the repo with
  `CARGO_TARGET_DIR` on the Linux filesystem, `LDAI_UPDATE_INFORMATION` set as `release.yml` sets
  it, and `tauri build --bundles appimage --config '{"build":{"beforeBuildCommand":""}}'`. The
  release overlay stays off: it asks for the updater's signing key. The `.zsync` lands in
  `src-tauri/`, where git ignores it.
- Run against the Windows `node_modules`, the Linux CLI leaves a folder named after the pnpm store
  path (`D:\.pnpm-store\v11`, mangled) in the repo root. Delete it too.
- An X server with no desktop, as the AppImage catalog's test has: `apt-get download xvfb
  x11-xkb-utils xkb-data libxfont2 libfontenc1 libxkbfile1 x11-apps` and `dpkg -x` each into one
  folder. Xvfb runs `xkbcomp` from its compiled-in `/usr/bin` and fails without it, so start it
  inside `unshare -rm`, with an overlay that adds the extracted `xkbcomp` to `/usr/bin`, and
  `-xkbdir` at the extracted keymaps. `xwd -root` captures it.
- Start the AppImage with `env -i HOME=<a fresh folder> DISPLAY=:99` and
  `APPIMAGE_EXTRACT_AND_RUN=1`, wait, capture, and read the log under
  `<home>/.local/share/io.github.ferndragonborn.charnik/logs/`. A `user-dirs.dirs` in the fresh
  home's `.config` decides whether it has a Documents folder; run both.

**`/dev/storage-edges` needs shell fixtures**, because a webview can neither make a junction nor hold
a file open from another process. In the data folder, before starting the app:

- `.probe-walk/real/a.txt`, plus two junctions (`mklink /J`): `.probe-walk/loop` → `.probe-walk`,
  and `.probe-walk/out` → any folder outside the data folder.
- `characters/.probe-locked/character.json` and `.probe-migrate-src/{locked.bin,free.txt}`, with
  `character.json` and `locked.bin` held open by another process for the run
  (`[IO.File]::Open(path, 'Open', 'ReadWrite', 'None')` in PowerShell).

**`/dev/data-dir-kind` asks what page script makes of the data folder**, by `?part=`, each check
stating the safe answer: `file` (a file offered as the data folder, then opened — the file only
writes a marker), `pick` (what a folder pick hands the page, answered with a folder holding
`secret.txt`), `move` (a real move out of a scratch data folder — it refuses the default one, which
the move deletes — then a reload and a character saved, which must land in the new folder),
`question`
(on a `--features table-link` build, whether the page can destroy the question window), `ask`
(the host question opened and left open, to be read from outside), `linux` (the
IPC forced onto `postMessage` by failing one custom-protocol request, then `file`, then a
navigation set from script — which opens the address in the system browser when the guard holds),
and `alive` (only that a timer still fires after startup, for a fixture that once hung it). The
native folder picker is answered by `tools/answer-folder-picker.ps1 -Folder <path>`, run while the
dialog is up: it finds the dialog by class and title and sends its folder box `WM_SETTEXT` and its
Select Folder button `BM_CLICK`. Keystrokes do not reach the box reliably, and the box is a raw Win32
Edit that UI Automation can find but not set, while a UI Automation walk of the desktop stalls on any
unresponsive window. It needs
the data folder granted at startup, so a run under its own `"identifier"` gets a pointer of its own
first: `config.json` holding `{"dataDir": …}` in that identifier's app-config folder. It puts the
pointer back on the folder it started in.

**`/dev/durable-write?link` asks for a write through a link** out of the data folder: plant a
junction first, `mklink /J <data>\.probe-durable-link <a folder outside>`, and remove it after with
`rmdir`. Without `?link` the probe does not ask, since the same path with no junction is an ordinary
folder inside the data folder and would be written.

**`/dev/locked-seed` needs one held file:** `content/.probe-seed/held.csv` and `free.csv` in the
data folder, `held.csv` held open by another process for the run, the same way. It runs the seed
under a version no build ships, so the real `content/.seed-version` moves only if a held file was
written anyway, and the probe then puts it back. While an installed Charnik is open, give the probe
its own `"identifier"` in the config overlay: the single-instance guard is keyed by it, and may hand the launch to the installed
app instead of starting the probe.

Remove the junctions with `rmdir`, never a recursive delete, which would follow them. The probe drives
the move's refusal, copy failure and rollback; it cannot drive the verify failure or a successful
move — a success would repoint the real data folder (`security.md` ▸ Where the desktop sandbox is
actually decided), so the probe proves its source unreadable before it moves anything.
- `Storage.watch` returns its unsubscribe synchronously but **attaches asynchronously** — measure
  after a delay or you get a reassuring zero.
- **A permission is not a feature.** Granting `fs:allow-watch` does not make `watch` exist:
  `tauri-plugin-fs` registers it behind the `watch` **Cargo feature**, and without it the call fails
  as an unhandled promise rejection nobody sees. Correct, wired TypeScript can sit there doing nothing
  on every build. When a Tauri API does nothing, check the Cargo feature before the permission and
  before the TS.

## Other tools

`tools/build-static-content.mjs` vendors content on predev and prebuild, `tools/restamp.ts` is
`pnpm restamp`, and `tools/content-repo.mjs` resolves where the content repo is.

**`pnpm import-translations <pull request number | git ref> --locale <code>`** takes a translator's
work into the content repo: the translated cells of ONE locale, merged by row id into the pack's own
files (`content.md` ▸ A translation survives the file being replaced). A pull request is fetched by
number, from a fork as readily as from a branch. It commits nothing — read the diff, run the pack's
`node check.mjs`, commit there. **Never press Merge on a translator's pull request**: one saved
translation re-serialises the whole file, so their branch differs from the pack on every line and
conflicts on all of them; the pull request is the handoff and the conversation, and it is closed
with a link to the import commit. The tool names what the reviewer has to look at: a translation
already in the pack that theirs replaced, a row whose English moved since they translated it (now
marked `outdated`), and a row the pack no longer has.

**The dev server serves the VENDORED copy, not the content repo.** `predev` copies the packs into
`static/content/`, and vite serves that — the repo itself is outside the served root and the browser
cannot reach it, which is also why a release carries the copy rather than a path. Keeping the two in
step is the `charnik-content-watch` plugin in `vite.config.ts`: it watches the content repo, re-runs
`vendorContent()` on any change there, and forces a full reload, so editing a CSV in
`charnik-content-srd` shows up in the running app without a restart.

**`vite.config.ts` IMPORTS the vendoring module, so nothing in it may touch the filesystem at import
time.** Anything there runs on every dev-server boot, after `predev` has vendored, so a wipe of the
vendored folder starts the app with an empty graph: inventory rows printing their `type:source:id`
instead of a name, no spells, no features. The node suites cannot see that, for the reason below.

**When that watcher is not running, the staleness is silent and asymmetric** — node tests read the
content repo directly and go GREEN while the browser shows the old numbers, so the app looks like it
has a bug the tests deny. So a screenshot of freshly-authored content taken against a server started
before the plugin existed, or with `vite dev` invoked past `predev`, is evidence about the old copy;
`node tools/build-static-content.mjs` re-vendors by hand.
