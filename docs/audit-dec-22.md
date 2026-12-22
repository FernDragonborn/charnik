# Audit — platform bugs and performance (`0d2e5b53`)

Seven open bugs, most of them specific to macOS or to WebKit, each with its cause, a way to
reproduce it and a suggested fix. It is written so that whoever fixes one needs no other context
than this file and `AGENTS.md`. No finding is a security hole.

WebKit is the engine of the macOS app, of the Linux app (WebKitGTK) and of Safari on the web build.
The component tests run on Chromium alone (`vitest.config.ts`), so no gate sees a WebKit bug.

**How far each claim is proven:**

- **CONFIRMED** — reproduced in a running app or browser, named in the entry.
- **TRACED** — follows from the code; the entry names what would confirm it.
- **Fix tried** — the core of the fix was tried in a browser and worked. It is not in the code.
- **Fix untried** — a direction only. Verify it before relying on it.

## Order

| # | Bug | Affects | Severity | Fix size |
| --- | --- | --- | --- | --- |
| B1 | The CSP blocks Tauri's IPC, so every call takes a slow fallback | packaged desktop app | high | one line, plus docs |
| B2 | Cmd+Q skips the save on close | macOS app | high | medium |
| B3 | Option+← and Option+→ leave the page while typing | macOS app | medium | small |
| B4 | The damage-type menu does not close from its own button | WebKit | medium | one line |
| B5 | Focus is lost when the focused control is removed | WebKit | medium | small |
| B6 | The command palette does not give the focus back | every platform | medium | small |
| B7 | The pinned end of a right-to-left row stands on the wrong side | WebKit, RTL locale | low | needs a design |

The entries are independent. Fix each in its own commit, with its test.

## B1 · The CSP blocks Tauri's IPC, so every call takes a slow fallback

- [ ] **CONFIRMED** on a packaged macOS build · **fix tried** there · Windows and Linux: TRACED

**Where.** `src-tauri/tauri.conf.json` ▸ `app.security.csp`.

**What happens.** The first few `invoke` calls after launch are refused by the policy. Tauri then
sends everything through `postMessage` for the life of the page. There a `Uint8Array` travels as a
JSON array of numbers. The app works, but file access is slow.

**Cause.** The policy has `default-src 'self'` and no `connect-src`, so `connect-src` falls back to
`'self'`. Tauri 2 sends IPC with `fetch` to `ipc://localhost` (macOS, Linux) or
`http://ipc.localhost` (Windows), and neither is `'self'`. Tauri does not add its IPC source to a
configured policy by itself.

**Measured**, optimised macOS build, the same app with and without the fix:

| Call | Policy as it is | With `connect-src` |
| --- | ---: | ---: |
| Read `srd-2024/spells_srd.csv` | 12.1 ms | 1.4 ms |
| `write_file_durable`, 1 MB | 88.2 ms | 7.2 ms |
| A command with a tiny answer | 0.2 ms | 0.4 ms |

**Reproduce.** Make a packaged build and listen for `securitypolicyviolation` in the page: the
violations name `connect-src` and `ipc://localhost/<command>`. A page served by `pnpm tauri dev`
comes from the dev server, so do not expect to see the bug there.

**Suggested fix.** Add one directive to the policy string:

```
connect-src 'self' ipc: http://ipc.localhost;
```

It opens no route to the network: both sources reach only the app's own Rust commands, which the
capabilities still guard. Keep every other directive. Keep `body_bytes` in `src-tauri/src/lib.rs`
accepting both body shapes, since the fallback still exists.

**Docs to correct in the same commit.** The comment above `csp` in `vite.config.ts` says Tauri adds
the IPC channel to its own policy; it does not. `internals/security.md` §5 lists the directives and
needs the new one. The `<meta>` policy in `vite.config.ts` must still carry neither `default-src`
nor `connect-src`: it is enforced in the desktop webview on top of this one.

**Done when** a packaged build reports no `connect-src` violation, and reads and saves still work.
Check Windows and Linux too if a machine is at hand; otherwise say they are unchecked.

## B2 · Cmd+Q skips the save on close

- [ ] **CONFIRMED** that the close hook is skipped; the lost edit itself is TRACED · **fix untried**

