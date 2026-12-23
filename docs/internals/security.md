# Charnik — Security plan

Companion to [plan.md](../plan.md). Charnik is a **standalone Tauri desktop app** (no HTTP
server). The risks are **untrusted content** (CSV/JSON, shared homebrew, bundle/content-pack
imports), **file-system scope**, and — in a build with the table link, for as long as a table is
open — **another app's bytes**. Security tasks are **woven across roadmap phases**, not one late
step.

## Threat model & assumptions
- **No network server, and nothing listening unless a table is open.** Single local user, single
  app instance. (This is why the server-era controls — localhost bind, LAN token — are gone.)
  The **updater is an outbound HTTP *client*** (GET on the GitHub releases endpoint via
  `plugin-updater` in Rust) — not a server, and not webview `fetch`. It listens on no port
  and is governed by **two app commands**, not the CSP (§2 ▸ The page says check and install).
- **Content is untrusted input** — it may come from strangers (shared packs, imports).
- **Assumption**: personal desktop use; not multi-tenant. One instance is ENFORCED on desktop
  (`tauri-plugin-single-instance`: a second launch focuses the open window), because every save
  writes a whole `character.json` from memory and a second process would be a second writer.
  Writes are atomic, serialised per character, and refused when the file is not the one the app
  last held — a folder-sync tool that changes a character under a running app raises a question
  instead of losing to the next save (`characters.md` ▸ One writer per character).
- **The table link is the one networked module, and every release carries it** (the
  `table-link` Cargo feature, off in a plain build). A table is the only time the app accepts
  a connection or dials a peer, and each is preceded by a native question: opening a table,
  joining one, letting a player in. **Every peer is taken to be a modified build.** What a peer
  may see, ask and send, where each frame is bounded, and which relays an endpoint may use are
  `table-link.md`; the attack catalog it answers is `docs/research/table-link-threats.md`.

## Decisions / controls
1. **No HTTP server.** Tauri loads the SPA from a bundled protocol in the webview; the
   frontend talks to the OS only through scoped Tauri commands/plugins. No port is open except
   the QUIC endpoint of a table the user opened or joined, which closes with it (`table-link.md`).
