# Rules core

> For maintainers. The pure engine underneath everything: what it computes, what it may depend on,
> and what the two editions do differently.

## Pure and framework-agnostic

All D&D math lives in `src/lib/rules` as plain TypeScript with Vitest tests, never in a Svelte
component: ability modifiers, proficiency, the ASI source, passive senses, carrying capacity, attack
and spell DCs, and the modifier stacking pipeline.

The core is a small shared base with **per-system overrides** for `5e` and `5.5e`, and it is reactive
to the active system — the switch is live, with no reload.

**A third game system is out of scope.** Do not build a 3.5 or Pathfinder engine. What exists is the
cheap `systems` data column and a thin system seam, and `compatibility.md` lists the chokepoints
where a 5e-only assumption would block one later. Consult it before touching the fold pipeline, the
effect grammar, or the schemas — the point is to avoid baking 5e-isms into shared code, **not** to
pre-build an abstraction nobody needs yet.

## Every value carries its provenance

The core returns **a value plus a trace**, never a bare number: each `{source, op, amount}`
contribution, plus rule notes and blocks. That is what lets the UI explain any stat on hover.

A contribution the ENGINE names ("DEX mod", "Proficiency", "Armor") carries its catalog `key` — and a
`noteKey` for its detail — beside the English, so the trace reads in the player's language; render it
through `sourceText` / `sourceNoteText`, and compare a contribution by its key rather than by the
English word it happens to read as. One a CONTENT row names — a species, a magic item — carries no
key at all: that word is data, and no UI catalog knows it. Per-ability labels are flat keys
(`abilityMod.str`), because a phrase a translator has to see whole beats an ability substituted into
an English frame.

Blocks matter as much as bonuses. "Spellcasting is blocked by worn armor you are not proficient in"
is a rule-based fact the trace carries, not a silently missing number.

This contract — `{value, trace, notes}` — is **identical whether the effects module is on, off, or
deleted from the repo**.

## The effects engine is data, never code

Auto-calculation flows through one **stacking pipeline**:

```
base → ability mod → proficiency → item → feature → condition → override
```

clamped to caps, fed by a **bounded effect vocabulary**: flat bonus, set override, advantage,
disadvantage, grant proficiency, resist/immune, apply condition, grant resource, the roll-manipulation
kinds, note, and plugin.

Effects are **interpreted data, not `eval` and not an executing DSL**. That is a security property as
much as a design one — see `security.md`.

An unknown effect degrades to **text plus a manual modifier**. It is never silently dropped, and it
is surfaced in the effects panel.

The whole auto-calculation system has a **per-character toggle** (`play.autoCalc`). Off means stats
are manual and textual only. It is an escape hatch for a number the engine got wrong, not a rules
variant, so it lives on the Effects panel's head — beside the layers it drops — and stays invisible
until the head is hovered or it takes focus. Switched OFF it shows accented whatever the pointer
does: an engine a player turned off is a state they have to see and be able to undo. Users can add custom or temporary effects at runtime through a "+" — a catalog from the
`effects` content type plus a Custom… option — each with an optional **duration in rounds** that a
round counter expires. Those live in runtime play-state, not in the build.

**The module is isolated, optional, and removable.** It sits in `src/lib/effects/` and joins the core
at exactly one seam, `applyEffects`. The core computes base stats with no dependency on it, so the
module can be deleted without breaking core or UI. **Core tests must not import it**, and eslint's
`no-restricted-imports` enforces that `src/lib/rules/**` never does either.

### Module layout, by expressiveness layer

- **L1 — the bounded token vocabulary.** `token-parser.ts` (`parseToken`: string → `ParsedEffect`)
  and `apply.ts` (`collectFacts`, `applyEffects`, the fold seam).
- **L2 — value expressions.** `expression-parser.ts` (formula → AST) and `expression-evaluator.ts`
  (AST → value).
- **Shared.** `dependency-graph.ts` — the one resolve stage, run in dependency order — and
  `context.ts`, the context a formula may read.
- **L3 — plugins.** `plugin-registry.ts` and `plugin-sandbox.ts`.

The normative spec for all of it is `effects.md`, with `plugins.md` and `actions.md` as companions.

### Token versus effect

A raw effect **string** is a **token** until `parseToken` turns it into an object, after which it is
an **effect** (`ParsedEffect`). String-form identifiers say token (`token`, `tokens: string[]`,
`parseToken`, `splitGuard(raw)`); object-form identifiers say effect (`ParsedEffect`, `applyEffects`,
`EFFECT_KIND`, `resolveEffectValue`). Keep new code on that seam.

