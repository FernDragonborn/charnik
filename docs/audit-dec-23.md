# Audit — 0.9.0-pre (`b1d9852f`)

A full security audit (blind pass + base pass) of the app as it stands before 0.9.0: what changed
since the last one (`90bccedd`) — the browser seat, the plugin budgets, the native commands, the
workflows — and every entry point again: import, packs, prose, plugins, the updater, the table's
wire, the web build. Every earlier finding was checked for its fix and for the next way to the same
effect.

The threat model is `internals/security.md`: content, packs, imported files, pack hosts and every
peer are untrusted, and the page is the thing being contained. **No way was found from any of them to
running code or to script in the page**: the findings marked "needs page script" are the second line
failing.

- **CONFIRMED** — reproduced by a probe, a test or a script, or read in the exact library source.
- **LIKELY** — the code does this; what would confirm it is named.

A box is ticked by the rule in `internals/work-artifacts.md` and no other way.

## N · Native seams and the updater

- [x] **N1 · A folder made inside the data folder could become the data folder, and be opened** — high
  · macOS, needs page script · LIKELY (that a Mac opens the bundle was not run; that the path was
  accepted is in the code). A macOS app bundle is a directory, so the check for one passed it.
  `lib.rs` ▸ `set_data_dir`, `open_app_dir`. Fixed: only a folder that was itself picked, proposed or
  restored is accepted. Held by `/dev/page-reach` on the Linux app.
- [x] **N2 · The opener's reveal command took any path** — low · needs page script · CONFIRMED (the
  plugin's source: no scope). It opens a file manager anywhere, tells whether a path exists, and on
  Windows may sign in to a network share the page names; `write_file_durable` touched a path before
  trusting it, to the same end. Fixed: the permission is gone, `reveal_data_dir` shows only a folder
  this session granted, and a write is compared as written before it is resolved. Held by
  `/dev/page-reach` and `/dev/durable-write` on the Linux app.
- [x] **N3 · The updater took a signature that names no version** — low-medium · needs control of the
  update endpoint's answer · CONFIRMED (0.7.0's published signature has none, 0.8.0's does; the
  plugin's source accepts it by default). An answer could call an old signed release a new one.
  `tauri.conf.json` ▸ `updater`. Fixed: `requireSignedVersion`. Held by the plugin's own tests.

## C · Content and imports

- [x] **C1 · A pack could take the SRD's name on its rows, past the question that asks about it** —
  medium · needs an installed pack · CONFIRMED (a row won over the official one). The check read the
  file's header and the loader prefers a row's own `source`. `remote/install.ts`, `remote/diff.ts`.
  Fixed: `sourcesIn` reads both, for a claimed source and for a changed one. Held by
  `install.test.ts`.
- [x] **C2 · Prose of one cell held the page for up to a minute** — medium · needs a pack · CONFIRMED
  (sixty thousand characters of `*a_`: 62 s; a 30 KB table of empty rows: 9 s; a run of spaces and a
  link with entities after it: quadratic). `content/markdown.ts`. Fixed: prose too long, or a block too
  dense in emphasis or cells, shows as its text. Held by `markdown.browser.test.ts`.
- [x] **C3 · A character's file or an effect could ask for millions of buttons** — low · needs an
  import · CONFIRMED (to the count). `play/turn.ts`, `rules/spellcasting.ts`. Fixed: a turn holds 20 of
  a kind and a spell level 50 slots. Held by `turn.test.ts` and `spellcasting.test.ts`.
- [x] **C4 · A report kept part of an account name with a space in it** — low · needs the user to press
  Send · CONFIRMED. `diag/bundle.ts`. Fixed: a folder name is replaced up to the next separator. Held by
  `bundle.test.ts`.

## PL · Plugin sandbox

