# On a Mac — what is left to check

> Tracker. Every check that needs a Mac is here and nowhere else, for whoever has one; nothing else has to
> be read first. No release waits for it. The code is written and type-checked for macOS, and has not run
> there. MAC-QUIT takes about five minutes once the app is built and is the one to start with.

- [ ] **MAC-QUIT · quitting keeps the last edit** ([the platform audit](../audit-dec-22.md)'s B2). **Left:** the four checks
  under Quitting.
- [ ] **MAC-SECURITY · the probes of the native seams.** Driven on Windows and Linux. **Left:** the list under
  Security probes.
- [ ] **TABLE-LINK-MACOS-STORE · a remembered table on a Mac.** CI's macOS `table-link` job runs
  `the_os_store_keeps_a_key_and_lets_it_go` against a throwaway unlocked keychain, so the store
  `apple-native-keyring-store` gives a key back and forgets it. **Left:** a table remembered across quitting the app and Return, with the login
  Keychain's own question answered once.

## Build the app

Xcode's command-line tools (`xcode-select --install`), Rust (<https://rustup.rs>), Node 22 or later and
pnpm. The two repositories stand side by side:

```sh
git clone https://github.com/FernDragonborn/charnik.git
git clone https://github.com/FernDragonborn/charnik-content-srd.git
cd charnik
pnpm install
pnpm tauri build --bundles app
open src-tauri/target/release/bundle/macos/charnik.app
```

Test the built app, not `pnpm tauri dev`: the Dock and the menu belong to a bundle. If macOS refuses to
open it as unsigned, use Open in its context menu.

Data is in `Documents/charnik`; if that folder holds characters you play, copy it somewhere first. A
character is `characters/<name>/character.json`, its hit points under `play.hp`. The log is in
`~/Library/Logs/io.github.ferndragonborn.charnik/`.

## Quitting

The play screen saves 0.8 s after the last change, so each quit has to come sooner than that.

1. **Cmd+Q.** On the play screen deal a hit and press Cmd+Q at once. Before starting the app again, look
   in `character.json`: it already holds the new hit points. Start the app: the same number, and the log
   gains no line `wrote back an edit the last page left unsaved`. That line means the hit survived by the
   second safeguard and the menu item did not do its work.
2. **Quit from outside**, the way the Dock, a logout and a shutdown do it. Run
   `sleep 8; osascript -e 'tell application "charnik" to quit'`, go back to the app and keep dealing hits
   of 1 until it disappears, remembering the last number shown. Start it again: that number is there. Here
   the log line is expected, unless the last save had landed. Then once by hand, Quit in the Dock's menu.
3. **The menu.** The app's own menu ends in one Quit, with ⌘Q beside it. Cmd+C, Cmd+V, Cmd+X, Cmd+A
   and Cmd+Z work in a text field, such as a note.
4. **The app is gone** after each quit: no dot under its Dock icon, no `charnik` in Activity Monitor.

While there: in a text field Option+← and Option+→ move the caret a word and never leave the page, and the
search button at the top says ⌘K.

## What to send back

For each check, passed or not; for a failure, the hit points before the hit, after it and after the
restart, the log file, and the macOS version. The code is `src-tauri/src/quit_menu.rs` (the menu) and
`src/lib/character/left-unsaved.ts` (the second safeguard).

When all four pass, tick MAC-QUIT and the audit's B2.

## Security probes

Each is a `/dev/` page run on the desktop app, which writes a report into the data folder. How to start one is in
[tooling](../internals/tooling.md) ▸ Verifying on the real desktop app; what each guards is in
[the 0.9.0 audit](../audit-dec-18.md).

1. The data-folder pointer and `plugins.json` in Application Support — where `$APPCONFIG` and
   `$APPDATA` are one folder — are refused to page script (`/dev/durable-write`, `/dev/page-reach`).
2. N1: a file, or an `.app`/`.command` folder, offered as the data folder and opened
   (`/dev/data-dir-kind?part=file`); and a folder the page itself made inside the data folder, an `.app`
   included, refused as the data folder (`/dev/page-reach`).
3. N3: a move to the home folder — whether `~/.ssh` and dot-files become reachable
   (`?part=pick`).
4. S6 and S15 in WKWebView: middle click, `target=_blank`, a navigation set from script
   (`/dev/page-reach`, `?part=linux` for the navigation and the postMessage IPC).
5. The updater refuses a downgrade and every page argument (`/dev/self-update`).
6. The table's question window: above every window, focus on the refusal, and whether the page can
   destroy it (`?part=question` on a `--features table-link` build).
7. A table's key in the Keychain, not in a file (TABLE-LINK-MACOS-STORE).
8. A second launch focuses the open window.
