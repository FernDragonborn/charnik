# Release and distribution — open work

> Tracker. Packaging, distribution channels, dependencies and their advisories. The ORDER is
> [`plan.md`](../plan.md) ▸ Implementation order.

- [ ] **WINDOWS-SIGNING · the installer is not Authenticode-signed, so SmartScreen warns — SignPath
  is the maintainer's choice.** Release builds carry the updater's minisign signature only; Windows
  shows "Windows protected your PC" and, unsigned, resets reputation with every release. For an app
  nobody knows that screen is a drop-off point (`../research/adoption-friction.md` ▸ Where we lose ▸ 1).
  **SignPath Foundation's conditions** (<https://signpath.org/terms.html>, read 2026-10-22): an
  OSI-approved licence for every component, no proprietary component, actively maintained and already
  released; the functionality described on the download page; a **"Code signing policy"** on the home
  and release pages naming the team's roles (authors, reviewers, approvers) and crediting "Free code
  signing provided by SignPath.io, certificate by SignPath Foundation"; a privacy statement (README ▸
  Privacy now carries one); **MFA for every team member** on SignPath and GitHub; binaries built from
  source in CI, **each release approved by hand**; product name and version fixed in the metadata;
  data sent elsewhere described, and — on the strictest reading — an installation option to disable
  it, which the pack check has (Settings ▸ Content updates) and the app's own launch update check
  does not yet. The certificate is issued to SignPath Foundation, which becomes the publisher shown.
  **The risk:** "for executables, we require a certain verifiable reputation … We cannot sign binaries
  based on source code that nobody knows", and a project was turned down in October 2026 for lacking
  public visibility, with reapplication welcome later. Charnik is in that position today, so apply —
  a refusal costs nothing — and expect to reapply once the project is talked about.
  **What is the maintainer's:** the application at signpath.org, MFA on the GitHub account, the
  SignPath organisation and its API token as `release`-environment secrets. **What can be prepared
  ahead:** the "Code signing policy" section (written only once accepted, since its credit line would
  otherwise be untrue), a toggle for the launch update check, and a `release.yml` step that submits the
  NSIS installer through `signpath/github-action-submit-signing-request` only when the secrets exist —
  checking first that Tauri's bundler is not asked to sign the same file.
  **Fallback** if SignPath declines: an OV certificate ($150–300 a year; since 2024 no faster
  reputation from EV, by Microsoft's own page). Azure Artifact Signing (about $10 a month) is ruled out: it takes an
  individual only in the US or Canada and an organisation only in a listed dozen countries (the US,
  Canada, the EU, the UK and a few more), and the maintainer meets neither condition (2026-10-22).
- [ ] **APPIMAGE-UPDATE-INFO · the AppImage carries no update information — 0.9.0.** The AppImage
  catalog (appimage.github.io) lists Charnik and its test asks for embedded update information and a
  `.zsync` beside the AppImage, so AppImageUpdate and similar tools can update it. Tauri's own
  updater (`latest.json`) is unaffected. The string is
  `gh-releases-zsync|FernDragonborn|charnik|latest|charnik_*_amd64.AppImage.zsync`. It is embedded
  at build time, before the updater signs the file, because editing the AppImage afterwards breaks
  the `.sig`. Tauri bundles through linuxdeploy's AppImage plugin, which reads
  `LDAI_UPDATE_INFORMATION` and writes the `.zsync` into the directory tauri runs it in, which is
  `src-tauri/` and not `bundle/appimage/`; `release.yml` sets the variable on the build step and
  uploads the `.zsync` from there after it, since `tauri-action` uploads only the files it knows.
  A local build in WSL (`../internals/tooling.md` ▸ The AppImage, built and started locally) reads
  the string back from `--appimage-updateinformation`, and its `.zsync` names the AppImage's own
  length and SHA-1.
  **Left:** the release run, which only CI makes: that the variable reaches the plugin through
  `tauri-action` (the string reads back empty if it does not) and the `.zsync` stands among the
  release's assets. `release.yml` runs only by hand and every run publishes a full release with
  `latest.json`, which every installed app is then offered — so there is no test release short of
  a real one, and this closes on 0.9.0's own run, checked before it is announced.
  The same report says the AppImage links the system's glibc 2.35. That is the 22.04 runner's
  deliberate floor (`release.yml`), and the catalog lists it without asking for a change.
- [ ] **CATALOG-SCREENSHOT · the AppImage catalog's screenshot shows the main window — 0.9.0.**
  The catalog asks for its screenshot to show the main window. Its shot of 0.8.3 shows two layers
  over it: the mobile warning, which 0.8.3 showed on any window up to 800px and which now also needs
  a coarse pointer (`MobileWarning.svelte`), and the first-run data-folder dialog. The catalog's
  test starts the app and captures without clicking, so a modal first run is always what it shows.
  Both layers are gone: the first run starts in the proposed folder with no dialog, and a line on
  top of the Roster (`DataFolderNotice.svelte`) says where the files are, leads to Settings ▸ Data,
  and goes for good on Got it (R2, `design-preview/archive/first-run-variants.html`). The AppImage
  started the catalog's way — a fresh home, an X server with no desktop, no input — shows the
  Roster with that line and the demo character, with and without a Documents folder
  (`../internals/tooling.md` ▸ The AppImage, built and started locally).
  **Left:** the catalog's own test of the 0.9.0 build.
- [ ] **DISTRIBUTION-EXPANSION · ship through the platform package managers**, beyond GitHub
  Releases, so users install and update the native way. Target set:
  - **AUR** (Arch) — a `charnik-bin` PKGBUILD pulling the Release AppImage; `git push` to
    `aur.archlinux.org`, no review, cheapest channel.
  - **Flathub** (Linux) — Flatpak manifest; widest cross-distro reach, one channel for all Linux.
    Note the **sandbox**: Charnik reads/writes arbitrary content dataDirs, so wire XDG **portals** /
    `--filesystem` perms or the data-move + custom roots break.
  - **AppImage** (Linux) — built + PUBLISHED by `release.yml` (a ubuntu + windows matrix with
    `max-parallel: 1`, so the legs merge into one release); the portable, zero-install,
    self-updating target. `tauri.linux.conf.json` also emits a `.deb` alongside it. No rpm: the
    runners have no `rpmbuild`.
  - **WinGet** (Windows) — YAML manifest PR to `winget-pkgs`; standard Win10/11 channel.
  - **Chocolatey** (Windows) — nuspec package; broader/older Win audience.
  - **Homebrew Cask** (macOS) — **out of scope for now**: no macOS build host to compile on, so no
    artifact to ship. Revisit if a mac runner/notarization appears.
  **Order: WinGet → AUR → Choco → Flathub** — reach per hour of work, with
  Flathub last because its cost is not the manifest but the sandbox: arbitrary dataDirs need portals
  or a broad `--filesystem`, which is exactly what reviewers push back on.
  **Not before the 1.0.0 pre-release** — the maintainer's call: no channel is opened, and no manifest
  written ahead, while the version is below 1.0.0.
  **Then it is its own session, and it is blocked on ACCOUNTS, not on code.** Every manifest can be
  written and validated ahead of time; what cannot be done for the maintainer is registering on AUR
  (account + SSH key), Chocolatey (API key) and Flathub, and opening the `winget-pkgs` PR from a
  personal GitHub account. So: **remind the maintainer to create those accounts**, then do all four
  in one sitting — each is a different registry's rules, and paying that context cost four times over
  four unrelated sessions is the waste.
- [ ] **ANY-HOST-PACKAGE-DISTRIBUTION · A content pack from ANY HTTPS host, not only GitHub — POST-1.0.** Not before the
  release: it adds a network surface that has to be got right, and nothing about 1.0 needs it.
  Carved out of REL-4's audit list so that item closes clean: this was never a defect
  in the pack updater, it is a separate feature with its own security surface, and it is not
  scheduled into a wave. **Deliberately deferred, not forgotten** — REL-4 was designed so this stays
  possible: `RemoteFetcher` takes an HTTPS URL and GitHub is a HOST ADAPTER over it, the semantics
  live in the `#content-*` headers rather than in any forge's API, and file `size` is already an
  optional field precisely so an adapter that cannot state one still works. Self-hosting is a stated
  project value; coupling the model to one forge would break it for nothing.
  - **What actually blocks it is the capability, and no amount of TS solves that.** A Tauri
    capability is compiled into the binary and cannot be widened at runtime by config, by a pasted
    URL, or by a bug in the webview — which is exactly why it is the boundary (security.md §5/§7).
    The fetch commands' own allow-list is the same kind of thing one step in
    (`src-tauri/src/remote.rs` ▸ `is_pack_host`): `api.github.com/repos/` +
    `raw.githubusercontent.com` and nothing else, and `checkRepo` answers `unsupported` for anything
    else. Widening it wholesale would hand any pasted URL the network, which is the one thing the
    seam exists to prevent.
  - **Next rung, when it comes: a per-host user GRANT.** Paste a URL → "allow Charnik to reach
    `packs.example.org`?" → the answer is stored and the allow-list is checked **in Rust**, not in
    the webview. The static capability then widens to "any https host, subject to the grant list"
    and the grant becomes the real gate. At that point `unsupported` grows a fallback instead of
    being a dead end. Store the grants OUTSIDE the dataDir, for the same reason plugin consent is
    (PLUGINS §6.3): a restored backup must not be able to arrive pre-authorised.
  - **And the manifest-free design leaves one genuine gap to answer first.** The `#content-*` headers
    carry everything except *which files exist*. GitHub's tree API supplies that in one request; a
    plain static host can only do it if it serves an autoindex. So the general case is "any static
    host with an autoindex", the answer is still NOT a `pack.json` (docs/internals/content.md ▸ No manifests), and
    deciding what to do about a host with neither is part of this item rather than a surprise inside
    it.
  - **PACK-AUTHENTICITY · no signing.**
    Downloaded bytes are verified against the git blob SHA the tree listing published. That is
    INTEGRITY against a truncated or swapped transfer; it says nothing about the publisher, so a
    typo-squatted URL or an account takeover passes every check. That remains the posture, stated in
    security.md §7 — not an omission waiting to be closed.

    **Why signing was dropped: a pack with more than one author has nobody to sign it.** The key ends
    up in CI, where "signed" means "somebody could push to main" — which is what the blob SHA already
    says, and an account takeover carries the signing secret off with the repo. One key shared
    between maintainers is not a secret; a key per contributor makes adding a contributor a rotation
    event no user can evaluate. Signing is strongest for a lone author holding an offline key, which
    is exactly the case where the pack is small and the damage is wrong numbers in someone's rules.
    Strongest where it is least needed, weakest where it would matter.

    Meanwhile the only thing that EXECUTES is held tighter than a signature would hold it: plugin
    consent pins a SHA-256 of the exact bytes outside the dataDir, so new code stops running until
    the user says yes again (PLUGINS §6.3). The pack URL is pinned in the registry, and a changed
    `#content-source` stops the apply (REL-4 third pass).

    **Revisit if Charnik ever becomes a central distributor** — a pack index, a "verified publisher"
    badge, anything where WE vouch for someone else's content. That is the point where a signature
    stops restating repo write access, and it is a product decision (we become the gatekeeper of
    other people's homebrew) before it is a crypto one.

    **The shape, if it comes back:** in-band and per file — a `#content-sig` directive beside
    `#content-hash`, over the same normalised bytes `hashInput` already produces
    (`src/lib/content/hash.ts`); no sidecar, no manifest (§1.6). Format = minisign, because the
    updater already carries a minisign public key (`tauri.conf.json` ▸ `plugins.updater.pubkey`) and
    verification is therefore already in the binary. Sign the bytes, never the `xxh64:` digest —
    xxHash is not collision-resistant.
## Security and dependencies
- [ ] **TABLE-LINK-MVP · the smallest table worth sitting at — 0.9.0.** The maintainer's goal for
  0.9.0 is people playing levels 1–4 together, each on their own app. The specification is
  `../internals/table-link.md`. Built: the transport (iroh, a star, a key per table, relays by the
  GM's setting), the invitation and the door, the three native questions, the wire with its
  ceilings, the bounded schemas the page holds a peer to, and the `TableLink` seam over them.
  Built too: `TableVM` and the Table screen over it (`routes/table/`) for both seats, the request
  prompt the layout raises over every screen, and Settings ▸ Table — all of it shown only where
  the build has a table link. Driven: the transport inside a test, every state of the screen over
  hand-made state (`/dev/table`), the commands on the real build (`/dev/table-link`), and a live
  table on the real desktop build with a person answering the two native questions
  (`../internals/table-link.md` ▸ Driving a live table) — a seat, a sheet, a page that loads again,
  a roll asked and answered, a hit declined, the door, the close. A requested roll is built in the
  dice tray too, driven over `/dev/table?…&tray`.
  The live drive passes on protocol 5, the log's roll, its hide and both seats' reveal among it.
  **Left:** the
  desktop app that twice quit on its own, exit 0, during early drives — once with the question
  window open and blank, once ten seconds after the player was let in, the window only switched
  away from. Not reproduced since, over the live drives on protocols 4 and 5 and a quit-and-Return; the log says nothing
  before it. Those drives ran the player through `cargo test`, whose build writes into
  `src-tauri/`, which `tauri dev` watches — the suspect, unproven; the drive now runs the test
  binary directly and does not touch it. A roll built in the tray needs a player APP at the
  table, and one machine runs one Charnik (the single-instance plugin), so it is TABLE-LINK-FIELD's.
- [ ] **TABLE-LINK-FIELD · the table on two real networks, then on in a release — blocks 0.9.0.** Everything so
  far is driven on one machine with no relay. Before the `table-link` Cargo feature is turned on
  for a release build: a session through n0's relays between two networks and one with no relay
  on one LAN; how often a path stays on the relay and what a session's traffic comes to against
  n0's unpublished limits; a relay that drops mid-session and the redials after it; **ten real
  minutes without a network**, once at a player's end and once at the GM's, each ending with the
  table whole again and nobody asked anything — a power cut is an ordinary evening for part of
  the people this is for, and what a path does after ten minutes of silence (a NAT mapping gone,
  an address changed, a phone's hotspot in place of the router) is iroh's and the network's to
  show, not a timer's; two Charnik versions at one table. `cargo audit` over the crates the
  feature adds finds nothing of theirs alone: `url`, which iroh shares with Tauri, was bumped past
  its advisory, and `chrono` is the app's own as well (AUDIT-DRIFT); it is run again with the
  rest before the release that turns the feature on. A player's own app at the table, which no one-machine drive has: a request
  answered from the page, and a roll built in the dice tray first. **The Windows firewall's
  question**: Windows asks once per program the first time it listens, and Settings ▸ Table (the
  first table's dialog too) says so under *no relay* — what a no-relay table does for a player on
  the LAN when that question was answered Cancel, and whether a relay table's path stays on the
  relay after it. The release workflow
  then builds with the feature, `../internals/overview.md` and `security.md` stop saying it is in
  no release, and the changelog of that release is where the table is first named: until then no
  release has it, so no changelog mentions it. That same commit writes the table's section into
  the changelog's top block, from the table-link commits since 0.8.3 — the block that is there
  says every other change and leaves the table out.
- [~] **TABLE-LINK-LOG · a roll log the table shares.** Every other tool's floor
  (`../research/table-features-elsewhere.md`) and not in the first table: players' rolls on the
  GM's screen as one stream, GM-only rolls, and moderation from day one. A star gives a player
  nobody but the GM to hear from, so another player's roll reaches them through the GM's app.
  **Designed in one pass with TABLE-LINK-REMEMBER**, on one model, the maintainer's rule being
  that no app is the master of the table's state — a GM's lags and restarts like anyone's:
  every record has ONE author (a player their sheet and rolls, the GM their asks), the author's
  app is the truth for it and says it again on reconnecting, every app that saw a record keeps a
  copy, and a record is signed with its author's table key so a copy the GM hands on is either the
  author's words or refused. Nothing is agreed on, because no two apps write one
  record; the log is the union, shown in the order of its times. Specified in
  `../internals/table-link.md` ▸ The table's log, and the maintainer's word taken on it: a player's
  rolls go to the table and a GM's to nobody unless switched, and the roller can show a kept roll
  afterwards; the GM hides any record and a player their own, and nothing is deleted; the name a
  record is shown under is the GM's roster name, outside the signature, and the GM's rows carry a
  ground of their own besides the badge. The log keeps 500 records a table, at most 2 KiB each; its pace and its
  clock are `../internals/table-link.md` ▸ The table's log.
  **Built:** signed records and the `have` exchange (`table_link/records.rs`, `session.rs`, held
  by its tests), the page's log and its panel on both seats (`routes/table/table-log.svelte.ts`,
  `TableLogPanel`). A live request carries the GM's signed ask and the player's answer is a
  signed record; hello is protocol 5 and refuses any other before admission, saying whose app is the
  older; the invitation format stays at version 2 (`session.rs`, `wire.rs` and `table.test.ts` hold
  it). The live drive covers the log on protocol 5: the player's roll arrives and the GM hides it,
  and a roll either seat kept to the GM is shown the table in its place, the GM's never reaching the
  player kept.
  A reveal is held by `records.rs`'s and `session.rs`'s tests over the real transport and by
  `table.test.ts`. **Left:** hiding ONE roll of an action — the record is the
  action, so a hide takes the whole of it; a VTT's targets would make a single roll worth hiding
  (damage dealt to an unseen creature). Drawn three ways in
  `design-preview/table-log-hide-one-roll-variants.html` (A a Hide on each roll, B Hide opens a
  choice, C Hide turns the rolls into a checklist). Which of them a table wants is asked of players
  in a survey the maintainer runs; the build waits on its answer.
- [~] **TABLE-LINK-REMEMBER · a table that is there next week — and after the app went down.**
  Specified and built to `../internals/table-link.md` ▸ Remembering a table: the key in the OS
  store, the rest where only Rust writes, the list with Return and Forget, the native question
  before any socket, the door shut on a table opened again. Held by `session.rs`'s test of a GM
  that goes down and opens again, `remember.rs`'s tests (the Windows credential store among
  them), and the page's tests. The maintainer's word: leaving forgets the table; a table opened
  again keeps its door shut. `session.rs`'s tests hold a no-relay
  table binding its saved UDP ports again, refusing a busy one, and taking a saved table without
  addresses, and a GM that opens again holding its asks and answers from its own disk while the
  player hands back nothing; `table.test.ts` holds the GM's page rebuilding the request history
  from them without reopening a prompt. *To audit* — the transport tests on the three-desktop CI
  matrix, which has not run yet. An unannounced DC stays the GM's session's own and is not
  recovered. Driven on the real Windows app: a no-relay table quit with the window's close, the
  app started again, Return answered, and the same table back on its saved UDP ports, its key read
  from the Credential Manager; the same on the real Linux app, the key from gnome-keyring
  (`tooling.md` ▸ the Linux build). **Left:** the macOS store, which is TABLE-LINK-MACOS-STORE.
- [ ] **TABLE-LINK-NOTES · notes the table writes together** (a detective campaign's clue board).
  An edit is its EDITOR's own signed record, never a diff sent to the note's author for approval, so
  the log's "an app hands over only what it wrote" (`../internals/table-link.md`) holds with no
  exception and nobody need be online for a note to change. A note is the union of its edits, merged by a CRDT library (Yjs or
  Automerge) rather than hand-rolled diffs, which break on two edits to one paragraph at once. Open:
  a store of its own (a note outgrows the log's 2 KiB record and 500 records), who may edit (the GM,
  everyone, or per note), and readers per note as a roll has its audience — a clue meant for one
  player. The GM may hide any edit, as in the log.
- [ ] **TABLE-LINK-MACOS-STORE · a remembered table on a Mac.** CI's macOS `table-link` job runs
  `the_os_store_keeps_a_key_and_lets_it_go` against a throwaway unlocked keychain, so the store
  `apple-native-keyring-store` gives a key back and forgets it. **Left:** on a Mac, by the
  maintainer and not soon — a table remembered across quitting the app and Return, with the login
  Keychain's own question answered once.
- **TABLE-LINK-GM-SCREEN · the GM's screen, redesigned whole, in 0.10.0.** The maintainer's call:
  the screen a GM runs the table from is redone from scratch rather than patched, and it ships in
  0.10.0, not 0.9.0. Until then the GM's screen takes fixes only, no new layout.
- **TABLE-LINK-HUB · the table's hub is somebody other than the GM, and can move.** Asked for a
  GM on a poor connection. Today it would move nothing that matters: every frame on the wire has
  the GM at one end — a sheet goes to the GM, an ask comes from the GM — so the GM's link is in
  the path whoever holds the connections, and what a poor link needs is the redial it has. It
  starts to pay with TABLE-LINK-LOG, the first traffic between players. It stands on that item's
  signed records: an ask that arrives through a hub is the GM's because the GM signed it, where
  today it is the GM's because it came down the GM's connection (threats ▸ the forwarded
  request). With that, a hub is a forwarder any app at the table can be, letting people in stays
  the GM's, and moving it is a signed notice of the new hub's key that every seat redials.
- **TABLE-LINK-MECHANICS · what a table turns from text into mechanics.** Found by re-reading
  every class feature the app keeps as text because it sees no ally, no target, no GM roll and no
  scene:
  - *Allies:* spells and effects cast on another character (Bless, healing, Lay on Hands, Preserve
    Life, Song of Rest), a Bardic Inspiration die given, the auras (Protection, Courage, Devotion,
    Aura Expansion, Countercharm) applied while "in the aura".
  - *The GM's rolls:* Cutting Words off a monster's roll; every `attacked` fact (Elusive, Cloak of
    Displacement) on the GM's attack.
  - *Incoming damage:* it arrives raw and the player's app applies its defenses, so Uncanny Dodge
    and Evasion are prompts at that moment.
  - *Targets:* conditions laid on a monster (Stunning Strike, Open Hand Technique, Turn Undead,
    Abjure Foes, the Vex/Sap/Slow/Push masteries), a target's type (Divine Smite against undead,
    Favored Enemy), a marked creature (Hunter's Mark, Precise Hunter, Studied Attacks, Quivering
    Palm).
  - *The scene:* a GM's "dim light" or "difficult terrain" as a table fact a guard can read (One
    with Shadows, Boon of the Night Spirit, Land's Stride, Natural Explorer).
  Still text with a table: languages as flavour, Timeless Body, the lore paragraphs.
  Beside them, what other tools give a table and this one does not yet: initiative entered by the
  player and broadcast (D&D Beyond since June 2026), and a GM's manual entry for a player without
  Charnik (`../research/adoption-friction.md`).
- **TABLE-LINK-PHONE · a player joins from a phone or a tablet.** After the engine carries the
  SRD through level 20 (`../plan.md` ▸ Levels 11–20). What reading could settle is in the design
  review ▸ 7 and 11: iroh on Android and iOS, the iOS local-network prompt, backgrounding, key
  storage. What only a device can: `keyring` inside a Tauri mobile build, a restore onto a second
  phone, App Review's answer to an endpoint that accepts connections.
  **Android ships through Google Play and F-Droid** — the maintainer's call. A bare APK is not a
  channel: Google's developer verification covers apps installed outside Play too (enforced in
  Brazil, Indonesia, Singapore and Thailand since 2026-09-30, everywhere from 2027), and an
  unverified app then installs only through the "advanced flow" — developer mode, a restart, a
  day's wait. To research before building: F-Droid's inclusion rules for a Tauri app (it builds
  from source, so Rust, Node and the NDK on its build server; IzzyOnDroid as the repository that
  takes a built APK meanwhile), Play's terms for a new personal account (the closed test before
  production, the verification, the fee), and what replaces the Tauri updater on Android, which
  is desktop-only. A Windows tablet already runs the desktop build. **iOS and iPadOS need a Mac to
  build on**, which the maintainer does not have — until one exists the iPad's way in is the web
  demo (TABLE-LINK-WEB).
- **TABLE-LINK-WEB · the web demo sits at a table.** The maintainer's call (design review ▸
  decision 10). Research first, autonomously, then a spec in `../internals/table-link.md`. What is
  already read:
  - **iroh in a browser is relay-only** (<https://docs.iroh.computer/deployment/wasm-browser-support>):
    no UDP from the sandbox, so no direct path and no hole punching; the relay carries everything,
    end-to-end encrypted, over a WebSocket. So a browser cannot join a table whose relay setting is
    *none*, and a browser at the table needs the internet for as long as it sits there. The
    invitation and the join screen must say both before anything dials.
  - **iroh builds for `wasm_browser` with wasm-bindgen**, is not published to npm, and n0 says to
    write an app-specific wrapper crate. `iroh-gossip` builds there from 0.33; the table uses no
    gossip. So the question is whether `table_link/wire.rs` and the player half of `session.rs`
    compile to wasm without Tauri and tokio's `rt` — and `mod.rs` and `question.rs`, which hold
    the Tauri commands and the question window, are the part that cannot come.
  - **On the web the questions are the page's own prompt** — the maintainer's call. What that
    gives up is said once, in the spec: script that reaches the page — prose that escapes
    sanitising and the CSP both — can press a prompt the page draws, where on the desktop it cannot
    reach the question window (`../internals/table-link.md` ▸ Going online is a question the page
    cannot answer). The threat catalog (`../research/table-link-threats.md`) is re-read for the
    web seat with that in mind.
  - **A web player first**; a web GM is read and specified beside it, since the page's prompt
    removes what kept the GM on the desktop.
  - **The web build's CSP has a `script-src`**, the desktop's own plus each page's bootstrap hash
    (`../internals/security.md` ▸ Webview hardening), so prose that escapes DOMPurify does not run
    on either seat and a prompt in the page stands on two layers.
  - **A backgrounded tab is a seat that drops.** Chrome freezes CPU-heavy background tabs under
    Energy Saver (from 133; <https://developer.chrome.com/blog/freezing-on-energy-saver>), throttles
    timers in long-hidden tabs, and discards tabs under memory pressure, which ends a WebSocket
    without a close; a WebSocket dropped after about five minutes hidden is reported and not settled
    (XWIKI-23928). Safari on iPadOS was not read. The seat already dials again for as long as it is
    held, so a drop costs a reconnect, not a seat — but a browser seat should expect it, say it,
    and answer a request that waited. To drive on a device.
  - **The key in a browser** has no OS store: it is the origin's, in IndexedDB, readable by any
    script that runs in the page, and evictable (DEMO-FULL ▸ storage). iroh needs the raw Ed25519
    bytes, so a non-extractable WebCrypto key does not fit. A web seat is therefore one session by
    default, and remembering it is the person's choice, said with what it costs.
  - **A web GM** depends on whether a browser endpoint can accept connections through its relay. It
    can: iroh 1.4's `Endpoint::accept` carries no `wasm_browser` gate, and in a browser every path
    is the relay's, so what a GM's page accepts is what its relay brings. A web player comes first
    either way.
  - **What the Rust carries to the browser, read from the code.** `wire.rs` is serde and
    `data-encoding` only, and its two secrets come from `getrandom`, which needs its `wasm_js`
    backend there. `records.rs` holds iroh's keys and signatures, and reads `Instant::now` and
    `SystemTime::now`, which panic on `wasm32-unknown-unknown`: they become `web-time`'s, or
    n0's own re-export of it. The player half of `session.rs` (`join` and what it starts) spawns
    with `tokio::spawn`, derives the knocking key under `spawn_blocking`, and waits with
    `tokio::time`; in a page those are a local spawn and the browser's timers, and the key
    derivation either runs where it is or moves to a worker, which is a measurement to make.
  - **A browser build of iroh compiles `ring`'s C**, with `tls-ring` as the app uses it, so the
    machine that builds it needs clang with the wasm backend. The CI runners have one; a
    maintainer's Windows machine without LLVM does not, and `cargo check` stops at `ring`'s build
    script. With clang 18 (Ubuntu's `clang-18`), `wire.rs` and `records.rs` build for
    `wasm32-unknown-unknown` unchanged, and the player half of `session.rs` fails only on bound
    sockets; the spec is `../internals/table-link.md` ▸ A seat in a browser. Those sockets stand
    behind a cfg, the clocks read `web-time`, and `src-tauri/table-link-web` builds the three
    modules for wasm32 in CI, their tasks and timers on `n0-future`, and the player's seat is
    exported through wasm-bindgen; the web demo joins through it, behind the page's own prompt,
    wherever the site serves the wasm (`../internals/table-link.md` ▸ A seat in a browser).
    Driven in chromium on the built site under its CSP: the prompt reads the invitation, a no dials
    nothing, a yes to a table nobody holds ends in the GM's app not reached. Driven live on one
    machine through n0's relay: a browser player follows a desktop GM's invitation, shows the
    same table code, is seated eight seconds after its yes with a person at the GM's native
    questions, and hears the table close. **Left:** two machines on two networks; a hidden tab on a
    device; and the Pages workflow building the seat (`../internals/tooling.md`
    ▸ the browser seat holds the steps), in the change that turns `table-link` on in a release.
- **DEMO-FULL · the web demo saves, installs and fetches packs.** The maintainer's call
  (`../plan.md` ▸ The web demo carries everything a browser allows). The web build seeds the
  shipped packs into IndexedDB as the desktop seeds them onto disk (`content/provider.ts`), and
  saves everywhere the desktop does: homebrew, an edited or translated shipped row, drafts. It
  checks, installs and updates packs from GitHub through `fetch` (`content/remote/pack-fetcher.ts`;
  both hosts answer any origin). It installs as an app and opens offline
  (`../internals/overview.md` ▸ Web). What is left:
  - **Storage that stays.** Browser storage is evictable (`../internals/overview.md` ▸ Web).
    Settings ▸ Data says whether this browser keeps the data and asks it to on a press
    (`BrowserStorageKeeping.svelte`): Chrome and Safari decide without asking anyone and Firefox asks
    the person, so the request waits for a press rather than greeting a first visit with a prompt,
    and export is named in every state but the kept one. **Left:** whether Safari's deletion of
    script-written storage after seven days without a visit spares a persisted origin or a Home
    Screen web app — MDN and WebKit's storage-policy post state the rule and name neither
    exemption — which is a device test.
- **DEP-1 · `glib 0.18.5` moderate advisory** (GHSA-wrw7-89jp-8q8g, dependabot #3) — transitive via
  Tauri's Linux webkit2gtk/wry backend; fix is `glib 0.20` (a gtk-rs major, pinned by Tauri, not a
  plain `cargo update`). Only affects a LINUX desktop build; Windows (WebView2) + the web target have
  no glib. Defer to a Tauri upgrade; safe to dismiss with that rationale meanwhile.
- **DEP-3 · `zip 4.6.1`, six advisories** (RUSTSEC-2026-0367/0368/0369/0429/0545/0548) — transitive via
  `tauri-plugin-updater` 2.14; the fix is `zip >=9.0.5`, outside that updater's dependency range. The first
  three concern Unix permission bits and symlink extraction; the fourth can abort extraction on an
  oversized symlink entry. The others concern truncated AES entries (the updater does not enable
  `aes-crypto`) and inconsistent local-header names in stream extraction (the updater uses
  `ZipArchive`, not `ZipStreamReader`). Its ZIP extraction is Windows-only and follows minisign
  verification, so an unsigned archive cannot reach it. Moves with the updater's dependency bump.
- [ ] **KIT3-DRIVES · the two drives SvelteKit 3 has not had.** The migration is verified by the
  gate, every `shot.mjs` state pixel-identical to 2.x and the `storage-edges` and `page-reach` probes
  on the desktop app, and the web demo built under a Pages subpath (`BASE_PATH=/charnik`, where every
  `resolve()`, `asset()` and `BASE_PATH` is non-empty): the header's links, a character, a
  compendium entry, the builder, translate and every Settings tab, a deep link opened cold, and the
  offline shell, with no request outside the base and no 404. **Left:** the live table
  (`table-link.md` ▸ Driving a live table) on 3.x, before the next release.
- **DEP-6 · `minimatch 10.2.6`, two advisories** (GHSA-g3hv-75wg-m249 glob amplification, patched
  in 11.0.1; GHSA-c859-jr93-m5j4, patched in 11.0.8; both moderate) — build/lint tooling only. ESLint and TypeScript ESLint still require 10.x, including their
  available updates. The patterns are repository-owned and no minimatch ships in the app. Move with
  the upstream toolchain rather than forcing a major across its dependency ranges.
- **WEB-DEMO-ORIGIN · the web demo shares its origin with the owner's other Pages sites.** It is
  served at `<owner>.github.io/<repo>`, so IndexedDB and localStorage — the demo's characters — are
  readable by any other site under the same `github.io` host of that owner. A host of its own (a
  custom domain on the Pages site, or a dedicated `<name>.github.io` repository) gives it an origin
  nobody else writes to. A deployment change, no code.
- [ ] **AUDIT-DEC-18 · what `../audit-dec-18.md` could not check here — before 0.9.0.** Every
  finding is closed with the probe or test that holds it. **Left:** its "Not checked" — T1, T4 and
  half-open connections across two machines, and the macOS list.
- **AUDIT-DRIFT · re-run both audits before every release.** `pnpm audit` reports DEP-6; `cargo audit` reports DEP-3 and the platform-specific warnings below. The standing rules:
  - **`cargo audit` is the other half**, run from `src-tauri/`: the Rust crates are not in
    `pnpm audit`, and the tool is a separate install (`cargo install cargo-audit`). Its warnings
    include unmaintained `chrono`, `paste`, `zbus_names`/`zvariant` and `proc-macro-error`;
    the Linux `glib` warning is DEP-1. A patch release that fixes an advisory is
    `cargo update -p <name>`.
  - **A direct dependency is bumped in `package.json`**, never overridden (`dompurify`, the vitest
    family).
  - **A transitive one is pinned in `pnpm-workspace.yaml` ▸ `overrides`, and the pin's range must
    reach the advisory's own.** An override reading `fast-uri@<3.1.5` let a 4.x advisory walk
    straight past it, and `brace-expansion@<5.0.9` did the same for three later ones — a pin narrower
    than the next advisory expires without saying so. Widen the existing line; do not add a second.
  - **An override is only worth adding once the upstream bump is ruled out** — a pin that restates
    what the tree already resolves outlives its advisory and misleads the next reader.
  - **A transitive one whose parent's range already admits the patched version is a stale lockfile**,
    not a missing pin: `pnpm update <name>` moves it (`devalue`, under `svelte` and `@sveltejs/kit`),
    and nothing is written to `overrides`.