## Class and caster mechanics are pure data

The starting class opens `skills_choose` slots. Each additional class opens
`multiclass_skills_choose` slots from its own `skills_from` list. The builder assigns the
character's picks to eligible slots without counting a skill twice. Additional classes also grant
the tool ids in `multiclass_tools` outright and open one tool pick per tag in `multiclass_tool_choices`.
The sheet derives those grants from the class rows and reads the player's choices by class ref.

A homebrew or third-party class is added as CSV rows with **zero code changes**. Never write
`if (className === …)`.

Express per-class rules as descriptor columns: `caster_share` (`full` / `half` / `half_up` / `third` /
`none` — the multiclass contribution and its rounding, so the 5.5e Paladin's and Ranger's round-up
is just `half_up`; a blank cell takes the share from `caster`),
`slot_table` (an id pointing at an arbitrary `spell_slots` table, not a fixed four-value enum),
`prepare_style`, `spell_ability`, `ritual_source`, and the multiclass columns: `multiclass_armor_profs`
/ `multiclass_weapon_profs` (what a class entered LATER hands over — the class the character started
in hands over its full `armor_profs` / `weapon_profs`; `none` for nothing, blank for the full lists)
and `multiclass_prereq` (`|` or, `,` and; each named score at 13, `rules/multiclass.ts`), said beside
the class in the builder and never enforced. Every level adds at least 1 hit point (`maxHpForClass`). Non-spell class mechanics — Infusions, Crimson Rite, Rage,
Ki — are **resources** granted by tokens.

**A grant that grows with level is ONE row with a `count@level` ladder** — `expertise_slots`
(`2@1,2@6` for a Rogue), `mastery_slots` (`3@1,1@4,1@10,1@16` for a 2024 Fighter) and `choose`, all
read by `content/level-gate.ts` ▸ `countAtLevel` (`content.md` ▸ At a level is `@`). Strict enforces the cap and Free does not; at the cap a click replaces the
oldest pick (`ui.md` ▸ rule 10). Multiclass mastery grants SUM, which is RAW rather than a convenience:
the 2024 multiclassing rules name their exceptions and Weapon Mastery is not one. A class feature's
`skill_slots` adds proficiency picks. Both `skill_slots` and `expertise_slots` accept a qualifier
after the ladder (`1@2|arcana,history`). In Strict mode each pick must fit a distinct eligible slot.
A feat that raises one of several abilities says so in
`ability_choice` (`str,dex`, or `any`), the same "list or keyword" grammar a species' `feat_choice`
uses.

**What a weapon swings with, and what a shield is worth, come from the row in the hand.** A finesse
weapon's ability is the player's choice, keyed by weapon KIND (a +1 Rapier is a Rapier); an absent key
means "whichever modifier is higher", and the control shows only where there is a choice. It is not
cosmetic: the ability an attack resolves from is an effect SCOPE, so Rage pays out on a rapier swung
with Strength and not with Dexterity — which is why a silent `Math.max` sometimes picked the worse
number. A shield gives the AC its own row declares while it is EQUIPPED: there is no "raised" flag,
because 5e has no such action, so a +1 shield is worth 3 and the play sheet's Shield toggle is that
row's equip button.

Validate the architecture against real non-SRD classes: **Artificer** (half-caster rounding up, plus
Infusions) and **Blood Hunter** (martial with hemocraft resources, and a Profane Soul subclass that
is a pact-like caster). Truly exotic logic the bounded vocabulary cannot express belongs in the
plugin sandbox, never in baked-in code.

**The XP a level takes is a table, per edition** — `advancement` rows (`level`, `xp`), one file per
pack, read by `rules/advancement.ts`, whose only rule is each SRD's own sentence: a total that equals
or exceeds a threshold has reached that level. A pack with no table gives no answer, never another
edition's (`compatibility.md` §3b).

## Spellcasting, in one mechanism

**A slot IS a resource.** One "castable pool" engine covers everything: a pool is
`{id, spellLevel?, max, recharge}`, so class slots are pools keyed by level recharging on a long
rest, pact slots recharge on a short one, and a Mystic Arcanum or an item's "3/day" is the same shape
without a spell level. The UI renders level-tagged pools as pips and the rest as trackers. Anything
"N/day" is therefore `grant_resource:<id>:<max>:<recharge>`.

