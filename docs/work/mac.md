# On a Mac — what is left to check

> Tracker. Everything a person with a Mac needs to close [the platform audit](../audit-dec-22.md);
> nothing else has to be read first. The code is written and type-checked for macOS, and has not run
> there. About five minutes once the app is built.

- [ ] **MAC-QUIT · quitting keeps the last edit** (the audit's B2). **Left:** the four checks below.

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

## The checks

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

When all four pass, tick MAC-QUIT and the audit's B2, and take the Mac out of the plan's list of checks.

## Other work that waits for a Mac

Not part of closing this audit: the security probes in [the 0.9.0 audit](../audit-dec-18.md) ▸ On
macOS, and TABLE-LINK-MACOS-STORE in [release](release.md).
