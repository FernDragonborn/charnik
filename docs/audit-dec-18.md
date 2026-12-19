# Audit — 0.9.0-pre (`90bccedd`)

A full security audit (blind pass + base pass) of what changed since the 0.8.2 audit (`dc5f4a06`)
and of the table link since its own audit (`009b54b4`): the native seams, the table link, and
untrusted input on the page side. A second round then read what no audit had reached — the plugin
sandbox, the content seed, and the play, draft, migration and homebrew modules — and drove every
"not checked" item of this audit and of the 0.8.2 audit that a machine here can reach.

The threat model is `internals/security.md`: content, packs, imported files, pack hosts and every
peer are untrusted; the page is the thing being contained — script in it must not reach past the
folder the user picked, run anything, or answer a native question. No route from content to script
in the page is known: the findings marked "needs page script" are the second line failing.

**This repository is public.** A finding that is open and exploitable is written here as its
place, its severity and the direction of its fix, without the steps; the full write-up is kept
privately until the fix lands, and is added here with it.

- **CONFIRMED** — reproduced by a probe, a test, or a real-app run (named), or traced with no gap.
- **LIKELY** — the code does this; what would confirm it is named.

A box is ticked by the rule in `internals/work-artifacts.md` and no other way.

## Priorities

1. **N1, N3, N2** — page script turning into a program run, or into reach past the picked folder.
   In every release build.
2. **M1** — the orphan-draft dialog deletes drafts of conditions: player work lost with no attack.
3. **P1, P4, P5, M2, M5, PL1** — a pack, or a consented plugin, that hangs or crashes the page.
4. **T1–T4** — the table link, which 0.9.0 turns on (`work/release.md` ▸ TABLE-LINK-MVP).
5. The rest, low.

## N · Native seams

- [x] **N1 · A path offered as the data folder is not checked for being a folder, and opening the
  data folder hands it to the OS opener** — high · needs page script · CONFIRMED on the Windows
  desktop app (`/dev/data-dir-kind?part=file`: two FAILs, the file ran). On Linux (WebKitGTK under
  WSL) the file is accepted too; whether opening runs it is the desktop's file handler's call, and
  the bare test system has none. `lib.rs` ▸ `set_data_dir`,
  `open_app_dir`. Fixed: the data folder is a directory Rust created or found (`ensure_data_folder`,
  in `pick_data_dir` and `set_data_dir`; a pointer naming a non-folder reads as absent), and
  `open_app_dir` opens only a directory. Held by `/dev/data-dir-kind?part=file` on the Windows app:
  the file is refused.