2. **Tauri capabilities / least privilege.** Grant only the plugins we need (`fs`,
   `path`) and **scope `fs` to `dataDir`/roots** — no broad filesystem access.
   Path traversal is blocked by the fs scope *and* validated in the `Storage` interface.
   > **Where the desktop sandbox is actually decided** (`src-tauri/src/lib.rs`). The fs scope is not
   > static: it is widened at runtime to whatever data folder the user chose, and the rule for who may
   > widen it lives in Rust, not in the capability file.
   >
   > - `pick_data_dir` opens the OS folder dialog, makes `<picked>/charnik` — the move's target — and
   >   records only that in `GrantedDirs`, a session set the renderer cannot write to. The picked
   >   folder itself is never granted: it may be the home folder, and a recursive grant on it would
   >   hand page script everything beside the data. A file standing where the data folder goes is
   >   refused here, in `set_data_dir` and at startup, since the folder is what `open_app_dir`
   >   hands the OS opener, and the opener runs a file. The page holds no permission of the dialog plugin:
   >   its `open` and `save` put whatever the user picks straight into the fs scope, past this set, so
   >   a granted one would let page script word a picker ("choose your portrait") that hands it a
   >   folder. Rust draws every dialog the app shows. Only a human click, or the saved pointer re-granted
   >   at startup, puts a path in it.
   > - `set_data_dir` persists a path to the pointer **only if it is a path in that set**, so page JS cannot persist an arbitrary directory for a silent grant next launch. A
   >   folder inside a granted one is not enough: script can make one there, a macOS app bundle
   >   among them, and `open_app_dir` hands the data folder to the OS opener. **One path needs no pick: the first-run proposal**, `<Documents>/charnik`, which Rust
   >   computes itself (`proposed_data_dir`) — so the page can ask for that folder and no other,
   >   and the first run, which asks nothing, adopts exactly it. Where a Linux
   >   system declares no Documents folder (`xdg-user-dirs` never ran) the proposal is
   >   `<home>/charnik`, which is outside the static scope and reachable only once it is accepted.
   > - **A granted folder is granted twice on Unix**, because the fs plugin's runtime scope —
   >   where `allow_directory` writes — is always built with the Unix default, a `**` that does
   >   not match a name starting with a dot, and the plugin's own `requireLiteralLeadingDot`
   >   setting never reaches it. The app keeps files of its own under such names
   >   (`content/.seed-version`, `.pack-cache`), so the same folder is also added as a runtime
   >   capability, whose scope does honour the setting (`lib.rs` ▸ `allow_dot_paths`). The static
   >   denies stand over both.
   > - `apply_saved_data_dir` re-grants the saved path at startup **with no check**, which is sound
   >   only because the pointer file is Rust-owned and `set_data_dir` is the one thing that writes it.
   >
   > - The saved path is checked before it is granted (`is_grantable`): absolute, no `..`, and a
   >   folder inside a drive or filesystem root rather than the root. A pointer that fails reads as
   >   absent, so the app lands on first run.
   >
   > The pointer lives beside the app config, not in the data folder — so a restored backup cannot
   > arrive pointing somewhere new, the same posture consent hashes take (§4).
   >
   > **The webview has no capability over the app's own directories.** `$APPCONFIG` and `$APPDATA`
   > are ONE directory on Windows and macOS (`dirs` returns the roaming app-data folder, or
   > Application Support, for both), so a write grant on either is a write grant on the pointer.
   > The capability therefore DENIES both, with `$APPLOCALDATA`: the fs scope is
   > `$DOCUMENT/charnik` plus whatever folder Rust granted. `fs:default` is not used, because it
   > carries a scope over every app directory that is global — it applies to the write commands
   > another permission enables, not only to the reads it names. Anything that must be out of page
   > script's reach — the pointer, a remembered table (`table-link.md` ▸ Remembering a table) —
   > goes in those directories, written by a Rust command; a table's key goes further, into the
   > OS's credential store. `open_app_dir` is the same rule for the file manager: the page
   > says `data` or `logs`, Rust resolves the folder, opens it only if it is a folder, and the
   > opener's `open_path` is not granted. Nor is its `reveal_item_in_dir`, which `opener:default`
   > carries and which takes any path, a network share included: `reveal_data_dir` shows only a folder
   > this session granted.
   >
   > **Verified on Windows and on Linux** (under WSL): the data folder reads and writes, a
   > dot-prefixed file included; a portrait loads; both folders open; a second launch hands over;
   > and a write, a read, a copy and a rename onto the pointer, and a write anywhere in the app's
   > own directories, are each refused. On Linux `$APPDATA` and `$APPLOCALDATA` are one directory
   > and `$APPCONFIG` another. There is no macOS build.
   >
   > **The app's own commands are under the ACL like a plugin's.** `build.rs` declares every
   > command `lib.rs` registers (`AppManifest::commands`), which gives each an `allow-<command>`
   > permission, and the capability lists the ones the `main` window may call. An undeclared
   > command is callable from any local webview whatever the capability's `windows` list says, so
   > a new command is added in three places — the handler, `build.rs`, the capability — and a
   > call without its permission is refused by name.
   >
   > **The page says check and install, and nothing else** (`src-tauri/src/self_update.rs`).
   > `check_app_update` and `install_app_update` take no arguments: the endpoint, the key and the
   > version comparison are the ones compiled in, a signature that names no version
   > is refused (`requireSignedVersion`: releases up to 0.7.0 have such ones, and an answer calling one
   > of them newer would install it), the release an install takes is the one the last
   > check found, held in Rust, and the restart is the one that follows an install. Progress reaches
   > the chip as events. The updater plugin is initialised for its Rust API alone — the capability
   > grants none of its commands, whose `check` takes `proxy`, `headers`, `target` and
   > `allow_downgrades` from the caller — and the process plugin is not in the build, so page script
   > can neither move the user to an older signed release nor quit or restart the app.
   > `/dev/self-update` asks the running webview for each of those and expects a refusal.
   > `/dev/page-reach` does the same for the dialog plugin's commands and for `window.open`, and
   > presses an outside link with each mouse button.
   >
   > **The table link's commands are in every release.** They sit behind the `table-link`
   > Cargo feature, off in a plain build, with their capability file (`overview.md` ▸ TableLink is the seam a table
   > stands on). The page can ASK for a table and cannot have one: `host`,
   > `join`, each admission and a return are answered by the person in a window Rust opens and
   > believes an answer only from (`table-link.md` ▸ Going online is a question the page cannot
   > answer), whose words are compiled in, and the page supplies a locale and names that are printed as quoted data. A
   > GM's request is a closed set of typed, bounded fields — an unknown field or kind is refused
   > in Rust, so a token or a formula has no way in — and a peer's event is held to a bounded
   > schema before the page's own code hears it (`table-link.md`). `/dev/table-link` asks the
   > running webview in both builds. Reopening a shut door and dismissing a seat ask the
   > question window too. Shutting the door, leaving a table and forgetting a remembered one do
   > not, as an accepted risk: each only takes away its own person's way in, so the worst page
   > script gets from them is that person off their own table.
   >
   > **The log takes only what the app itself says.** `tauri-plugin-log` installs the
   > process-global logger, so it is filtered to the page's own lines (`webview`) and this crate's:
   > unfiltered, every dependency's output reaches the file, and the Webview target hands it to
   > page script.
