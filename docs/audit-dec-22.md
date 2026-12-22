# Audit — platform bugs and performance (`0d2e5b53`)

Seven bugs, most of them specific to macOS or to WebKit, and what the web build measures. All seven are
fixed; one waits on a check only a Mac can give. No finding is a security hole.

WebKit is the engine of the macOS app, of the Linux app (WebKitGTK) and of Safari on the web build.

A box is ticked by the rule in `internals/work-artifacts.md` and no other way.

## The bugs

- [x] **B1 · The CSP blocked Tauri's IPC, so every call took a slow fallback** — high · every
  packaged desktop app. Tauri sends IPC with `fetch` to `ipc://localhost` (macOS, Linux) or
  `http://ipc.localhost` (Windows) and does not add either to a configured policy; with no
  `connect-src` both were refused and a file's bytes travelled as a JSON array through `postMessage`.
  Fixed: `connect-src 'self' ipc: http://ipc.localhost` (`tauri.conf.json`, `internals/security.md`
  §5). `body_bytes` still takes both shapes, since the fallback exists. Driven on macOS and on Linux,
  where the refusal is gone; Windows is unchecked.

  | Call | macOS, before | macOS, after | Linux, before | Linux, after |
  | --- | ---: | ---: | ---: | ---: |
  | Read `srd-2024/spells_srd.csv` | 12.1 ms | 1.4 ms | 155 ms | 8 ms |
  | `write_file_durable`, 1 MB | 88.2 ms | 7.2 ms | 364 ms | 4 ms |

  macOS is an optimised build, Linux a debug one: compare across a row's own system only.
- [~] **B2 · Cmd+Q skipped the save on close** — high · macOS. The default menu's Quit calls
  `terminate:`, which gives the page neither a close request nor a `pagehide`. Done: the app's own
  Quit item closes the main window, so the flush runs and a failed one still holds the first close back
  (`src-tauri/src/quit_menu.rs`); and on the desktop every edit puts its copy aside as it is made, for
  the Dock's Quit, a logout, a shutdown and a crash (`internals/characters.md`). The main window takes
  a table's open question down with it, so the app ends. The copy is driven on the Linux app: killed
  (`SIGKILL`) right after a hit, it had the hit points back at the next start. The menu is type-checked
  for macOS and has not run there. **Left:** on a Mac, a hit then Cmd+Q within 800 ms, a hit then Quit
  from the Dock, and Cmd+C and Cmd+V in a text field.
- [x] **B3 · Option+← and Option+→ left the page while typing** — medium · macOS. Fixed:
  `historyStepOf` takes Alt+arrow for history only off a Mac. A shortcut hint says ⌘ there where its
  handler takes Cmd (`util/key-chord.ts`). Held by `history-keys.test.ts` and `key-chord.test.ts`.
- [x] **B4 · The damage-type menu did not close from its own button** — medium · WebKit, which focuses
  no pressed button, so the field's blur closed the menu and the click opened it again. Fixed: the
  press leaves the caret in the field. Held by `HitLine.browser.test.ts`.
- [x] **B5 · The focus was lost when the focused control was removed** — medium · WebKit, which fires
  no `focusout` for a removal. Fixed: `keepFocusOnPage` watches the document for it, and sends the
  event the engine did not, so every other listener (`topbarFocused`, `focusHalo`) hears it too. Held by
  `keepFocusOnPage.browser.test.ts`.
- [x] **B6 · The command palette did not give the focus back** — medium · every platform. It read who
  held the focus after its own field had taken it. Fixed by the order of the two effects; the search
  chip takes the focus itself, for WebKit. Held by `CommandPalette.browser.test.ts`.
- [x] **B7 · The pinned end of a right-to-left row stood on the wrong side** — low · WebKit places a
  `position: sticky` inline end wrongly inside a right-to-left scroller. Fixed: the end stands beside
  the scroller, not in it, in the phone's effects row and in the picker's section rail; nothing in the
  app pins an inline end now. Chromium and WebKit put the effects row's end at the same place in both
  directions.

## Keeping these fixed

CI runs the component tests in WebKit beside Chromium; `pnpm test:webkit` runs them here
(`internals/tooling.md`).

## Performance of the web build

Production build under `vite preview`, window 1440×900, Chromium on a Ryzen 5 4600H, medians of four
fresh loads. For comparison, not a gate.

| | Before | After | Before, CPU slowed 4× | After, CPU slowed 4× |
| --- | ---: | ---: | ---: | ---: |
| Combat, on screen | 1.4 s | 1.0 s | 5.0 s | 3.4 s |
| Combat, longest block | 345 ms | 231 ms | 1.5 s | 1.1 s |
| Compendium, on screen | 1.1 s | 0.8 s | 3.7 s | 2.6 s |
| Compendium, longest block | 485 ms | 197 ms | 1.9 s | 0.8 s |

What the block held: the content graph sat in a deep `$state`, so every read of a column in a pass over
all the rows went through a proxy; the command palette built both its search indexes while closed;
and `rowGrid` made the browser lay the page out once per row. The graph is `$state.raw`, the indexes are
built when the palette first opens (79 ms once, 0.3 s on the slowed CPU), and `rowGrid` reads every row before it writes one.
What is left is mostly the page being rendered, not one function.

- **No leak found.** The heap went from 59.6 to 61.8 MB over 40 round trips between Combat and the
  compendium, and the DOM node count did not change.
- **Compendium search** takes 12–21 ms a keystroke in Chromium. WebKit had one spike of 56 ms.

## Not a bug

**Table-link tests that time out.** `cargo test --features table-link` can fail 6 to 10 tests, a
different set each time, on a machine that blocks UDP to its own IPv4 network addresses, which a VPN
can do. A bare UDP socket fails there too, and the same tests pass over IPv6. Check for that before
looking for a fault in `session.rs`.

## Not checked

- The Windows app. The Linux app was run for B1 and B2 only.
- Firefox: Playwright's build did not start on the test machine.
- Touch on a real device, and iOS Safari.
- The macOS security list in [audit-dec-18.md](audit-dec-18.md) ▸ On macOS, which stays open.