- [x] **N2 · `write_file_durable` compares paths as written** — medium · needs a link planted in the
  data folder · CONFIRMED (a real junction, the command's check copied verbatim). The fs plugin
  resolves links and applies its denies; this second write route does neither, and the seed and a
  pack install write through it too. `lib.rs` ▸ `write_file_durable`, `durable.rs`. Fixed: the
  write is compared where it lands (`resolve_for_write`) against resolved roots, under the same
  app-directory denies, and a link at the temporary name is refused. Held by `durable.rs` tests (a
  junction resolves out of the folder) and `/dev/durable-write?link` on the Windows app.
- [x] **N3 · A data-folder move grants the folder the user picked, not the `charnik` folder made in
  it** — high · needs page script after one move · CONFIRMED (traced). `storage/tauri.ts` ▸
  `pickTargetDataDir`, `lib.rs` ▸ `pick_data_dir`, `set_data_dir`. Fixed: Rust makes
  `<picked>/charnik` and grants and records only it. Held by `/dev/data-dir-kind?part=pick` and
  `?part=move` on the Windows app, the picker answered by `tools/answer-folder-picker.ps1`.
- [x] **N4 · Re-enabling a switched-off plugin, or disarming the kill switch, asks nothing** — low ·
  CONFIRMED (traced). `plugin_consent.rs`. Fixed: switching a plugin back on asks its consent again
  natively, and lifting the kill switch asks its own question. Held by `plugin_consent.rs` tests (every
  locale words it) and `/dev/plugin-consent`.
- [x] **N5 · Smaller** — low. The page can hand any http(s) address to the OS browser
  (CONFIRMED on Windows: a navigation set from script opened the system browser); log lines are
  written unescaped and rotated files kept without a cap; the navigation guard reads
  `tauri.localhost` as the app's own on any scheme and port (LIKELY). Fixed: a log record's line
  breaks are escaped, five rotated files are kept, and the guard takes as its own only
  `tauri://localhost`, `http(s)://tauri.localhost` on its own port and `about:blank` (`lib.rs` test).
  An outside address goes to the OS browser on purpose: it is what a link in prose does.

## P · Page side

- [x] **P1 · A quantifier in the prose pre-pass is quadratic in a run of newlines** — medium ·
  needs a pack · CONFIRMED (40 000 newlines: 3.4 s). `content/markdown.ts` ▸
  `renderContentMarkdown`. Prose renders on mount, so the screen showing it hangs on each open.
  Fixed: the run is matched from its first newline only. Held by `markdown.browser.test.ts`.
- [x] **P4 · Deeply nested prose crashes the renderer** — medium · needs a pack · CONFIRMED in
  chromium (a 2 000-level list closes the page; 50 000 `>` throws a stack overflow out of the
  article). Fixed: prose nested past 16 levels shows as its text, and a render that throws does
  too. Held by `markdown.browser.test.ts` in chromium.
- [x] **P5 · A long run of one emphasis character is slow inline** — low · CONFIRMED (50 000 `*`:
  2.9 s). Fixed: a run past 32 is passed to `marked` as entities. Held by `markdown.browser.test.ts`.
- [x] **P6 · Prose keeps `id` and `name`** — low · CONFIRMED (both survive the policy). The platform
  check no longer reads a clobbered global (charnik-40's fix), but any other `window.<name>` read
  can be shadowed by an element. Fixed: both are forbidden. Held by `markdown.browser.test.ts`.
- [x] **P2 · The issue link carries the log tail and the character's id unredacted** — low · needs
  the user to press Send · CONFIRMED (traced). `diag/issue-link.ts`, `diag/bundle.ts`. Fixed: the
  summary carries no id (a slug of the name), and every path in the log tail loses its account and
  character folder names. Held by `bundle.test.ts`.
- [x] **P3 · Smaller** — low. An import keeps the file's `uid`; `ArticleProse.svelte` skips
  sanitising off the browser (unreachable today); `isUpdateMode` and a pack folder named
  `__proto__` pass prototype names. Fixed: an import gets a new uid; prose off the browser renders
  nothing; a name an object already has is no pack folder, and an update mode is one of its values.
  Held by `character-transfer.test.ts` and `packs.test.ts`.

## T · Table link (feature-gated; on in 0.9.0)

- [x] **T1 · The remembered-table file alone decides who sits again** — medium · needs a write to
  the app's own directory (local access, or N2/N3) · CONFIRMED (traced; held by the existing
  `a_table_opened_again_under_its_key_seats_whom_it_let_in_and_holds_its_log`). `remember.rs`,
  `session.rs` ▸ `host`. Fixed: each let-in carries the GM's signature with the table's key; one
  without a valid one, with a name `plain_text` would change, or past twelve is asked about again.
  Held by `remember.rs` ▸ `a_let_in_the_gm_did_not_sign_is_not_seated_again`.
- [x] **T2 · A declined key may knock again at will** — medium-low · needs the invitation ·
  CONFIRMED (three declines, three questions). `session.rs` ▸ `admit`. Fixed: a declined key is
  refused at once until the door opens again. Held by the session's decline test (one question).
- [x] **T3 · A GM's `Have` near `u64::MAX` panics a debug seat** — low · CONFIRMED.
  `session.rs` (`held + 1`). Fixed: saturated, so nothing panics there.
- [x] **T4 · Under page script the join question names no GM, and a view is shaped only by size** —
  medium-low · LIKELY (confirm: a swapped invitation on two machines). `mod.rs`. Fixed: the join
  question shows the table's code, the digits of the GM's key, and the GM's Table screen shows the
  same, so a swapped invitation shows digits the GM does not have. A view's shape is held on the
  receiving page (`wire-schema.ts`, every event to `tableViewSchema`), not in Rust. Held by
  `table-link.test.ts` and the native-question catalog test; the window drive is `?part=ask`.
- [x] **T5 · Smaller** — low. Views re-emitted per frame; a known key may hold many half-open
  connections; `plain_text` keeps fullwidth and curly quotes, tag characters and fillers (the next
  route after charnik-49); the page can destroy the question window, which answers no (CONFIRMED on
  the desktop app, `/dev/data-dir-kind?part=question`); the question window's navigation guard
  compares only the path. Fixed: a view frame that changes nothing is not passed on; a known key
  holds at most two connections; `plain_text` drops those quotes, fillers and tag characters and
  keeps an apostrophe; the guard compares scheme, host and port too, and the page opens from the
  root (`question.rs` test, and read on the Windows app through `tools/read-window.ps1`). Destroying
  the question window stays possible and stays a no: the page needs `allow-destroy` for its own.

## PL · Plugin sandbox and the seed

- [x] **PL1 · A consented plugin stalls a derive and its boot for seconds, and is never disabled**
  — medium · needs a consented plugin · CONFIRMED (a 400-pass handler: 10 s, `steps: 0`, no issue;
  boot 6 s with no load error). `effects/plugin-sandbox.ts`. Fixed: every builtin whose work grows
  with its input charges steps for what it reads and returns, and a call or boot that ends over its
  budget or past its backstop is a limit trip whatever it returned. One builtin's single run stays
  unstoppable mid-way, bounded by the memory limit: a killable thread needs an asynchronous derive.
  Held by `plugin-sandbox.test.ts`.
- [x] **PL2 · The reboot after a limit trip is charged to nothing** — low-medium · CONFIRMED (six
  derives at 6–9 s each). Same file. Fixed: the reboot's steps are the paying call's, and a reboot
  over budget is a limit trip. Held by `plugin-sandbox.test.ts`.
- [x] **PL3 · Plugin state carries across calls and characters** — low · CONFIRMED (one
  character's HP read in the next one's result). Fixed: a handler is stateless by contract
  (`plugins.md` ▸ Determinism), and a context that ran for one character is dropped before another's
  call. Held by `plugin-sandbox.test.ts`.
- [x] **PL4 · An unreadable `content/.seed-version` counts as a first run** — low · CONFIRMED (a
  deleted bundled pack came back). `content/provider.ts` ▸ `readSeedVersion`. Fixed: an absent
  marker is a first run, an unreadable one is not. Held by `provider.test.ts`.
- [x] **PL5 · The seed replaces an edited plugin file inside a bundled pack without saying so** —
  low, no shipped pack has plugins · CONFIRMED. `content/disk.ts` ▸ `isProtectedText`. Fixed: the
  replacing stays (`disk.ts` ▸ the plugins/ rule); the seed now names each such file it replaced.
  Held by `provider.test.ts`.

## M · Modules no audit had reached

- [x] **M1 · A draft of a condition reads as orphaned, and either answer of the orphan dialog
  deletes it** — high (unsaved work lost) · CONFIRMED on the shipped 2024 content.
  `drafts/store.ts` ▸ `draftEffectiveId` built `type:source:id` without `identityScope`; the same
  key was built in `compendium/[...entry]`, `translate/+page.svelte` and `content/remote/diff.ts`.
  Fixed: `effectiveIdOf` spells every such key; a draft keeps its row's scope, one saved without it
  resolves under every scope of its type, and a repoint onto itself is no move. Held by
  `drafts-content.test.ts` (the shipped 2024 content) and `store.test.ts`.
- [x] **M2 · A file's `#content-schema:` sets the length of a loop** — medium · needs a pack ·
  CONFIRMED (−2 000 000: 8.8 s; −20 000 000: out of memory). `content/migrations.ts` ▸
  `declaredSchema`. Fixed: `migrateRows` refuses anything but a whole version from 1 up before its
  loop, as the schema issue. Held by `migrations.test.ts`.
- [x] **M3 · `apply_effect:<id>` picks a state by bare id across sources, and applying it again
  stacks** — medium (wrong numbers kept in the save) · CONFIRMED. `play/options.ts`. Fixed: the bare
  id resolves with the edition and the homebrew fork on top (`content.md` ▸ a content link is a bare
  id), and re-applying refreshes the state whichever source put it on. Held by `options.test.ts`.
- [x] **M4 · A number past the safe range is stored and every later save is refused** — low-medium
  · CONFIRMED (`temp_hp` of 21 digits; a coin count of `1e400`). `play/options.ts`,
  `play/inventory.ts`, `play/form-shift.ts`. Fixed: `storedCount` holds every temp HP and coin
  write to the save's range. Held by `stored-count.test.ts`.
- [x] **M5 · An upcast attack count is not capped** — medium · needs a pack · CONFIRMED
  (`count:100000000` passes `evalUpcast`). `effects/upcast.ts`, `volleyOf`. Fix: the
  `MAX_ATTACKS_PER_ACTION` the `attack:` verb already uses. Fixed: `cappedStrikes` holds both, in
  the volley and in its preview. Held by `combat.test.ts`.
- [x] **M6 · Two homebrew saves at once lose one row** — low (real with two demo tabs) · CONFIRMED.
  `content/homebrew.ts` ▸ `upsertHomebrewRow`. Fixed: one upsert of a file at a time, across tabs
  through a Web Lock (`storage/file-lock.ts`). Held by `homebrew.test.ts`.

## DEP · Dependencies

- [x] **`vite 8.3.4`**, critical advisory on a network-exposed dev server (`< 8.3.7`) — the dev server
  binds localhost; `^8.4.4` (`pnpm audit`).
- [x] **`semver 7.8.5`** ReDoS — a stale lockfile, every parent admits 7.8.6: `pnpm update semver`.
  The second `minimatch` advisory (GHSA-c859-jr93-m5j4) is dev tooling only and joins DEP-6.

## Ruled out

- Every app command is in `invoke_handler`, `build.rs` and the `main` capability only; the question
  window's commands are its own and check the caller's label.
- `write_file_durable` path spellings: `..`, trailing dots and spaces, `::$INDEX_ALLOCATION`,
  `\\?\`, `\\.\`, drive-relative, 8.3, case — each fails closed.
- `remote.rs` and the web fetcher: https, exact hosts, no userinfo or port, redirects re-checked,
  8 MB on decoded bytes, timeouts; every downloaded file checked against its git blob SHA.
- The updater: endpoint and key compiled in, no page arguments, no downgrade.
- Prose: 31 known payloads (mutation XSS, `javascript:` in every spelling, SVG links, remote
  images, `background`, `srcset`, forms, `base`, `meta`) through the block and inline renderers in
  chromium — none survives but `id`/`name` (P6). Fifteen pathological shapes render under a second
  but P1, P4 and P5.
- The IPC over `postMessage`, the path the Linux AppImage takes: forced on a running app, the ACL
  still refuses an ungranted command, the durable write carries bytes intact, and every call after
  the first goes that way (Windows desktop). On Linux (WebKitGTK under WSL, the probe build) the
  page is on `postMessage` from its first call, the AppImage's case, and the same refusal and bytes
  hold. Tauri decides local or remote from the webview's own URL and checks the invoke key on both
  paths.
- S6 and S15 on Linux (WebKitGTK under WSL): `/dev/page-reach` passes whole (dialog commands
  refused, no second window, left and middle clicks on an outside link cancelled), and a navigation
  set from script, past the link handler, leaves the window on the app.
- Plugin sandbox: no global reaches outside (`WebAssembly`, `Atomics`, `__TAURI_INTERNALS__`,
  `fetch`, `importScripts` absent); output capped before parse and held to its schema; consent
  hashes both files and evaluates the hashed bytes. 30 000 derives: time flat, memory 93 → 105 MB.
- Character import: slug ids, a new id each time, `photo` stripped. Portraits re-encoded. Character
  migrations refuse an unknown version cleanly. Translation backups restore through a whole-tree
  swap.
- Table link: the November audit's fixes hold (66 tests pass with the feature); frames bounded
  before allocation; records signed per domain and table; keys only in the OS store.
- Keyboard: Tab through the roster, combat, builder, compendium, settings and translate screens at
  1536 px — no trap, no stop on a hidden or inert element, every stop shows its focus.
- The web build's CSP has `script-src`. No secret in the tree or in history since `dc5f4a06`.

## Not checked

- [x] **N3 live** — `?part=pick` and `?part=move` on the Windows app, the picker answered by
  `tools/answer-folder-picker.ps1`: nothing beside the data folder is readable or writable, and a
  real move lands a character saved after it in the new folder (the 0.8.2 audit's D2 on today's
  path, where the first run asks nothing and a pick happens only in a move).
- [ ] **T1, T4 and half-open connections on two machines**, and iroh/quinn's own connection limits.
- [ ] **macOS** — there is no macOS build; see the list below.

### On macOS

There is no macOS build: one is made on a Mac (Xcode command-line tools, Rust, Node, pnpm), or by
a `macos-latest` CI job, and is unsigned, so it opens through Open in the context menu. Each item is
a `/dev/` probe run on it, as on Windows:

1. The data-folder pointer and `plugins.json` in Application Support — where `$APPCONFIG` and
   `$APPDATA` are one folder — are refused to page script (`/dev/durable-write`, `/dev/page-reach`).
2. N1: a file, or an `.app`/`.command` folder, offered as the data folder and opened
   (`/dev/data-dir-kind?part=file`).
3. N3: a move to the home folder — whether `~/.ssh` and dot-files become reachable
   (`?part=pick`).
4. S6 and S15 in WKWebView: middle click, `target=_blank`, a navigation set from script
   (`/dev/page-reach`, `?part=linux` for the navigation and the postMessage IPC).
5. The updater refuses a downgrade and every page argument (`/dev/self-update`).
6. The table's question window: above every window, focus on the refusal, and whether the page can
   destroy it (`?part=question` on a `--features table-link` build).
7. A table's key in the Keychain, not in a file, and whether macOS asks before handing it out
   (`table-link.md` marks this "to audit").
8. A second launch focuses the open window.

## Docs this audit proved wrong

Corrected in the same change:

- `internals/table-link.md` and `table_link/question.rs` said the page holds no permission to close
  a window; it holds `core:window:allow-destroy`.
- `internals/security.md` §2 and §11 stated the plugin stall as about 150 ms and `write_file_durable`
  as confined to granted folders without saying it compares unresolved paths.
- `internals/plugins.md` ▸ Budgets stated the backstops as a bound on time.