**What pays for a cast is declared by its source.** A `grant_resource` token may end in
`:spell:<spell_id>[,<spell_id>...]`, linking its pool to those spells, or `:spell:chosen`, linking it to the leveled
spells selected for that feat instance. The cast picker offers only a linked pool with uses left;
`castSpell` and `payForCast` refuse any other pool. A chosen-spell pool is keyed by the granting
feat, its stable instance key and the chosen-spell position, so repeatable feats never share their
free use and replacing a spell does not refresh an already-spent use.
Validation happens before a weapon question, turn cost, resource, effect or roll. Pool casts use the
spell's base level and spend no slot. An exhausted pool refuses the whole cast.

**An active `blocks_spellcasting` marker withholds every cast**, including a cantrip, ritual or
pool cast. Both editions' Rage carries it alongside `blocks_concentration`. The spell list stays
readable, names the blocking source, and casting returns when the effect ends. Worn unproficient
armor and a form that cannot cast use the same pure-action preflight.

**A slot can be what an option COSTS.** "Give yourself one use by expending a spell slot" (Wild
Resurgence) is the `spend_slot` verb on a spend-option (`actions.md` §2): the slot is reserved with
the option's other costs through the same `slotToSpend` a cast uses, and which level to give up is
asked of the player.

**A slot a feature GIVES is counted, not restored.** "Give yourself a level 1 spell slot" (Wild
Resurgence) is the `gain_slot:<level>` verb: `play.spellSlotsGained` is added to the table's counts
where the pools are built (`rules/spellcasting` ▸ `withGainedSlots`), so the pips, the cast picker and
upcasting all see one more slot of that level. It does not raise the level of spell a caster can
learn, which reads the class's own table. A Long Rest takes it away: Font of Magic says so of the
slots it creates, Wild Resurgence is silent, and a slot that outlived every rest would be a permanent
one — RAI.

**A cast leaves the spell's own `effects` on the CASTER**, as a carrier effect that lasts the
spell's duration and holds its concentration, so ending either ends both. A spell row therefore
carries a token only for an effect its own text states on its target — Mage Armor's base AC,
Shield's +5 — and a spell whose effect needs a choice or a word the vocabulary lacks stays prose
(`work/content.md` ▸ E4). The model is self-only: a spell laid on someone else still lands here.
**The row of a spell that rolls nothing is captioned from those tokens**, resolved against the sheet
(`combat/effect-tags.ts` ▸ `effectsCaption`): "AC = 15" is this character's Mage Armor. No list of
spell names says what a spell does; a row with no tokens reads as utility.

**Upcasting is one `upcast` column of `kind:formula` tokens**, parsed by the effect grammar. Four
things about it are settled. Combining is a DELTA for structured kinds (`base + delta`, the base being
the single source) and ABSOLUTE for a count or a duration — `inf` only ever appears in `duration`, so
`base + inf` cannot happen by construction. The cantrip tier (5/11/17) is NOT folded into `upcast`:
it is a uniform system rule keyed on character level, where `upcast` is per-spell data keyed on the
slot. Upcast is NOT gated on the auto-calc toggle, which gates effect-modifier layers and not a
spell's own mechanic. And the Conjure tables and the meta-rules (Dispel Magic, Globe of
Invulnerability) stay prose `higher_level` — a permanent exclusion, not a gap.

**Multiclass slots are the SUM, never the senior class**: Σ full levels + Σ⌊half/2⌋ + Σ⌊third/3⌋
(`half-up` rounds up, which is all Artificer needs), indexed into the ONE full table. **Warlock
levels contribute nothing** — Pact Magic is a separate pool alongside it. A single-class caster reads
its own table by its own level.

**A spellbook has a learning allowance and a separate prepared limit.** A caster whose
`class_casting` rows declare `spellbook_known` adds the increase in that column at each class
level. Those additions can only learn spells the class's own slot table reaches at that level.
The builder lets the player learn and prepare in separate modes. Copied spells enter the book
unprepared and sit outside the class-level learning allowance. Spellbook rituals use the book's
contents. A slot cast uses the prepared subset.

Class features can add school-specific learning allowances and change copying rates. The original
allowance stays available when a spell fits a school-specific grant. The 2024 Evoker gets two
choices on taking Evocation Savant and gains its recurring bonus at later Wizard slot tiers (RAI).
The 2014 School of Evocation halves both copying costs for Evocation spells.

