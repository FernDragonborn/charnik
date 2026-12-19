# Charnik — Multi-system compatibility (foot-gun ledger)

Charnik ships **5e + 5.5e** and deliberately builds no 3.5 or Pathfinder engine: the cheap
`systems` column and a thin seam are what it keeps. This file is there so that no **5e-only
assumption is baked into a shared chokepoint** another system would also flow through. Read it before touching
the rules core, the fold pipeline, the effect grammar, or the character/content schemas.

> Rule of engagement: **do NOT pre-build any abstraction here.** The whole port is mostly
> *additive new modules* (a new engine, new schemas, new render), which the architecture
> already allows. The only job now is not smearing 5e-isms into the ~5 shared vessels
> below. Building the strategy/interface now is the *other* foot-gun (over-engineering for
> a maybe-future).

---

## Mental model: not 3 systems, 3 engine *families*

- **Family A — d20 + proficiency:** 5e, 5.5e. One progression bonus
  (`2+⌊(lvl-1)/4⌋`), stacking by **layer**, advantage/disadvantage, one AC.
- **Family B — d20 + BAB + bonus-types:** D&D 3.5, **Pathfinder 1e**. No proficiency
  bonus; per-class **BAB** (full/¾/½) + separate **Fort/Ref/Will** (good/poor) + skill
  **ranks** (points/level); stacking by **bonus type** (~20: enhancement, deflection,
  dodge, morale, luck, …; same-type = highest, *dodge & circumstance stack*, untyped
  stacks); **three ACs** (normal / touch / flat-footed); spell DC = `10 + spell level + mod`.
- **Family C — proficiency ranks + 3-action + degrees of success:** **Pathfinder 2e**.
  Ranks (untrained/trained/expert/master/legendary, all `+level`), **3 bonus types**
  (item/status/circumstance), 3-action economy, every check = 4 outcomes
  (crit-succ/succ/fail/crit-fail).

**PF1e ≈ 3.5 + tweaks** → build B once, get ~80% of PF1e free. **PF2e is a separate build
the size of family B.** So "3.5 + Pathfinder" = **two projects (B and C), not three**.

The 5e/5.5e split is *within* family A — a handful of close-edition branches, which is
why inline `if (system === '5e')` is fine today and stops being fine the moment a second
family lands.

---

## What the architecture already got right (don't touch — it's the escape hatch)

- `abilityModifier = ⌊(score-10)/2⌋` (`rules/core.ts`) — **identical in all five systems.**
- **Slot tables as data** (`spell_slots` keyed by `kind`, class → `slot_table`;
  `caster_share`/`prepare_style` are columns, not class-name hardcode — `content/schemas.ts`).
  A 3.5 table is just more rows.
- **Effect targets are free strings, not a closed enum** (`token-parser.ts` validates
  target downstream) → `save.fort`, `bab`, `ac.touch` are additive.
- **Unknown token → inert, never rejected** (`effectsField`, B12). Vocabulary grows
  additively; `advantage`/`disadvantage` simply go unused in B/C, harmless.
- **Character is system-bound + `schemaVersion` + build/play split** (`character/schema.ts`)
  → a 3.5 character is a different build-shape alongside; old 5e saves don't break.
- **`Computed {value, trace, notes}` is a generic contract** (`rules/pipeline.ts`) — a new
  engine returns the same type; the provenance UI works unchanged.

---

## The chokepoints (shared vessels with baked 5e semantics)

Ranked by depth. For each: **why it's shared · cheap-now discipline · do NOT build.**

### 1. `fold()` + `Contribution.layer` — the stacking algebra `rules/pipeline.ts`

7 fixed **layers**, "most-potent set wins", adds accumulate. Family B stacks by **bonus
type** (different algebra, not different numbers); C uses 3 types. This is the **only**
place a new engine reaches into *shared* code instead of living beside it.

- **Cheap now:** keep `fold` the single chokepoint (it is). **No code outside the engine
  may pattern-match on specific `layer` values.** The provenance tooltip must group the
  trace **by `source`, not by "our 7 layers"** — else that render becomes a second
  dependency to rip out.
- **Do NOT build:** bonus-type stacking. For two close editions the layer model is ideal.
  Just know: `layer` = "stacking bucket", and *its value set is system-specific.*

### 2. `build` schema bakes family-A's proficiency model `character/schema.ts`

`skills: string[]` (proficient list), `expertise: string[]`, `saves: Ability[]`. In 3.5
skills are **ranks (a number per skill)**; in PF2e a **rank enum per skill**. So the
build-shape differs A ≠ B ≠ C.

- **Cheap now:** don't let new code read `character.build.skills` directly — **route
  through `derive`.** build will become a `system`-discriminated union; `schemaVersion`
  already covers migration.