3. **All IO via the `Storage` interface.** One audited seam; no scattered raw fs; nothing
   above it imports Tauri. The node/in-memory test impl exercises the same validation.
   > **Precisely**: the Tauri and memory impls call the shared
   > `sandboxRelative`; `NodeStorage` validates differently — it resolves the path and then requires
   > the result to be inside its root — so containment holds in all three, but the node one accepts
   > inputs the seam rejects (`a/../b` resolves back inside). "The same validation" means the same
   > guarantee, not the same function.
4. **Effects are data, never code.** The effects engine is a **fixed-vocabulary
   interpreter**, not `eval`/a DSL (incl. user-entered custom effects; free text is inert
   display). Malicious content can't execute — worst case it's flagged in content-health.
   Expressiveness comes in **three layers**, never by putting code in a CSV cell:
   - **L1 declarative bounded vocab** (data: `kind:target:value` tokens; the fixed `kind` set is
     `EFFECT_KIND` in `effects/token-parser.ts`, listed in `effects.md`) — ~95%. There is no `op`/`when`/
     `scope` token dimension: `op` (add/set/mult) is a pipeline-internal concept, and "when"
     (conditionality) is expressed by the L2 guard `<cond> ? <token>`, not an L1 field.
   - **L2 safe value-expressions** (`1d4`, `prof*2`, `ceil(level/2)`): OUR dice+arithmetic
     parser, non-Turing-complete, whitelisted variables, **no `eval`**, no host access.
   - **L3 plugins** (long tail): first-party/signed handlers registered on the engine seam
     are trusted/easy; **community plugins run in a QuickJS-in-WASM sandbox** —
     `quickjs-emscripten`, a narrow host API that only takes effect-context and returns
     `{value, trace, notes}` contributions, hard time/memory limits, **no DOM / no Tauri `invoke` /
     no fs / no network**. Never raw dynamic-`import`, never an unsandboxed Worker-with-bridge.
     > **The budgets are counted, and that buys determinism with stall time.** Per call 100
     > interpreter steps, per derive 400 (PLUGINS §5) — a count of QuickJS interrupt checks, kept
     > by the host, so a plugin cannot report its own cost and a busy machine cannot fail an honest
     > one. QuickJS checks about once per ten thousand branches, and a native builtin runs between
     > two checks, so every builtin whose work grows with its input charges steps for the characters
     > or elements it reads and returns (16 Ki per step), through a host function that throws once
     > the budget is spent. Wall-clock backstops sit behind the counts — 50 ms a call, 100 ms a
     > derive — and a call or boot that ENDS over its step budget is a limit trip whatever it
     > returned, so a handler that catches the throw has still tripped. The rebuild after a trip
     > is charged to the call that pays for it, and three trips disable the handler. Big
     > integers are out altogether, since one operator on them runs for as long as their digits ask.
     > What stays uncounted is what an operator does natively — comparing two long strings, reading a
     > number out of one, spreading an object — which a loop can stretch to seconds before the next
     > interrupt check; a run over one second is therefore a limit trip on its own. The stall itself
     > stays: stopping native code mid-run needs a thread the host can kill, and derive is synchronous.
     > Tightening the backstops narrows the margin an honest handler has on a loaded machine — that
     > trade, not containment, is what those numbers decide: no budget lets code out of the sandbox.
   Every layer keeps the `{value, trace, notes}` contract so contributions stay explainable.