**Where.** `src/routes/+layout.svelte` ▸ `onWindowCloseRequested(holdCloseForPendingWrites)`,
`src/routes/combat/+page.svelte` ▸ the autosave `$effect`, `src-tauri/src/lib.rs` ▸ `run`.

**What happens.** Combat saves 800 ms after the last edit. Closing the window flushes that save.
Quitting the app on macOS does not, so an edit made just before Cmd+Q can be lost.

**Cause.** The default macOS menu's Quit item calls `terminate:`. That gives `RunEvent::Exit`
without `WindowEvent::CloseRequested` or `RunEvent::ExitRequested`, so the page is never asked.
`pagehide` does not fire either, so the `onpagehide` flush in the layout does not help.

**Reproduce.** Log `RunEvent` in `run`, start the app and quit it: only `Exit` is printed. This was
driven with a system quit request (`NSRunningApplication.terminate`), which ends in the same
`terminate:`. To confirm the loss, change hit points, press Cmd+Q within 800 ms and reopen.

**Suggested fix.** Two parts; the first alone covers the common case.

1. On macOS, replace the menu's Quit item with an ordinary menu item that keeps the `Cmd+Q`
   shortcut and, when chosen, calls `close()` on the `main` window. That sends `CloseRequested`, and
   the existing flush runs. Keep the other default items: without the Edit menu, Cmd+C and Cmd+V stop
   working in text fields. Check that the app really exits once the window closes, also with
   the table question window open (`table_link/question.rs`).
2. Quitting from the Dock, logging out and shutting down still go straight to `terminate:`. To cover
   them, put the pending edit aside when it is made instead of when the page leaves:
   `putAsideUnsaved` in `src/lib/character/left-unsaved.ts` already writes such a copy, and
   `writeBackLeftUnsaved` already restores it on the next start through the checked save. Call
   `forgetUnsaved` once the save lands, and only if no newer edit is waiting. Measure the cost first,
   because it serialises the whole character on every edit. Verify that WKWebView has written
   `localStorage` to disk by the time the process ends.

**Done when** an edit made right before Cmd+Q is there after a restart, and a failed flush still
holds the first close back.

## B3 · Option+← and Option+→ leave the page while typing

- [ ] **CONFIRMED** in Chromium and WebKit with the desktop platform simulated · **fix untried**

**Where.** `src/lib/actions/history-keys.ts` ▸ `historyStepOf`, called from
`src/routes/+layout.svelte` ▸ `onGlobalKey`.

**What happens.** With the caret in a text field, Option+← goes back one page instead of moving the
caret back one word.