Each casting profile in the builder has its own list and caps. A class that knows its spells
counts the leveled choices against its known limit. A class that prepares its list uses its
edition's preparation allowance.

**Spell ↔ class access is a bidirectional UNION index**, so neither side has to edit the other's
files: a spell may tag its classes, and a class may list spell ids in its own `spell_lists` file.
The loader unions both into `class_id → spells` and its reverse. Three things follow. Access carries
**provenance**, not a boolean — `{via: class-list | subclass | feat | item | species, flavor:
selectable | always-prepared | resource}` — which is what lets the sheet say "you can cast this
because you are a Wizard" rather than merely that you can. It is **edition-scoped**: a 2014 class
resolves to 2014 spells, never across. And a spell article's "available to" list must read the
**reverse index**, never the raw `classes` column, or a class that gained the spell through
`spell_lists` silently vanishes from it.

The character level sits ABOVE that index: subclass, feat, item and species grants are computed in
derive, not baked into the shared content index.

**A caster profile is not always a class.** A feat that teaches spells (Magic Initiate) names the
ability its spells are cast with, which is the whole of what a profile decides, so it becomes one —
appended after the class profiles, carrying the counts its `spell_choice` column states as its
cantrip/known caps, the chosen class list as its access map, and no slots and no share of the caster
level. Everything downstream then needs no case for it: `casterForSpell` attributes its spells to it,
the builder's picker gets a section, and a non-caster class who took the feat casts.

**The rules that are easy to get wrong**, each of which the model has to keep expressible:
always-prepared spells (domain, oath) sit OUTSIDE the prepared count but still count
as class spells, and a spell a FEAT teaches is outside it because the feat is its own caster profile
(below), not because of a flag; a ritual is castable without a slot and takes no turn slot in
combat (it is ten minutes longer than the spell), and its SOURCE varies (a wizard
rituals from the spellbook unprepared, a prepared caster only what is prepared) — `ritual_source`
says which, on the class, on a subclass that grants it to a class with none, or on an option the
character chose of a class feature (a 2014 warlock's Book of Ancient Secrets), the option's
statement winning over the subclass's and that over the class's; and it is asked of
the class a spell is cast AS (`canCastAsRitual`), never of the character as a whole: a wizard's
spellbook does not make a sorcerer's spell a ritual; cantrips are
independent of slots, which is why a pure warlock has cantrips and no shared slots; a slot casts any
spell of level ≤ its own, and **Pact Magic forces the upcast** — every pact spell is cast at the
current pact-slot level; and the highest level you can LEARN is capped by your level in that class,
while slots may exceed it.

The builder's spell picker follows the page's Strict/Free toggle like every other picker: Strict
offers only what is legal through the access map and the caps, Free offers everything, for homebrew
and house rules.

## Preparation

Preparing a spell uses the caster's `prepared_known` table count where present, or the 2014
edition's ability-and-class-level rule. Always-prepared spells sit outside the limit. In the
Spellbook, copying shows the time and gold cost, adjusted for class features, for the player to
account for at the table.

**A spell a feature grants is derived, never stored.** A class feature or its held option names spells
in its `spells` column
(`bless@1`, by class level) and `spells_as` how they are had: `prepared` — always prepared and never
counted against the class's number (Domain, Oath and Patron spells, Druidic's Speak with Animals) —
or `list`, added to the class's list to choose from (the 2014 Fiend). `deriveSpellcasting` puts them
on the class's profile (`grantedSpells`, and its access list), and `spellEntries` is the one reading
of what a character has: `build.spells` plus those, so a subclass changed or a level lost takes its
spells along. A chosen spell a feature later grants turns always prepared and stops counting.

A class feature's `cantrips` raises the class's cantrip pick cap. `choose_on_rest` reopens a single
class-feature pick in the rest dialog. `long` allows a replacement on a Long Rest and `short` allows
one on either rest. The replacement lives in `play.restOptions` and supersedes the build choice
for spell grants and other derived benefits.