5. **Webview hardening.** Strict Tauri **CSP** — `default-src 'self'` (webview may only load
   its own bundled resources) plus `connect-src 'self' ipc: http://ipc.localhost`,
   `script-src 'self' 'wasm-unsafe-eval'`,
   `style-src 'self' 'unsafe-inline'`, `img-src 'self' data: blob:` (a portrait is a blob URL),
   and three directives `default-src` does NOT stand in for: `form-action 'none'`,
   `base-uri 'none'`, `object-src 'none'`. The WEB build carries `script-src` and the last four
   as a `<meta>` (`vite.config.ts` ▸ `csp`), with SvelteKit adding the hash of each page's own
   bootstrap script — Pages cannot send a header, and a `default-src` or a `connect-src` in that
   meta would also be enforced inside the desktop webview and cut Tauri's IPC channel. The two
   sources `connect-src` adds are that channel (`ipc://localhost` on macOS and Linux,
   `http://ipc.localhost` on Windows): Tauri does not add them to a policy of ours, and without
   them every call falls back to `postMessage`, where a file's bytes travel as a JSON array. They
   reach only the app's own commands, which the capabilities still guard; no other host is
   reachable. Neither policy allows `eval`,
   so zod is told it runs without compiled parsers (`hooks.client.ts`) rather than probing for
   them with `Function('')`, which each policy would report. The `'wasm-unsafe-eval'` is **required** because the
   app instantiates WebAssembly (`xxhash-wasm` for content hashing today; the QuickJS effects
   sandbox later); it permits WASM compilation only, **not** general `eval`. Without it
   `default-src 'self'` blocks `WebAssembly.instantiate` and content fails to load. The
   style `'unsafe-inline'` is **insurance, not a confirmed need**: Svelte 5 applies dynamic
   `style="…"` via CSSOM (`style.cssText`), which CSP doesn't govern — verified working on
   WebView2 (Windows) without it — but the templates also carry static inline `style`
   attributes, and other engines (WebKitGTK on the Linux AppImage) may enforce `style-src`
   against those where Chromium doesn't. Allowing inline **styles** (not scripts) is
   low-risk — content is data, never HTML, so there's no injection path to abuse it. No remote content loading; no inline
   script; external links open in the OS browser, not the app webview. CSP governs the
   **webview's** network only; it does **not** cover the updater (see below).
   > **Prose may not deceive either.** DOMPurify's defaults stop script and keep a `<form>`, a
   > `<style>` element and the `style` attribute — enough to post a typed password to a stranger
   > or draw a fake dialog over the app. The one sanitising seam (`content/markdown.ts` ▸
   > `PROSE_POLICY`) forbids all three, with the form controls; `form-action 'none'` is the second
   > line behind it. The same seam, and it is the only one — the inline fragment and a catalog
   > string go through it too — keeps a `class` only when the renderer wrote it, drops every
   > `data-*` and the legacy `background` attribute (a browser still loads it as an image on a table
   > or a cell), and lets an element FETCH only what travels with the page: a `data:` image or a path
   > on the app's own origin. A remote `<img>` or `<svg><image>` is a request to a stranger's
   > server the moment a row is read, and `img-src` is a second line behind that rule rather than
   > the only thing in front of it. A link keeps its address: following it is the reader's act.
   >
   > **How, since content prose IS rendered HTML** (`ArticleProse` runs `{@html}` over
   > marked+DOMPurify, which strips anything executable and correctly keeps `<a href>`): ONE
   > capture-phase listener in the root layout, on `click` and on a middle-button `auxclick`, sends
   > every cross-origin link to `plugin-opener` and cancels the navigation — including one in a
   > scheme the capability won't take, which is cancelled without being opened. Behind it, no page
   > gets a second window: the main window is built in Rust (`lib.rs` ▸ `open_main_window`, the
   > config says `create: false`) with a new-window handler that refuses every request and hands an
   > http(s) one to the OS browser. Without it WebView2 answers a middle click or a
   > `target="_blank"` by opening the remote page in a window of its own. A per-renderer handler would be a rule with a
   > hole in it; the policy itself is a pure function (`#lib/util/links.ts`) with tests. Desktop
   > only — on the web the browser owns this.