- [x] **PL1 · A consented plugin held the app for minutes, at zero steps, and was never disabled** —
  medium · needs a consented plugin · CONFIRMED (big-integer powers: 60 s and "ok"; copies, spreads and
  `decodeURIComponent` in a loop: 3–7 s). The builtins were charged by a list, and what the list lacked
  was free. `effects/plugin-sandbox.ts`. Fixed: no way to make a big integer is left, the list covers
  copies, iterators and codecs, and a run over a second is a limit trip whatever it counted. What an
  operator does natively can still stretch one run to seconds (measured: 9 s), three times, before the
  handler is disabled. Held by `plugin-sandbox.test.ts`.

## T · Table link

- [x] **T1 · A player sent away could be seated by a connection already waiting** — medium-low · needs a
  modified build the GM once let in · CONFIRMED (the test fails without the fix). `session.rs` ▸
  `seat_player`. Fixed: the key is asked about again where the seat is taken, and the welcome has a
  deadline. Held by `a_seat_sent_away_while_its_second_connection_waits_is_not_seated_by_it`.
- [x] **T2 · A key showing the same table code took under a minute to find** — medium-low · needs the
  invitation swapped on its way · CONFIRMED (47 s on one core). `wire.rs`. Fixed: nine digits off a slow
  hash (`table_code`). Held by `wire.rs` tests.
- [x] **T3 · A peer could park hundreds of megabytes before the GM answered** — medium-low · needs the
  invitation · CONFIRMED (a second stream opened; the sizes are the library's defaults). `session.rs` ▸
  `bind`. Fixed: one stream, 256 KiB unread (`transport_limits`). Held by
  `a_peer_gets_one_stream_and_views_reach_the_page_at_their_pace`.
- [x] **T4 · A seat could hand the GM's page tens of megabytes of views a second** — low-medium · needs a
  modified build the GM let in · LIKELY (the rate is arithmetic). Fixed: `VIEW_PACE`. Held by the same
  test.
- [x] **T5 · Smaller** — low. An app of another version could repeat its notice at will; a thirteenth
  player could be let in while the twelfth was being asked about. Fixed: one notice per key while the
  door stays open, and the seats are counted again after the wait.

## W · The web build and the workflows

- [x] **W1 · The web demo's update deleted other sites' caches** — low · CONFIRMED (in the code: every
  cache of the origin but its own went). The origin is shared with other GitHub Pages sites.
  `service-worker/index.ts`. Fixed: only caches of its own name.
- [x] **W2 · A fork's branch named `main` could start a deploy** — low · LIKELY (GitHub's documented
  filter; not run). It deployed this repository's own `main`, even one whose checks failed.
  `pages.yml`. Fixed: only a push to this repository deploys, and what it deploys is the commit
  that was checked.
- [x] **W3 · The release job ran actions by a movable tag beside the signing key** — low likelihood, high
  impact · CONFIRMED (read). `release.yml`, `pages.yml`. Fixed: every action there is pinned to a
  commit; dependabot moves the pins.

## Open

- [ ] **A GM's log can be filled by one seat**: 500 records, one a second. Low; needs a player the GM let
  in, whom the GM can send away.

## Ruled out

- The question windows: their own page, words compiled in, the answer believed only by label.
- Downloads: pinned hosts, no redirects off them, 8 MB while reading, each file against its blob SHA.
- Prose: every `{@html}` passes the one sanitising seam. Thirty-odd hostile shapes at 20 000–90 000
  characters render in about a second or show as text.
- The browser seat: the same Rust and the same schemas as the desktop; it asks before it dials, and keeps
  nothing.
- Secrets: none in the tree or in history. `pnpm audit` reports nothing; `cargo audit` reports
  unmaintained and yanked crates only.
- The plugin sandbox: `Function` and every function's `constructor` are gone with `eval`.

## Not checked

- macOS and Windows: N1's bundle (`work/mac.md` ▸ MAC-SECURITY) and N2's share were not run on either.
- The repository's settings on GitHub: branch rules, who may approve the `release` environment.
