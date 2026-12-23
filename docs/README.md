# Charnik docs

Agent and contributor rules live in [AGENTS.md](../AGENTS.md) at the repo root. `CLAUDE.md` is a
pointer at it, not a second set of rules.

## What is still open

- [The plan](plan.md) — the product spec, and **the order the open work is done in**: its 0.9.0
  queue is where a session with no task named starts.
- [work/](work/) — the open items themselves, one file per subject: [roller](work/roller.md) ·
  [ui](work/ui.md) · [play-layout](work/play-layout.md) · [mechanics](work/mechanics.md) · [content](work/content.md) ·
  [authoring](work/authoring.md) · [code-quality](work/code-quality.md) ·
  [release](work/release.md) · [mac](work/mac.md), every check that needs a Mac, written for whoever has one. An item lives in exactly one of these; the reasoning behind it lives in
  the subsystem's own doc below. There is nowhere else open work may hide.
- [Changelog](changelog.md)

## For the people using Charnik

- [Effects — the author's guide](guide/effects.md) — how the `effects` column works, for whoever is
  writing content rather than changing the app. Plain language first, then the full vocabulary: every
  effect kind, every target, and the formula language. The normative version of the same thing is
  [internals/effects.md](internals/effects.md). Its published web page is built from
  [guide/effects.html](guide/effects.html) beside it — **the two are edited in one commit**, and the
  page is redeployed to the URL the guide names.

- [The words Charnik uses](guide/glossary.md) — one name per thing, English and Ukrainian, for translators,
  content authors and whoever adds a string; a test holds the Ukrainian catalog to it.

## How it works — and which file rules on what

Open the one whose subject you are about to touch, before the recommendation and before the code
(`AGENTS.md` ▸ The docs).

- [Architecture overview](internals/overview.md) — the seams, the path a number takes, `Storage`
- [Rules core](internals/rules-core.md) — the pure engine, RAW vs RAI, per-system divergence
- [Content](internals/content.md) — a CSV column, a row's identity, hashes, where data may come from
- [Content packs](internals/packs.md) — fetching, diffing, applying, rolling back
- [Characters](internals/characters.md) — the save format, build/play/ui, drafts, what a rest touches
- [UI](internals/ui.md) — the thin shell, tokens and theming, the UX pattern contract, the builder
  and the picker contract, i18n keys, icons, error copy
- [Effects](internals/effects.md) — the token vocabulary, expressions, the derive pipeline; with
  [plugins](internals/plugins.md) and [actions](internals/actions.md) (play-state mutation)
- [The roller](internals/roller.md) — dice, the record a roll leaves, crits, the dice tray
- [The table link](internals/table-link.md) — a GM's app and the players' at one table: who is
  trusted with what, the wire and its ceilings, relays, the native questions, the invitation
- [Testing](internals/testing.md) · [Security](internals/security.md)
- [Multi-system compatibility](internals/compatibility.md) — the chokepoints a 5e-only assumption
  would block later; read before touching the fold, the effect grammar, or a schema
- [Tooling](internals/tooling.md) — the repo's own tools and their traps
- [Work artifacts](internals/work-artifacts.md) — where planned work lives and how the plan is pruned
- [Reuse surface](surface.md) — generated; never hand-edited
- [Audit — 0.9.0-pre](audit-dec-18.md) — security of the native seams, the table link and the
  page's imports, then the plugin sandbox, the seed and the modules no audit had reached; the open
  findings without their steps (the repository is public), and what was driven where.
- [Audit — before 0.9.0](audit-dec-23.md) — security of every entry point again: packs, prose, plugins, the
  table, the updater, the workflows; one low item open.
- [Audit — platform bugs and performance](audit-dec-22.md) — bugs of the macOS app and of WebKit, each
  with its cause and what holds its fix, the check left for a Mac, and what the web build measures.

Design research sits in [research/](research/) — including
[where an unknown app loses a table](research/adoption-friction.md): the drop-off points a new
player meets, where Charnik can be an order of magnitude better, and which integrations are possible;
[Wild Shape](research/wild-shape.md), the per-edition spec a form is built from, every line quoted from
the shipped SRD text, [a bound creature](research/companion.md), the same for a familiar, a steed
and a summon, with the four answers COMPANION waits on proposed, the [table link threat model](research/table-link-threats.md), the attack
catalog the networked GM↔player spec must answer, its survey of
[what a table does in other tools](research/table-features-elsewhere.md) — D&D Beyond, Foundry,
Roll20, Fantasy Grounds and the lighter tables, and what recurs — and its companion
[design review](research/table-link-design-review.md): what the existing code does once a network
input exists, the ways the module can be built wrong, and the decisions a spec takes first.