6. **Image upload hardening.** Allowlist types (png/jpg/webp); size cap; **re-encode**
   (strip EXIF / prevent polyglots); store only inside the character folder (in scope).
7. **Bundle / content-pack import = data only.** Parsed, **validated (zod) against the
   schema**, surfaced via collision/health UI before use; never executed, never silent
   overwrite.
   > **The gap validation cannot close is IDENTITY.** A pack declares its own `#content-source`, that tag IS the namespace half of
   > `source:id`, and it is the only provenance the UI shows — so a pack stamping `SRD 5.2.1`
   > renders as "5.5e (2024)", shares the official pack's source toggle, and collides ids with it.
   > Schema validation says the row is well-formed, not that the publisher is who it says. It is
   > closed the way that implies, not with more zod: installing a pack whose tag another pack
   > already publishes under stops and asks for an explicit second click, and the PACK (a folder on
   > disk — a fact, unlike the tag) is named in the article's attribution line and heads its
   > group in the source filter, with its own switch.

   > **BUILT (REL-4 slices 2–3): fetching content packs from a URL.** It goes through **Rust**
   > (`src-tauri/src/remote.rs`, behind the `RemoteFetcher` seam), the same shape as the updater
   > in §1, and **NOT** webview `fetch` — that would have meant relaxing §5's `connect-src`, i.e.
   > trading a shipped invariant for convenience. **The page is given two commands and no client**:
   > a `GET` of a listing and a `GET` of a file, each to `api.github.com/repos/…` or
   > `raw.githubusercontent.com` and nowhere else, following a redirect only to another such
   > address, with a size ceiling and a time limit. The http plugin's own `fetch` is not exposed,
   > because its scope is a URL pattern and the method and headers are the caller's — the same
   > grant that read a pack could `POST` to a repository with somebody's token. Fetched CSVs are data, validated before use, and
   > **applying an update is always a user action**: a pack may be downloaded automatically, never
   > applied automatically, and nothing on a timer writes to disk.
   >
   > **On the web** there is no Rust, so the page fetches with the browser's own `fetch`
   > (`content/remote/browser-fetch.ts`), held in JS to the same rule as `is_pack_host` — `https`,
   > the same two hosts, no credentials or port, a redirect only to another such address, the same
   > size ceiling. That check is the only layer there: the web policy carries no `connect-src`,
   > because the same `<meta>` policy is enforced in the desktop webview and would cut Tauri's IPC,
   > and with `script-src` holding, no script but the app's own can call `fetch`.
   >
   > **The host allowlist is in capabilities, and that has a consequence worth stating: a compiled
   > capability cannot be widened at runtime, so "paste any URL" and a static allowlist are
   > mutually exclusive.** v1 therefore allows exactly `api.github.com/repos/*` and
   > `raw.githubusercontent.com/*` (with `http://**` denied), which covers the shipped SRD pack and
   > any GitHub-published one. Supporting an arbitrary self-hosted URL means choosing between a
   > wildcard capability and a Rust-side dynamic check — decide it when someone actually needs it,
   > don't widen the manifest speculatively. **That decision is its own backlog item,
   > ANY-HOST-PACKAGE-DISTRIBUTION**, scheduled for much later: the intended answer is a per-host
   > user GRANT checked in Rust
   > (paste URL → "allow this host?" → stored outside the dataDir, so a restored backup cannot
   > arrive pre-authorised), never a wildcard on its own.
   >
   > **Authenticity is left unsolved on purpose — `work/release.md` ▸ PACK-AUTHENTICITY.** Pack signing
   > was designed and dropped: a multi-author pack has nobody to sign it, the key lands in CI where
   > "signed" restates who can push, and the one thing that executes is already pinned byte-for-byte
   > by plugin consent. Revisit only if Charnik ever becomes a central distributor.
   >
   > **Downloaded bytes are checked against the SHA they were diffed against** — the git blob SHA
   > the repo tree published, verified before a single file is written and again on anything read
   > back from the pre-download cache (`.pack-cache/<sha>`, content-addressed, so a tampered or
   > truncated entry simply fails to be its own name). This is integrity, not authenticity: it
   > proves the bytes are the ones the tree listing described, not that the publisher is honest —
   > that is what per-source licence display, the plugin consent hash, and "applying is your click"
   > are for.
   >
   > **Packs DO carry plugins**, reversing an earlier "no plugins in v1": code and the
   > data it serves ship as one unit, in `content/<pack>/plugins/<namespace>/`, because a plugin
   > with no distribution channel is a feature nobody can use. The v1 ban was guarding a hole the
   > consent model (§4, PLUGINS §6) already closes: consent is per-plugin, pinned to a SHA-256 of
   > the code AND manifest, and stored **outside** the data folder — so a plugin cannot arrive
   > pre-enabled no matter how it got onto disk, exactly as a restored "campaign backup" can't.
   > A pack update that changes plugin bytes changes the hash, which **disables** it until
   > re-consented; not even auto-download can swap code silently. The disclosure the installer owes
   > the user is BUILT: the discover step names a pack's plugins before it is installed, an update
   > distinguishes "contains plugins" from "changes their bytes", and the consent dialog names the
   > pack, since the user did not place that folder themselves.