For a species and its selected option, `spells` uses character level. The casting profile uses
one of the abilities in `spell_abilities`, contributes no spell slots and can coexist with class
profiles. `spell_slots:resource_only` restricts leveled spells to their linked pools unless a
second source teaches the same spell. A pool selector such as `hellish_rebuke@2` gives the level
of its free cast. A plain cast pays from that pool first while it has a use left (`castPayer`,
`usesLeftFor` in `play/cast-payment.ts`), and a slot only when one is chosen or the uses are gone; the play
screen shows the uses beside the spell's name. SRD 5.2.1's species say the spell may also be cast
"using any spell slots you have", so their rows carry no `resource_only`. `swap_cantrip` and `swap_cantrip_list` open a replacement from the named class
list on a Long Rest; `cantrip_choice` names the class list the player picks one cantrip from at
build, kept in `build.speciesCantrip` (the 2014 High Elf).

A rule option allows preparing PAST the cap (off by default; the counter then reads 12/11),
because house rules exist and the tracker does not enforce.

**Grapple and Shove have no fixed DC, and the editions disagree about what they even are.** 2014
makes them a CONTEST — your Athletics against the target's Athletics or Acrobatics — so the
"difficulty" is another creature's roll and must render as `contest`, never as a number. 2024 makes
them a save against a derived DC of `8 + STR mod + proficiency`. A single "DC" field for both would
be wrong in one edition whichever way it was filled.

## Scope: the whole game, shipped data only SRD

The engine must be able to represent the **entire PHB, the official rulebooks, and the most popular
homebrew** — not only the SRD. When a mechanic exists in official material (multiclass-casting
subclasses like Eldritch Knight and Arcane Trickster, one-third casters, non-SRD feats), wire it up as
data-driven rules; do not punt because the *shipped* data happens to be SRD-only.

Never hardcode a "SRD-only" assumption into the rules core or the schemas. A homebrew or PHB author
dropping in CSV rows must just work. This does not change what ships — see `content.md`.

## RAW, RAI, and saying which

Mechanical output defaults to the **RAW** of the active edition (5e is SRD 5.1, 5.5e is SRD 5.2.1).
Where RAW is ambiguous, self-contradictory, or an obvious artifact of the ruleset's sheer volume,
follow **RAI** — the designers' clear intent — instead of a robotic literal reading.

Either way, **surface the interpretation** so the table can override it. Where RAW and RAI diverge as
a genuine table choice (Magic Missile as one save or one per dart; 2014's separate save per source
versus 2024 dropping it), **offer both** rather than hardcoding one.

**RAI interprets rules; it never invents data.** Spells, items, stats, and costs always come from a
real SRD source. RAI is "how to read this mechanic", never "fabricate content", and it triggers on
ambiguity, not on taste.

Derive answers from the actual SRD text of both editions rather than from a convenient global rule —
RAW is often per-effect. A Headband of Intellect sets Intelligence to 19 "unless it is already
higher"; grappled sets speed to 0 *and* blocks speed bonuses. There is no single max/min rule.

**A doubling or a halving multiplies the finished value — RAI.** "The target's speed is doubled"
(Haste) and "Speed halved" (2014 exhaustion) name the speed the creature has, its other bonuses
included; neither SRD orders a multiplication against an addition beyond rounding down. So `mult`
folds after every layer and before the caps (`rules/pipeline.ts` ▸ `fold`): Haste over Longstrider
is (30 + 10) × 2.

A RAW- or RAI-correct behavior that cannot currently be implemented is logged as a **known gap**, not
recast as a design choice. When answering a rules question, tag each option as RAW-forced,
RAI-resolved, or a free architectural choice, so decisions are asked only where the rules leave room.

## Units and capacity

Render **imperial first with metric in parentheses** — feet to metres ×0.3048, pounds to kilograms
×0.4536.

Carrying capacity is STR × 15 at Small or Medium, doubled for each size above Medium and halved at
Tiny — the same rule in both SRDs — at the size the character counts as for carrying: the species'
own, plus any `carry_size` steps an effect adds (`carrySize`). It is **optional**, behind a toggle. The encumbrance tiers with their ×5 and ×10 speed
penalties are a **5e-only variant**, off by default, and not part of 5.5e core. Past the capacity the
load is dragged, and in both SRDs a creature dragging more than it can carry moves at most 5 ft: the
derive weighs what is carried (`sheet.carriedLb`, coins counted where `ui.coinWeight` says so) and
puts that on the speed as a `cap`, so it holds over whatever an effect adds and its trace says why.

## The system belongs to the character

A built character is bound to the system it was created in, stored in its JSON, and always renders in
it. The active-system switch only sets the compendium and creation context.

**Do not reinterpret a 5e character as 5.5e.** Cross-system conversion is out of scope; the mechanics
differ too much for it to be anything but a lie.
