# Effects — the author's guide

> This guide is also published as a readable web page —
> <https://claude.ai/code/artifact/b908baa5-f4c7-46bf-bd51-f3b2bdd4ad9e> — which is the link the
> README hands a content author. **The page is a copy: an edit here is not live until it is
> redeployed to that same URL**, so a change to this file includes that deploy.
>
> **Its source is [`effects.html`](effects.html), beside this file**, so the deploy is a publish of a
> file you can diff. Edit both in the same commit: a change to one alone leaves the published page a
> step behind this one.

Charnik reads your rules out of CSV files you own. Most columns are plain facts: a name, a weight, a
damage die. One column is different — **`effects`** — and it is the one that makes a number on the
sheet change by itself.

This page is for the person writing that column. It starts from nothing, and by the end it is the
complete specification: every effect Charnik understands, everything you can point one at, and the
small formula language you can write inside one.

You do not need to program. An effect is a sentence in a fixed shape, and Charnik never runs it as
code — it reads it, understands it, or tells you it could not.

> **Looking for the engineering spec instead?** [`../internals/effects.md`](../internals/effects.md)
> is the normative document: the same vocabulary with the reasons, the invariants and the edge cases
> that matter when you are changing Charnik rather than writing content for it.

---

## 1 · Where effects live

Any content row can carry them. Open a pack folder — `content/srd-2014/`, say — and every CSV there
has an `effects` column: classes, class features, species, feats, items, conditions, spells.

One cell holds **one or more effects, separated by `;`**:

```
advantage:save.dex;note:Only against effects you can see
```

Whitespace around an effect is ignored. A blank cell means "this row changes no number", which is
true of most rows — a spell that deals damage says so in its own columns, not here.

Edit the file in any spreadsheet, save it, and Charnik picks it up while it is running. If you
hand-edit a file that shipped with Charnik, run `pnpm restamp <file>` afterwards so it knows the
change is yours and stops replacing it on update.

---

## 2 · Your first three effects

**A flat bonus.** A cloak that makes you harder to hit:

```
flat_bonus:ac+1
```

Read it as three parts: *what kind of thing this is* (`flat_bonus`), *what it lands on* (`ac`), and
*how much* (`+1`). Armor Class goes up by one, and the number explains itself — hover it on the sheet
and the cloak is named in the breakdown.

**A bonus that only sometimes applies.** A barbarian moves faster, but not in heavy armour:

```
armor_type!=heavy ? flat_bonus:speed+10
```

Everything before the `?` is a **guard** — a yes/no question asked about this character right now. No
guard means "always".

**A bonus that depends on the character.** A paladin adds their Charisma to every saving throw, and
at least 1 even with a Charisma penalty:

```
flat_bonus:saves+max(1,cha_mod)
```

The value is a small **formula**. It has no randomness, no loops and no text — it reads numbers about
this character and produces one number.

Those three shapes — a token, an optional guard, an optional formula — are the whole system. The rest
of this page is vocabulary.

---

## 3 · The shape of an effect

```
[ guard ? ] kind : target [ : value ]
[ guard ? ] flat_bonus : target +|- value
```

- **`kind`** — what sort of change this is. There are 28, all listed in §5. You cannot invent a new
  one; Charnik will tell you it has never heard of it.
- **`target`** — what the change lands on: a stat, a roll, a skill. Listed in §6.
- **`value`** — how much, when the kind needs one. A whole number, a dice term like `2d6`, or a
  formula (§7).

**`flat_bonus` is the one that uses a sign**, and the sign is part of the value, not a fixed joint.
A penalty is written the way you would expect:

```
flat_bonus:speed-5
flat_bonus:save.dex-1
```

Both of those are real shipped rows. There is no separate "penalty" effect — a bonus of −5 *is* the
penalty.