- **Do NOT build:** the discriminated union now (it'd be one branch with a single member).

### 3. `if (system === '5e')` as the scaling pattern `rules/core.ts`

Inline edition branch in `carryingCapacity`. Fine for two close editions; turns to mush at
4 systems across a family line. The right answer *when B starts* is a per-system
**strategy object** (`RulesEngine` with `spellSaveDC`/`ac`/`proficiency`/`fold`), NOT
`if/else`.

- **Cheap now:** keep every `system ===` / `activeSystem` branch **inside `rules/` +
  `build/`**, never in components. A boundary-eslint rule is worth it. This is the first
  file you'll write when B begins.
- **Do NOT build:** the `RulesEngine` interface now (two impls sharing 95%).

### 3b. A shared FALLBACK is a silent system mix — the worst kind `rules/spellcasting.ts`

**The maintainers' rule, non-negotiable: systems never silently mix, no matter what.**
A `system ===` branch is at least *visible*. The dangerous shape is a fallback that reads like a
neutral default but is actually one edition's rule:

```ts
// BEFORE — looks system-agnostic, IS 2014
if (tableValue != null) return tableValue;
return Math.max(1, abilityMod + effectiveLevel); // ← the 5e prepared-spells FORMULA
```

5e states the prepared count as a formula (scales with the ability modifier); 5.5e states **no
formula at all** — its table is the only source, and the count is score-independent. So the old
fallback silently gave any 5.5e class without a `class_casting` row 2014 math, and the number looked
plausible enough never to be questioned.

- **The shape that's correct:** the fallback returns **`null` = "this system can't answer"**, and
  the caller SURFACES it (a `deriveIssue` → the content-health panel, "add a class_casting row")
  instead of substituting. Missing data must read as missing, never as a different edition's answer.
- **Generalize:** before adding any `?? default` on a rules value, ask *whose rule is that default*.
  If the answer names an edition, it belongs behind the per-system seam with an explicit "unknown".

### 4. `flat_bonus` has no bonus-type slot `effects/token-parser.ts`

Grammar `kind:target[:value]`; `flat_bonus:ac+2` doesn't say enhancement vs deflection —
family B can't stack without the type.

- **Cheap now:** nothing. Grammar is extensible (extra `:` segment). Just **don't spend
  the 4th token segment on a 5e-only meaning** — mentally reserve it for bonus-type.
- **Where a SCOPE goes instead — BUILT:** the target namespace, beside the dotted sub-targets that
  already live there (`speed.fly`, `save.str`, `skill.<id>`) — `flat_bonus:damage.melee+2`,
  `damage.<weapon_id>`, `damage.<spell_id>`. It costs no segment, keeps 5e's weapon vocabulary out
  of the grammar (the scope is matched downstream against what is rolling), and a namespace extends
  where an enum would not. `attack.<scope>` and the older `flat_bonus:attack:<category>` normalize to
  the same field, so there is one shape downstream. Never in the qualifier slot: the qualifier routes
  by target, so `flat_bonus:damage:melee+2` reads `melee` as a damage TYPE and folds silently wrong.
  **The 4th segment is still free**, which is the whole point of putting the scope here.

### 5. License / attribution is per-source, not global

5e SRD = CC-BY-4.0. 3.5 SRD = OGL 1.0a. PF1e = OGL. **PF2e = ORC License.** If B/C data
ever ships, attribution must be **per-source**.

- **Cheap now:** don't hardcode `"CC-BY"` as *the* license string in attribution UI. The
  `source` tag exists; a per-source license column is a later addition.

---

## Purely additive (mentioned for completeness — do nothing)

- **Sizes:** family B adds Fine/Diminutive/Colossal (9 vs our 6). `SIZES` is an ordered
  enum → extends.
- **PF2e-only:** degrees-of-success (4 bands vs `RESOLUTIONS` pass/fail), 3-action economy
  (`play.turn` is `{action,bonus,reaction,move}` = 5e), focus spells. All inside the C
  engine; fully deferred.
- **PF1e-only:** CMB/CMD (combat maneuver) — one more stat. Additive.
- **Bonus spells/day from ability score** (B) — a formula in the B spell engine.

---

## Where it stands

- **Every `system ===` branch lives in `rules/` and `build/`** (`rules/core.ts`, `lib/build/rules.ts`,
  `build/build-view-model.svelte.ts`, `build/draft.ts`), and `fold`/`layer` has one owner,
  `pipeline.ts`. `diag/bundle.ts`'s `activeSystem` is a diagnostic string, not a branch.
- **The UI reads a value, never a layer name** (§1). A save tile asks `AbilityBlock.saveProficient`
  and a skill `Computed & { prof: SkillProficiency }`; nothing outside the engine pattern-matches the
  trace's layers, which a family-B system would not have.
- **`SYSTEMS` has one owner.** `SYSTEM_LABELS` (id → "5e (2014)") and `DEFAULT_SYSTEM` sit beside it
  in `rules/pipeline.ts`, and every picker iterates `SYSTEMS` — the settings edition filter, the
  build page's ruleset switch, the metadata dialog's edition checkboxes, the `activeEditions`
  default — so a third system is one row in that map. `sourceLabel()` in `content/detail.ts` names
  a **source tag** (`SRD 5.1` → "5e (2014)"), not a system id, and stays separate.
- **Left as it is until family B starts:** `lib/combat/actions.ts` decides the action list and
  "Utilize" vs "Use an Object" with `system === '5.5e'`, outside `rules/`. Combat actions become data
  per system then.
- **Discipline:** build access via `derive` (§2); the 4th token segment is reserved for bonus-type
  (§4); no hardcoded single license string (§5).

### No boundary lint

A lint banning `system ===` outside `rules/` and `build/` cannot be clean: a UI picker legitimately
knows the members, so the rule either false-positives on pickers or needs a whitelist. Iterating
`SYSTEMS` is the safeguard — almost no `'5.5e'` literal lives in `components/`, and a plain `git grep`
is the lint.

**Do NOT build now:** `RulesEngine` interface, bonus-type stacking, per-system build union,
degrees-of-success, 3-action economy, 3.5/PF schemas. All YAGNI until family B/C actually
starts — and when it does, it's *new additive modules*, not surgery on the 5e core.