8. **Parsing safety.** Vetted parsers (`papaparse`, `JSON.parse`); row/cell/file **size
   caps** to avoid memory blowups; malformed rows → health view, not a crash. A dice formula is
   capped as a WHOLE (`MAX_DICE_PER_FORMULA`), not only per term: a formula may name a thousand
   die sizes, and each term's own cap bounds none of that.
9. **Minimal Rust surface.** Prefer official audited plugins; keep custom Tauri commands
   few and narrow (each is native attack surface).
10. **No secrets, no telemetry.** FOSS; nothing phones home.
11. **Atomic writes** (flushed temp→rename, `durable.rs`) + rotating backups (corruption robustness).
    The page's file writes go through `write_file_durable`, which refuses a path that is not inside
    a folder granted this session or the default data folder, or that carries `..`. Like the fs
    plugin it compares where the write really lands — the deepest existing folder with its links
    and junctions resolved (`durable.rs` ▸ `resolve_for_write`) — holds the same app-directory
    denies, and refuses a link standing at the temporary sibling's name.
12. **Dependency hygiene.** Minimal deps; pin versions; periodic `npm audit` + `cargo
    audit` (Rust crates from Tauri).

## Phase hooks
- **P1**: Tauri **capabilities + fs-scope** config; the audited `Storage` interface
  (+ node/in-memory impl) with path validation; strict CSP.
- **P3/P4**: effects-as-data interpreter (no code execution); zod validation.
- **P7**: atomic writes/backups; image re-encode + scope on photo save; bundle-import
  validation.
- **P12**: content-pack export/import validation (treat imported packs as untrusted).
- **Pre-1.0**: security pass + `npm audit` / `cargo audit`; README notes.

## Non-goals (for now)
Multi-tenant accounts, permissions, encryption at rest, sandboxing beyond Tauri's model.
Revisit only if the project grows beyond personal desktop use.