**One trap worth knowing:** a `-` in front of a *formula* negates the whole of it, not just its first
term. `flat_bonus:speed-2*exhaustion` means `-(2 × exhaustion)`, which is what you want. But it also
means `flat_bonus:hp_max-2+3` is −5, not +1. When a formula has more than one term, write the sign
inside it and keep the joint a `+`: `flat_bonus:d20_tests+(-2*exhaustion)` says what the shipped
2024 exhaustion rule, `flat_bonus:d20_tests-2*exhaustion`, says.

**The colon is structure, never arithmetic.** `:` separates the parts of an effect and nothing else —
which is why a formula never contains one, and why a conditional value is written `if(a, b, c)`
rather than with a `?:`.

A few kinds are **markers**: they take no target at all, because the statement is about the whole
character. `blocks_concentration` is one.

---

## 4 · Guards — when an effect applies

Put a question and a `?` in front of any effect:

```
is_raging ? advantage:attack
has_condition.frightened ? disadvantage:attack
not is_wearing_armor and not is_wearing_shield ? set_base:ac:10+dex_mod+wis_mod
```

A guard is condition-**first** — "is this true? → then this" — and has no "otherwise" branch. If you
want a different *number* in the other case, that belongs in the value, with `if()`:

```
flat_bonus:ac+if(is_bloodied, 2, 0)
```

Guards see the character as they are at that moment: hit points, conditions, what they are wearing,
how exhausted they are. The full list of what a guard can ask is in §7.

---

## 5 · Every effect kind

### Changing a number

| Effect | Write it as | What it does |
| --- | --- | --- |
| `flat_bonus` | `flat_bonus:<target>+<value>` | Adds to the target. The everyday one. On a `damage` target you may name a damage type — `flat_bonus:damage:fire+1d6` adds a separate fire part that rolls on its own and never takes your ability modifier. |
| `set_base` | `set_base:<target>:<value>` | Another way to work out the BASE of a stat — what a row means by "your base Armor Class equals…" or "your Speed increases to 35 feet". It competes with the base Charnik already has (your armour, or 10 + DEX), the higher one is used, and every bonus after it still adds: a barbarian's shield and a Cloak of Protection count. Reach for it over `set_override` whenever the text says *base*, or names a value other bonuses should stack on. |
| `set_override` | `set_override:<target>:<value>[:floor\|cap]` | Forces a value instead of adding to one. Plain form replaces; `:floor` means "at least this"; `:cap` means "no more than this", applied last of all, after every bonus. When two rows set the same target the stronger one wins, and the other is recorded rather than silently lost. |
| `block_bonus` | `block_bonus:<target>` | "Cannot benefit from any bonus to this." Grappled and restrained use it on speed. Penalties and the base value still apply — only bonuses are refused. |
| `halve` | `halve:<target>` | Halves it. Exists because halving is the one place the rules ask for a fraction. Targets `speed` and `hp_max`. |
| `double` | `double:<target>` | Doubles it — Haste's "your Speed is doubled". Targets `speed`. |

### Changing a roll

| Effect | Write it as | What it does |
| --- | --- | --- |
| `advantage` | `advantage:<target>` | Roll with advantage. |
| `disadvantage` | `disadvantage:<target>` | Roll with disadvantage. One of each cancels out, exactly as the rules say. A passive score takes ±5 instead. |
| `auto_fail` | `auto_fail:<target>` | The roll fails whatever the die says — paralyzed and stunned do this to Strength and Dexterity saves. |
| `auto_succeed` | `auto_succeed:<target>` | The roll succeeds whatever the die says. |
| `reroll` | `reroll:<target>:<threshold>` | Reroll any die landing on or below the threshold, once. |
| `min_die` | `min_die:<target>:<floor>` | A die below the floor counts as the floor. The shipped Reliable Talent is `min_die:skills:proficient:10` — the floor applies only to checks that add your proficiency bonus, which is the scope doing the work. |
| `damage_reroll` | `damage_reroll` | Marker. Once per turn you may reroll a weapon's damage dice and keep either result. Charnik offers the button; it never decides for you. |

