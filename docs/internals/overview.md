# Architecture

> For maintainers. What Charnik is made of and how a value travels from a CSV row to a number on the
> sheet.

## The shape

Charnik is a **Tauri v2 desktop app** wrapping a **SvelteKit SPA** (`adapter-static`, TypeScript) in
the system webview, with a free web build of the same SPA beside it. There is **no HTTP server** —
not in the desktop app, not anywhere. Standalone desktop is the case that matters; reaching your
own data over LAN or remotely is not a goal, and the absence of a server is a security property as
much as a simplicity one (`security.md`). The one thing that listens is a table the user opened
(`table-link.md`), for as long as it is open.

The Rust side stays minimal: configuration, capabilities, and the official plugins. The whole
TypeScript side runs without Rust; only the Tauri wiring needs it.

## The path a number takes

```
CSV on disk
  → Storage (Tauri fs · node/in-memory · IndexedDB + fetch)
  → content loader (parse, validate, merge by type, index by source:id)
  → rules core (pure, per-system)          → {value, trace, notes}
  → applyEffects (one seam, removable)     → {value, trace, notes}
  → view-model (typed class, one per view)
  → components (thin shell)
```

Each arrow is a seam that can be tested from the left side alone. The loader does not know about
Svelte, the core does not know about effects, and nothing above `Storage` knows about Tauri.

## Storage is the only way to touch a file