**Cause.** `historyStepOf` reads Alt+arrow as Back and Forward on every system. That is right on
Windows and Linux. On macOS Option+arrow moves by word, and Back is Cmd+[, which the function already
handles. `onGlobalKey` does not check for a text field either.

**Suggested fix.** On macOS, do not read Alt+arrow as history at all. Pass the platform in, so the
function stays pure and testable:

```ts
export function historyStepOf(key: HistoryKey, onMac: boolean): -1 | 0 | 1 {
	if (key.ctrlKey || key.shiftKey) return 0;
	if (!onMac && key.altKey && !key.metaKey) {
		// Alt+← / Alt+→, as it is
	}
	// Cmd+[ / Cmd+], as it is
}
```

`HistoryKey` stands for the `Pick<KeyboardEvent, …>` the function takes now.
`src/lib/components/DialogShell.svelte` already computes `onMac`; move it to one shared module
and use it in both places. Do not guard on text fields instead: on Windows and Linux Alt+← in a field
is still Back.

**Test.** Extend `src/lib/actions/history-keys.test.ts`: Alt+arrows give `0` on a Mac and `-1`/`1`
elsewhere, and Cmd+brackets are unchanged.

**Related.** The shortcut hints say `Ctrl` on a Mac, where Cmd is the usual key: the search chip and
the refresh hint in `+layout.svelte`, `CommandPalette.svelte`, and the `undo`, `redo` and
`rollHint` strings in `src/lib/i18n/locales/`. The same `onMac` can choose the word. Check each
handler first: some accept Cmd as well as Ctrl, but the row shortcuts Ctrl+E and Ctrl+D
(`contextAct.ts`) and the panel shortcuts Ctrl+1–9 (`src/routes/combat/+page.svelte`) accept only
Ctrl, so their hints are correct as they are.

## B4 · The damage-type menu does not close from its own button

- [ ] **CONFIRMED** in WebKit, not in Chromium · **fix tried** in both

**Where.** `src/routes/combat/blocks/HpPanel/HitLine.svelte` ▸ `leftLine` and the `.hit-type` button.

**What happens.** On the wide combat screen, the button beside the damage amount opens the list of
damage types. Pressing it again should close the list. In WebKit the list stays open.

**Cause.** Safari and WebKit do not focus a button when it is clicked. The press blurs the amount
field with `relatedTarget` set to `null`, so `leftLine` decides the focus left the line and closes the
menu. The `click` that follows finds the menu closed and opens it again.

**Reproduce.** In Playwright's WebKit at 1440×900, open `/combat`, click `.hit-type` twice and
count `.hit-menu`: it is 1 after both clicks. Chromium gives 1, then 0.

**Suggested fix.** Keep the caret in the field on press, as the menu's own rows already do:

```svelte
<button
	type="button"
	class="roller-pill type-pill hit-type"
	onmousedown={(event) => event.preventDefault()}
	…
```

With this listener added, both engines give 1, 0, 1 for three clicks. Do not make `leftLine` ignore a
`null` `relatedTarget`: a press on empty space would then leave the menu open.

**Test.** A `*.browser.test.ts` that clicks the button twice. It guards this bug only when it runs in
WebKit (see *Keeping these fixed*).

## B5 · Focus is lost when the focused control is removed

- [ ] **CONFIRMED** in WebKit, where two tests in `keepFocusOnPage.browser.test.ts` fail ·
  **fix tried** in both engines

**Where.** `src/lib/actions/keepFocusOnPage.ts`.

**What happens.** When a control removes itself, such as a deleted row's ✕, the focus should move
to a neighbour. In WebKit it falls to `<body>`, and the next Tab starts from the top of the page.

**Cause.** The rescue starts from `focusout`. Chromium fires that event when a focused element is
removed. WebKit does not, so the rescue never runs.

**Suggested fix.** Find the removal by watching the document, not by waiting for the event:

1. On `focusin`, remember the element and its ancestors. They must be read then: after the removal
   its `parentElement` chain is gone.
2. Forget it on a `focusout` that leaves the element connected. That is a blur onto nothing, which the
   function leaves alone on purpose.
3. In a `MutationObserver` on the document (`childList`, `subtree`), when the remembered element is no
   longer connected and the focus is on `<body>`, run the existing rescue in the existing
   `requestAnimationFrame`.
4. Keep the `inputModality.byFinger` check, and disconnect the observer in the returned cleanup.

The observer runs on every change to the page, so return at once while the remembered element is
connected. A rescue from an observer that remembers the last focus this way moved the focus correctly
in both engines.

**Test.** The existing tests describe the right behaviour; they must pass in WebKit too.

**Related.** Any other code that expects `focusout` on removal has the same gap. Check
`topbarFocused` in `src/routes/+layout.svelte` and `src/lib/actions/focusHalo.ts`.

## B6 · The command palette does not give the focus back

- [ ] **CONFIRMED** in Chromium and WebKit · **fix untried**

**Where.** `src/lib/components/CommandPalette.svelte` ▸ the two `$effect`s that read
`ui.commandPaletteOpen`.

**What happens.** Open the palette and press Escape. The focus should return to where it was. It lands
on the skip link in Chromium and on `<body>` in WebKit, whether the palette was opened by mouse, by
Enter on the chip or by Ctrl+K.

**Cause.** Effects run in the order they are written. The first one focuses the search field; the
second one then stores `document.activeElement` in `restoreEl`, which is already the search field. On
close, that field is gone and `focusBack` has nothing to focus. Chromium lands on the skip link
because `keepFocusOnPage` picks up the pieces, and WebKit does not because of B5.

**Suggested fix.** Store first, focus second, in one effect: move `inputEl?.focus()` into the
`isOpen && !wasOpen` branch after `restoreEl` is set, and delete the first effect. Two things to
check:

- `inputEl` must be bound when the effect runs. The present effect focuses it the same way.
- Pressing Ctrl+Shift+K while the palette is open switches what is searched and keeps the focus in
  the field.

In Safari, a mouse click does not focus the search chip, so `restoreEl` is `<body>` after a mouse
open. If the focus should go to the chip there too, the chip has to pass itself as the opener.

**Test.** Focus a control, open with Ctrl+K, press Escape, and expect the same control to have the
focus.

## B7 · The pinned end of a right-to-left row stands on the wrong side

- [ ] **CONFIRMED** in WebKit on the test's own row; not looked at in the app · **no fix known**

**Where.** `src/lib/actions/countClipped.ts`, used by `src/routes/combat/narrow/NarrowHead.svelte`
(the `.chips-end` part of the effects row).

**What happens.** In a right-to-left locale the row's pinned end should stand at the left edge. In
WebKit it stands near the right edge, over the first chips. The hidden count comes out as 5
instead of 3.

**Cause.** `countClipped` measures correctly; the layout differs. For a 200 px `dir="rtl"` flex row
starting at x = 8, with `overflow-x: auto` and a 40 px `position: sticky` end, Chromium puts the end at
8–48 and WebKit at 148–188.

**What does not help.** `left: 0` and `margin-inline-start: auto` give the same wrong place, and
`right: 0` leaves the end out of sight in both engines.

**Suggested direction.** Take the pinned end out of the scrolling element: a flex wrapper holding the
scrolling chips and, beside them, the end. Nothing is sticky then, and `countClipped` can measure
against the scroller's own box. First check the real row in WebKit with an RTL locale. The same
pattern, `position: sticky` with `inset-inline-end: 0`, is worth checking in `PhonePlay.svelte` and
`SectionedPicker.svelte`.

## Keeping these fixed

B4, B5 and B7 went unseen because the component tests run only on Chromium. Suggested, once B5 and B7
are fixed: add `{ browser: 'webkit' }` to `instances` in `vitest.config.ts`, and `webkit` to the
Playwright install step in `.github/workflows/ci.yml`.

19 of 211 component tests fail in WebKit. Most are not bugs in the app:

- **`TypeError: Illegal constructor`** in the `dragMotion`, `pullToReveal`, `row-menu` and `Roller`
  finger tests: desktop WebKit has no `Touch` constructor. Skip these there, or build the event
  another way.
- **`Roller` ▸ "a finished formula with no trailing space still rolls from the MOUSE"**: the real
  dice tray rolls on the first click in WebKit, so the test is what differs. Find out why before
  changing the tray.
- **`PhoneActions` ▸ "opens the chooser, dismisses each layer…"**: expects the button to have the
  focus after a click, which WebKit does not do. Probably the test; not looked into.
- **`keepFocusOnPage`** is B5, and **`countClipped`** is B7.

## Performance of the web build

Production build under `vite preview`, on one Mac, window 1440×900. The first-load figures are medians
of four fresh loads. They are for comparison, not a gate.

| | Chromium | Chromium, CPU slowed 4× | WebKit |
| --- | ---: | ---: | ---: |
| Combat, first load | 1.1 s | 3.1 s | 2.6 s |
| Compendium, first load | 0.9 s | 2.1 s | 1.2 s |
| Going to Combat from the compendium | 106 ms | – | 165 ms |

- **The one weak spot** is a single block of about a second on the main thread while Combat or the
  compendium first loads on the slowed CPU (about 0.2–0.3 s at full speed). The cause is not
  known. Profile before changing anything; parsing and validating the content CSVs is the first
  suspect.
- **No leak found.** The heap went from 59.6 to 61.8 MB over 40 round trips between Combat and the
  compendium, and the DOM node count did not change.
- **Compendium search** takes 12–21 ms a keystroke in Chromium. WebKit had one spike of 56 ms.

## Not a bug

**Table-link tests that time out.** `cargo test --features table-link` can fail 6 to 10 tests, a
different set each time, on a machine that blocks UDP to its own IPv4 network addresses, which a VPN
can do. A bare UDP socket fails there too, and the same tests pass over IPv6. Check for that before
looking for a fault in `session.rs`.

## Not checked

- The Windows and Linux apps. Nothing here was run on either.
- Firefox: Playwright's build did not start on the test machine.
- Touch on a real device, and iOS Safari.
- The macOS security list in [audit-dec-18.md](audit-dec-18.md) ▸ On macOS, which stays open.