### Giving the character something

| Effect | Write it as | What it does |
| --- | --- | --- |
| `grant_proficiency` | `grant_proficiency:[<rung>:]<target>` | Proficiency, at one of the rungs: `partial` (half your bonus, rounded down — Jack of All Trades), `partial_up` (the same half, rounded up — 2014 Remarkable Athlete), `proficient` (the default when you write no rung), `expertise`. Rungs combine by taking the highest, so a grant never demotes what a character already has. The trace names YOUR feature, whatever the rung. |
| `grant_resource` | `grant_resource:<id>:<max>:<recharge>[:spell:<id-or-chosen>]` | A pool with a size and a way back: `short`, `long`, `short_one`, `consumable`, `other`, or one carrying an amount like `long(2)` or `dawn(1d6+1)`. Rage, ki, an item's charges — a pool an item grants belongs to that one copy, so two wands of the same kind keep two counts. Add `:spell:<spell_id>` to let this pool cast that spell without a slot; a comma list authorizes several spells from the same pool. `:spell:chosen` uses a feat's selected leveled spells, one separate pool per spell and repeatable feat instance. Without the suffix this pool cannot pay for spells. |
| `grant_roll` | `grant_roll:<id>:<expr>[:<limit>]` | A named die the feature lets you roll — Sneak Attack, Bardic Inspiration. It becomes a chip you can tap. Add `:turn` when the rule says "once per turn": the sheet then marks the roll used when it is made, and clears the mark on the next turn. |
| `grant_value` | `grant_value:<id>[.<qualifier>]:<expr>` | A named number the row states about one attack — what a miss still deals (`miss_damage`), the DC of a save the hit forces (`save_dc.con`). It changes nothing: the attack row prints it beside the property's name. Works on a weapon property's row; anywhere else there is no attack to state it for, and it is flagged. |
| `weapon_rule` | `weapon_rule:<dex\|die>:<scope>[:<roll id>]` | What a feature lets an attack its scope names do: `dex` — resolve from Dexterity, the player's call as a finesse weapon's is; `die` — roll the named `grant_roll` in place of the weapon's own damage die where it is the bigger. A rule holds only while every weapon wielded is one some token of the same word names ("wielding only Monk weapons"). Martial Arts is a `dex` and a `die` token per kind of monk weapon, guarded by `not is_wearing_armor and not is_wearing_shield`; the 2014 "simple melee weapons that don't have the two-handed or heavy property" is `simple,melee,!two_handed,!heavy`. |
| `extra_attack` | `extra_attack:<property>:<word>[,<word>…][:<scope>]` | The extra attack a weapon property allows. `same` or `other` grants it (with this weapon again, or while a second weapon with the property is in hand), `bonus` or `free` is what it costs, `modifier` keeps your ability modifier on its damage. Light is `extra_attack:light:bonus,other`; Nick, on its own row, is `extra_attack:light:free`. The sheet offers it as a button beside the attack, once a turn. |
| `form` | `form:<id>:<word>[:<value>]` | One sentence about a form a feature lets you assume, like Wild Shape. Write one token per sentence, all with the same id: `creature:beast` (which stat blocks), `max_cr:<number>` (how dangerous — `1/4` works), `without:fly` (a speed they may not have), `own_hp` (the form has its own hit points), `temp_hp:<number>`, `known:<number>` (how many are chosen ahead of time), `hours:<number>` (how long it lasts), `casts` (spells work in it), `only_senses` (a special sense of yours works only if the stat block lists it too), `ends_when:<condition id>` (a condition that ends the form on its own, like `unconscious`), `sheds:species` (what your species gave you is set aside in the form, unless the player's table keeps it) and `worn_only` (what you carry works in the form only where the player says the form wears it). Put `assume_form:<id>` in a resource option's action to let the player take the form. |
| `damage_sensitivity` | `damage_sensitivity:<resist\|immune\|vulnerable>:<type>` | How this character meets one damage type. Immunity beats vulnerability beats resistance. The type is free-form, so a pack may name its own. |
| `condition_immunity` | `condition_immunity:<id>` | A condition that cannot be put on this character — write the condition's own id (`charmed`, `frightened`, `poisoned`). It shows on the sheet beside the damage defences. A word no condition row carries works too, which is how 2014's "immune to disease" is said. |
| `apply_condition` | `apply_condition:<id>` | Apply a condition row, whose own effects then take hold — including a condition it applies in turn (Unconscious brings Incapacitated). Two conditions that apply each other are reported as a cycle. |
| `regain_on_initiative` | `regain_on_initiative:<resource>:<n>` | When you roll initiative, top this resource back up to `n`. Applied automatically, with a notice — the rules give you no choice about it. |

### Saying something the sheet cannot do by itself

| Effect | Write it as | What it does |
| --- | --- | --- |
| `note` | `note:<free text>` | Shown, never folded into any number. For a rule Charnik cannot model on a sheet that knows only one character — anything about attacks *against* you, or about what someone else can see. Keeps your capitalisation; separate several with `;`. |
| `blocks_concentration` | `blocks_concentration` | Marker. While this is on the character they cannot concentrate. Rage does this. |
| `blocks_spellcasting` | `blocks_spellcasting` | Marker. While this is on the character they cannot cast any spell, even a cantrip or ritual. Spells stay readable and say why casting is blocked. Rage carries both markers. |

### The two advanced ones

| Effect | Write it as | What it does |
| --- | --- | --- |
| `on_event` | `on_event:<event>:<action>` | When something happens to this character, do something. The events are `turn_start` and, on an item, `last_charge` (§9); the actions are a small fixed list — see [`../internals/actions.md`](../internals/actions.md). Combine with a guard for "only while bloodied": `is_bloodied ? on_event:turn_start:heal:5+con_mod`. |
| `plugin` | `plugin:<namespace>:<handler>[:<args>]` | Hands off to an installed plugin. It is a *reference* to a handler, never code in your CSV. See [`../internals/plugins.md`](../internals/plugins.md). |

---

## 6 · What you can point an effect at

**Stats and rolls:** `ac` · `hp_max` · `initiative` · `speed` · `speed.fly` · `speed.swim` ·
`speed.climb` · `attack` · `attacks` (how many you get) · `damage` · `spell_dc` · `spell_attack` · `heal` (what a healing spell restores beyond its dice) · `action` ·
`bonus` · `reaction` · any ability by name (`str` … `cha`).

**Senses:** `senses.darkvision` · `senses.truesight` · `senses.blindsight` · `senses.tremorsense`
— and any name your own pack invents. The value is the RANGE in feet, and two sources of the same
sense take the greater one, so write it as `set_override:senses.darkvision:60:floor`.

**Saves:** `save.str` … `save.cha`, plus `save.death`.

**Skills:** `skill.<id>` — `skill.stealth`, `skill.perception`, and so on.

**Passive scores:** `passive.<skill>` — every skill has one, not only the familiar three.

**Groups**, which fan out to many at once:

- `saves` — every saving throw.
- `skills` and `ability_checks` — every skill check.
- `d20_tests` — everything decided by a d20: saves, skills, attacks, initiative. The 2024 exhaustion
  penalty is a single effect on this group.

### Narrowing a bonus to some attacks

`attack`, `damage`, `spell_dc`, `spell_attack` and `heal` accept a **scope** after a dot, so a bonus applies
to some rolls and not others:

```
flat_bonus:damage.melee+2          melee only
flat_bonus:damage.longsword+1      one weapon
flat_bonus:damage.str+2            attacks that used Strength
flat_bonus:damage.melee,str+2      both at once — every part must match
advantage:attack.spell,sorcerer    the sorcerer's spell attacks
flat_bonus:spell_dc.sorcerer+1     the sorcerer's spell save DC, not a second class's
flat_bonus:heal.spell+if(slot>=1,2+slot,0)   healing spells, 2 + the slot cast from (Disciple of Life)
```

A part written `!tag` must be absent: `simple,melee,!two_handed` is a simple melee weapon that is
not two-handed. What a roll offers as scopes depends on what is rolling. A weapon offers its tags, its own id, and
the ability the attack used. A spell offers its id, `spell`, and the class it is cast as. A skill
check offers `proficient` when it is
adding your proficiency bonus. A saving throw offers nothing, so a scoped effect never touches one.

### Proficiency has its own targets

What you can be proficient *with* is not what a bonus can land on:

- an ability (`str`), a save (`save.str`), or the whole group (`saves`)
- a skill (`skill.stealth`, or just `stealth`), or the group (`skills`)
- every check one ability makes: `check.str` — the bare Strength check AND every Strength skill,
  because the rules call both a Strength check. (A bare `str` above already means the SAVE, which is
  why the checks have a prefix of their own.)
- armour: `armor.light` · `armor.medium` · `armor.heavy` · `armor.shield`
- weapons: `weapon.simple` · `weapon.martial`, or a specific `weapon.<item_id>`
- tools: `tool.<item_id>` — the id of a row whose category is `tool`

Equipment proficiency is all-or-nothing — there is no expertise in wearing plate. A tool is the same:
you either add your proficiency bonus to a check made with it or you do not.

---

## 7 · The formula language

Anywhere a number is expected you may write a formula instead. It reads facts about the character and
produces one value. It cannot loop, cannot call out anywhere, and cannot roll dice — a dice term in a
formula is *data* that travels to the roller, so the same formula always reads the same way.

### What a formula can read

**About the build:** `level` · `proficiency_bonus` · `class_level.<id>` · `spellcasting_mod` ·
`base_speed` · `<ability>_mod` and `<ability>_score` for each of `str dex con int wis cha`.

**Only when setting a fly, swim or climb speed:** `speed` — your walking speed after everything
that changes it. `set_override:speed.climb:speed:floor` is "a Climb Speed equal to your Speed".
Anywhere else the token is left out and flagged, because the walking speed is not known yet there.

**Only on a weapon property:** `attack_mod` — the ability modifier the attack with that weapon
uses. `grant_value:save_dc.con:8+attack_mod+proficiency_bonus` is Topple's "DC 8 plus the ability
modifier used to make the attack roll and your Proficiency Bonus".

A weapon property can also say how attacks with its weapon roll: `advantage:attack` or
`disadvantage:attack`, with a guard for when. `str_score<13 ? disadvantage:attack.melee` is Heavy —
the part after the dot is a tag the weapon must carry too.

**About the item the token is on:** `item_bonus` — the `+1`, `+2` or `+3` the player said their copy
of this item is. Write the rungs your row offers in its `bonus_choice` column (`1,2,3`, or
`uncommon:1,rare:2,very_rare:3` if your book states a rarity for each), and the number reads 0 until
they answer.

If what your row asks for is a WORD rather than a number — which damage type this ring resists — list
the answers in `choice_options` (`acid,cold,fire,…`) and write `item_choice` where the word goes:
`damage_sensitivity:resist:item_choice`. This one is not a formula; it is swapped into the token
before anything reads it, so it works in any slot. Until the player answers, that token simply does
not apply — the rest of the row still does.

Ability names are always spelled out with what you want from them — `dex_mod`, not `dex`. A bare
ability name is an error on purpose, because "dexterity" alone does not say modifier or score.

**About the character right now:** `hp` · `hp_max` · `hp_percent` · `temp_hp` · `exhaustion` ·
`size` · `armor_type` (`none` / `light` / `medium` / `heavy`) · `resource.<id>` (how much is left) ·
`resource_max.<id>` · `has_condition.<id>`.

**Yes/no facts**, which all start with `is_`: `is_bloodied` · `is_raging` · `is_concentrating` ·
`is_wearing_armor` · `is_wearing_shield`.

A name Charnik knows but this character has nothing for reads as `0` or `false` — `class_level.rogue`
on a fighter is simply `0`, so a Sneak Attack row on the wrong class quietly adds nothing. Only a
name Charnik has *never heard of* is an error.

### Operators

Tightest to loosest: `d` (dice) · unary `-` · `*` `/` `%` · `+` `-` · comparisons
(`<` `<=` `>` `>=` `==` `!=`) · `not` · `and` · `or`.

Comparisons do not chain: write `5<=level and level<=10`, not `5<=level<=10`.

Division keeps its exact value while the formula works, and a final result that is not whole is
**rounded down** — the rules' own default. Ask for anything else explicitly with `ceil()` or
`round()`.

### Functions

| Function | Does |
| --- | --- |
| `if(test, then, else)` | Picks one of two values. |
| `min(…)` / `max(…)` | Smallest / largest of what you give it. |
| `floor(x)` / `ceil(x)` / `round(x)` | Round down / up / to nearest. |
| `abs(x)` / `sign(x)` | Magnitude / −1, 0 or 1. |
| `clamp(x, low, high)` | Keeps x inside a range. |
| `step(index, a->v, b->w, …)` | A level table: the value of the highest threshold at or below the index, `0` if none matches. This is how a feature that grows at levels 5, 11 and 20 is written once. |
| `var(x)` | Nothing at all — readability, so `var(class_level.rogue)d6` reads better than the bare form. |
| `per_slot(amount[, step])` | For upcasting: `amount` once per slot level above the spell's own. `per_slot(1d6)` is the usual "+1d6 per higher level". |

### Dice in a formula

Write `2d6`. Either side may itself be a formula, so both the number of dice and the size of them can
grow:

```
ceil(class_level.rogue/2)d6                             Sneak Attack, more dice as you level
1d step(class_level.bard, 1->6, 5->8, 10->10, 15->12)   Bardic Inspiration, a bigger die
```

---

## 8 · When you get it wrong

Charnik never throws away what it could not read, and never guesses.

- **An effect it does not recognise** stays as text on the sheet, with a manual modifier beside it so
  you can apply the rule by hand, and it is listed in **Settings ▸ Content health**.
- **A target it does not know** leaves the effect inert and says so — with a "did you mean…?" when
  your spelling is close to a real one.
- **A formula that does not parse**, or divides by zero, degrades the same way, and content health
  quotes the exact effect and the reason.

So a typo costs you an effect and a line in a list you can find. It never costs you a wrong number,
which is the thing the whole design is arranged to prevent.

---

## 9 · Items: what a player does with one

What an item IS goes in its own row: its `category` is the shelf it sits on, its `tags` say what it
is (`finesse`, `attunement`), and its `effects` say what holds while it is carried and which pools
it grants. What a player DOES with it — drink it, cast from it — is a row of
**`resource_options`**, the same table Flurry of Blows lives in, with the same columns and the
same verbs. The item's article in the compendium lists its acts and adds a new one for you, with
the joins below already filled.

| Column | For an item's act |
| --- | --- |
| `granted_by` | The item that offers it, as `item:<id>` — or one variety of it, as `option:<id>`. The act is offered once per inventory row holding that item. Blank on an act paid from a pool: the copy holding the pool offers it. |
| `resource_id` | `item` pays with the item itself: `cost` comes off the stack, and the last one leaves the inventory. A pool id pays from that copy's charges instead, and the act is offered while the pool exists — while the item is worn or attuned. |
| `cost` | How many. `x` asks the player at the press; `x<=3` asks, and offers no more than 3. |
| `action` | What it does, in the action verbs (`heal:2d4+2`, `spend_resource:…`). **`cast:<spell>[@<level>][+x][:dc<n>]`** casts a spell from the item at that level, `+x` raising it by the charges spent past the first, with the item's own save DC — no slot, no preparation. |
| `action_type` | `action`, `bonus_action`, `reaction` or `free`. |

**When an item's charges run out**, its `effects` can say what follows:
`on_event:last_charge:[chance:<dice><cmp><n>:]<outcome>`. It fires when an act spends the copy's
pool from above 0 to 0. The chance is rolled into the log with the guards' operators
(`< <= > >= == !=`), and when it comes up the app OFFERS the outcome as a button rather than doing
it: `destroyed` removes the item, `becomes:<item id>` turns it into that row of the same pack,
`regain:<formula>` rolls charges back. A pool that never refills (`consumable`) and is spent to 0
shows its item as "(used)", with no hook at all.

**A variety of an item** — Potion of Greater Healing under Potions of Healing — is an `options` row
naming its parent in `option_of`. It may give its own `rarity`, `cost` and `weight_lb`; a blank
cell takes the parent's.

From the shipped packs:

```
grant_resource:wand_of_fireballs:7:dawn(1d6+1);on_event:last_charge:chance:1d20==1:destroyed
        Wand of Fireballs' effects: seven charges back at dawn, and a 1 on the d20 crumbles it.

wand_of_fireballs_cast · resource_id wand_of_fireballs · cost x<=3 · cast:fireball@2+x:dc15
        Its act: Fireball at level 3 for one charge, a level more for each charge up to three.

drink_potion_of_healing · resource_id item · cost 1 · heal:2d4+2 · bonus_action
        granted_by option:potion_of_healing — the common variety, drunk for its own dice.
```

---

## 10 · Worked examples, from the shipped rules

Every one of these is a real cell in the SRD packs.

```
grant_resource:rage:step(class_level.barbarian, 1->2, 3->3, 6->4, 12->5, 17->6, 20->inf):long
        Rage: a pool that grows on a level table and comes back on a long rest.

not is_wearing_armor ? set_base:ac:10+dex_mod+con_mod
        Unarmored Defense: a base AC of its own, only with no armour on — a shield still adds.

not has_condition.blinded and not has_condition.deafened and not has_condition.incapacitated ?
advantage:save.dex;note:Only against effects you can see
        Danger Sense: a guard with three parts, and a note for the half no sheet can check.

set_override:attacks:step(class_level.fighter, 5->2, 11->3, 20->4):floor
        Extra Attack: "at least this many", so another feature granting more still wins.

grant_roll:bardic_inspiration:1d step(class_level.bard, 1->6, 5->8, 10->10, 15->12)
grant_resource:bardic_inspiration:max(1,cha_mod):long
        Bardic Inspiration: the die you roll and the pool it spends, in one cell.

grant_proficiency:partial:skills
        Jack of All Trades: half proficiency on every check that does not already have it.

grant_proficiency:partial_up:check.str
        Remarkable Athlete: the same half ROUNDED UP, on every Strength check — the bare
        ability check and every Strength skill, because the rules call both a Strength check.

min_die:skills:proficient:10
        Reliable Talent: a floor, but only on checks your proficiency is already in.

min_die:damage:two_handed,melee:3;min_die:damage:versatile,melee:3
        Great Weapon Fighting: two scopes, because the rule names two kinds of weapon.
```

---

## 11 · Where to go next

- [`../internals/effects.md`](../internals/effects.md) — the normative specification: the same
  vocabulary with the reasoning, the ordering rules and the invariants.
- [`../internals/actions.md`](../internals/actions.md) — what `on_event` and an option's `action`
  can actually do, every verb.
- [`../internals/plugins.md`](../internals/plugins.md) — writing a plugin, for when the vocabulary
  genuinely cannot say it.
- **Settings ▸ Content health**, in the app — everything Charnik could not read in the content you
  have loaded. The fastest way to check your own work.