All file IO goes through the `Storage` interface — `read` / `write` / `list` / `watch`, confined to
the data directory. There is no scattered raw `fs`, and **nothing above the interface imports Tauri**.
Two eslint rules pin that — `no-restricted-imports` for static imports and `no-restricted-syntax` for
the `import()` expressions the first one cannot see — and six paths are exempt: `lib/storage/tauri.ts`
(the seam), `lib/update/**` (the desktop updater), `lib/diag/**` (the logger),
`lib/content/remote/tauri-fetch.ts` (the pack fetcher's HTTP client, per `security.md` §5),
`lib/effects/plugin-prefs-tauri.ts` (the plugin consent record, which Rust owns) and
`lib/table-link/tauri.ts` (the table link's commands and events, below).

**Every mutation through it is logged.** `getUserStorage()` hands out the chosen impl wrapped in
`withWriteLog` (`storage/logged.ts`), so each `write`/`mkdir`/`remove`/`rename` leaves a `debug`
breadcrumb and each failure an `error` — one wrapper at the one seam, rather than a call per site.
READS are deliberately silent: a missing file is how half the app asks whether one exists, so
logging those would bury the writes that went wrong. Paths are redacted first (`redactPath`), because
a `characters/` slug is taken from the character's NAME.

**The app logs where it talks to something it does not control, and each such path has ONE call.**
Besides the storage wrapper: every pack REFUSAL goes through `fail()`
(`remote/pack-update-state.svelte.ts`), with the milestones that are not failures as lines of their
own; plugin discovery and consent (the scan's count, a consent granted with its code hash or revoked,
the kill switch, every `loadError`); a character save refused or failing validation or migration, a
backup ring that has stopped being written, and a restore naming its snapshot; and the seed, with the
versions it moves between and how many files it kept as the user's own. **Play-state mutation is
deliberately NOT logged** — a rest or a spend is the character's own record, not a diagnostic.
`Platform`/`detectPlatform` live in `storage/platform.ts` rather than in the provider because
`diag/logger.ts` asks which platform it is on, and the provider importing the logger back would be a
cycle.

- **Desktop** — Tauri fs, scoped by capabilities to the data directory and content roots, with
  traversal rejected.
- **Android** — the same Tauri fs over the one folder the system gives the app
  (`Android/data/<id>/files/Documents/charnik`). No picker, no file manager shows it, and it goes
  with the app, so what the player owns has to leave by export (`../work/release.md` ▸
  ANDROID-DATA). `isMobileOs()` (`storage/platform.ts`) and Rust's `cfg(mobile)` draw the same line:
  the operating system, never the size of the screen. The system may end a hidden app without
  another event, so hiding it writes what is pending, there and in a phone's browser.
- **Tests** — a node and in-memory implementation.
- **Web** — IndexedDB or OPFS, never `localStorage` (a 5 MB cap is not a storage story). The shipped
  packs are fetched as static assets once and seeded into IndexedDB, as the desktop seeds them onto
  disk, so a translation or an edit of a shipped row saves; `watch` is a no-op, and there is no
  folder picker. Browser storage is evictable, so **export is the backup story**. The build installs
  as an app (`static/manifest.webmanifest`) and opens offline: `src/service-worker/` caches every
  file of the deploy under its version, is registered on the web only (a desktop build ships its own
  files), and a new deploy takes over once every tab of the old one is closed — or at once, when the player
  presses Update on the standing notice that says it is in (`src/lib/web/web-update.ts`), which saves
  what is pending and reloads. It never reloads on its own, as the player may be mid-edit.

**`dataDir` is a folder the user can FIND.** "You own your data as plain CSV" is not true of a
hidden per-app directory nobody can name, so the default is `<documentDir>/charnik` — visible, and
literally called charnik — never `%APPDATA%\io.github.ferndragonborn.charnik`. First launch proposes
that path in a dialog and lets the user pick another; the answer goes in a tiny pointer config at
`appConfigDir()/config.json` (`{ dataDir }`), the one app-managed file they never edit, and
resolution is pointer-then-default. Settings ▸ Data & app shows the path, re-picks it, and reveals it in
the OS file manager — Rust opens it, since the page may name WHICH app folder and never a path.
Capabilities statically allow `$DOCUMENT/charnik/**` and nothing of the app's own directories; a
folder the user picks anywhere else is granted at runtime by a Rust command
(`app.fs_scope().allow_directory`), re-applied on every startup for a saved custom path.

## TableLink is the seam a table stands on

A GM's app and the players' apps exchanging data is one interface, `TableLink`
(`lib/table-link/types.ts`), chosen in one place (`getTableLink`) the way a `Storage` is. The
desktop implementation is a transport in Rust; everything else has no table and says so.
`table-link.md` is the specification — who is trusted, the wire, the relays, the native
questions — and this is the shape the rest of the app sees.

- **The calls stand on a SEAT.** `host` answers a GM's seat and `join` a player's; both `leave()`
  and `subscribe(listener)`, a player's `publish`es and `respond`s, a GM's `request`s,
  `dismiss`es and opens or shuts the door. A player's seat has no way to ask and a GM's none to
  publish, so the role is the type. Every call answers delivered or not delivered — there is no
  queue — and a seat that was not given says why.
- **A player publishes the table's view of their sheet**: what a GM reads across a table, each
  number with its trace (`table-link/view.ts`). The GM's app renders it and derives nothing from a
  peer's tokens.
- **A GM asks one of four typed requests** — take this damage, be healed, take this state or
  effect, make this roll — naming catalog ids and numbers, never a token or a dice formula. Rust
  refuses a request carrying any other field. A request never applies itself: it arrives, the
  player sees it and answers, and a roll made travels back in the answer.
- **Rust pushes six events down one channel**, told apart by `kind`: a participant joined, a
  participant left, a view arrived and an answer arrived (to a GM), a request arrived and the
  connection's state changed (to a player). Each is held to a bounded schema before a listener
  hears it (`table-link/wire-schema.ts`).

**The Rust half is one Cargo feature, `table-link`, ON in a release and off in a plain build.** The
release workflow passes it; `pnpm tauri dev` and `pnpm tauri build` leave it out unless asked. It
carries the transport and its commands (`src-tauri/src/table_link/`), their entries in `build.rs`,
the crates only they use, and their capability file, which sits in a folder of its own
(`capabilities/table-link/`) and is read only when the feature is on — a capability naming a
permission the build does not declare fails the build. CI builds the feature and runs its tests (`ci.yml` and
`ci-mac.yml` ▸ `table-link`), since no `pnpm` gate does. The page learns which build it is in by CALLING: a command
that is not there is refused, and `lib/table-link/tauri.ts` reads the refusal as no table, the
same answer `noop.ts` gives the web build. There is no second switch to keep true to Cargo's.
`/dev/table-link?expect=on|off` asks the running webview in either build.

The web build is a **Storage-seam swap and nothing else** — the SPA deploys to GitHub Pages as-is,
`PUBLIC_PLATFORM` picks the factory, and export/import uses the identical `character.json` and bundle
formats, so a character moves between desktop and web with no conversion. Pages needs `base` on every
link and a `404.html` SPA fallback.

## Where the pieces live

- **`src/lib/rules`** — the pure core. See `rules-core.md`.
- **`src/lib/effects`** — the removable effects module, joined at `applyEffects`. See `rules-core.md`
  and the normative `effects.md`.
- **`src/lib/content`** — loading, merging, validating, hashing, and writing CSV. See `content.md`;
  external packs are in `packs.md`.
- **`src/lib/character`** — the save schema and the derive pipeline. See `characters.md`.
- **`src/lib/play`** — play-state actions as pure functions, with the rules that follow a change
  inside them. See `actions.md` ▸ Where a mutation lives.
- **`src/lib/storage`** — the interface and its three implementations.
- **`src/lib/components`, `src/lib/styles`** — shared components and the one global stylesheet.
- **`src/routes/<view>`** — a view-model class plus thin components; one that outgrows its file
  composes named subsystems, mapped in `ui.md`.
- **`src-tauri`** — the Rust shell, capabilities, and plugin registration.

## Live switching

Language, active system, theme, and per-character layout all switch **live, through reactive stores,
with no reload**. Views derive from the shared content store rather than caching the graph at mount,
so rotating the graph re-renders every list without touching the open character's play-state or
draft. A CSV edited on disk is picked up by the watcher, which reloads the whole graph — measured at
~90 ms for 2866 rows, which is why nothing parses incrementally (`packs.md`, and `content.md` for
why the watcher must ignore the app's own writes).

**One coordinator resets every cache**, or a view goes stale while its neighbour updates: the storage
root, the graph, the roster, spell access, and search all rotate together in `reloadContent()`. The
heavier `reloadApp()` — flush pending writes, then reload the webview, not the process — stays the
fallback and is what a changed data folder uses.

**The reload keys are read as a browser reads them** (`reloadIntentOf`). On desktop F5, Ctrl+R and
the refresh chip are one act — `reloadContent()` and the roster, which says that it ran in a note
under the chip, since nothing on screen moves when the disk held nothing new — and Ctrl+Shift+R,
Ctrl+F5 and Shift+F5 are `reloadApp()`. On the web the keys are the browser's own; only F5 is
taken, so the reload has the pending writes on disk first. A reload that goes ahead leaves a mark
in sessionStorage (`stores/flash.ts`), and the page that loads next says under the same chip that
the interface was reloaded — unless the reload came with a message of its own, as a moved data
folder's does.

**Back and Forward are the browser's keys too** (`historyStepOf`): on desktop Alt+← and Alt+→ on
Windows and Linux, and Cmd+[ and Cmd+] on a Mac, step through the app's history, since a webview does
not reliably give them. On a Mac Option+arrow is the caret's own, a word at a time. On the web the browser keeps them.

## Toolchain

Building the desktop app needs Rust (rustup) plus the platform's native toolchain: MSVC C++ Build
Tools and WebView2 on Windows, webkit2gtk on Linux. `pnpm` is the package manager (node 22), and
Vitest runs the core.

`package.json` is the list of dependencies; do not keep a second copy of it in prose. What it cannot
say: file-watching goes through the Tauri fs plugin's `watch` **Cargo feature**, never `chokidar` —
and granting the capability is not enough on its own, because a permission does not compile the
command in (`tooling.md`).
