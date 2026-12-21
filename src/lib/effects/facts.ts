/*
 * The typed-facts CONTRACT for the L1 effect seam. `EffectFacts` (AUDIT D7) is the one object every
 * derive builds once and every consumer reads — stat folds, the roll path, proficiency/defense/
 * resource scans, the action economy. The fact types + the `emptyFacts` seed + `matchesTarget` (the
 * target-fan-out predicate) live here as a leaf so both the collector (apply.ts) and any consumer can
 * import them without a cycle. `collectFacts` / `applyEffects` (the seam functions) stay in apply.ts;
 * `mergeFacts` sits here beside the seed, because adding a field to the object means adding it to both.
 */
import type { Layer, Op } from '../rules/pipeline';
import { rechargeRank } from '../rules/recharge';
import { CHECK_PREFIX, SKILL_ABILITY, type SkillId } from '../character/skills';
import type {
	ActiveEffect,
	DamageSensitivity,
	ExtraAttackWord,
	PlayEvent,
	RechargePolicy,
	RollLimit,
	WeaponRuleWord,
} from './token-parser';

/** Does an effect target apply to this stat key? Exact, plus the group targets that fan out:
 *  `saves`→`save.*`, `skills`→`skill.*`, `ability_checks`→both the skill checks and the BARE ability
 *  checks (`check.*`) the sheet rolls — 2014 exhaustion L1 rides `ability_checks` — and
 *  `check.<ability>`→that ability's bare check and every skill built on it, the one sentence the
 *  rules make of them (Rage's "Strength checks"), and `d20_tests`→every d20-based roll (saves,
 *  ability checks/skills, attack, initiative), which is what the 2024 exhaustion penalty rides. */
export function matchesTarget(effTarget: string | undefined, key: string): boolean {
	if (!effTarget) return false;
	if (effTarget === key) return true;
	if (effTarget === 'saves') return key.startsWith('save');
	if (effTarget === 'skills') return key.startsWith('skill');
	if (effTarget === 'ability_checks') return isAbilityCheck(key);
	if (effTarget === 'd20_tests')
		return key.startsWith('save') || isAbilityCheck(key) || key === 'attack';
	if (effTarget.startsWith(CHECK_PREFIX))
		return checkOfAbilityReaches(effTarget.slice(CHECK_PREFIX.length), key);
	return false;
}

/** A skill, a bare ability check, or initiative — a Dexterity check in both SRDs. */
const isAbilityCheck = (key: string): boolean =>
	key.startsWith('skill') || key.startsWith('check') || key === 'initiative';

/** Does `check.<ability>` reach this key, beyond the bare check it names exactly? */
function checkOfAbilityReaches(ability: string, key: string): boolean {
	if (key === 'initiative') return ability === 'dex';
	return (
		key.startsWith('skill.') && SKILL_ABILITY[key.slice('skill.'.length) as SkillId] === ability
	);
}

/** Result of the derive's target check (B13): whether a consumer reads this (kind, target), plus an
 *  optional "did you mean X?" suffix (PLG-9) when it's unsupported but near a known key. */
export interface TargetCheck {
	supported: boolean;
	/** The nearest known keys, when there are any — the candidates themselves, because the sentence
	 *  offering them is a catalog entry and this module has no locale. */
	options?: string[];
}

/** Predicate the derive supplies (B13): does a consumer actually read this (kind, target) pair?
 *  Only CLOSED-vocab targets are checked (stat/roll/proficiency keys); open-vocab kinds
 *  (damage_sensitivity types, grant_resource / apply_condition ids) are validated elsewhere or unbounded,
 *  so the validator returns `supported: true` for them. `kind` is an `EFFECT_KIND` value. */
export type TargetValidator = (kind: string, target: string) => TargetCheck;

/** A roll-manipulation fact for the roll path: `{target, value}` where value is the reroll
 *  threshold (`reroll`) or the die floor (`min_die`). */
export interface RollMod {
	target: string;
	value: number;
	/** §B weapon-category scope (comma list, ALL required) from a scoped `reroll`/`min_die` — GWF's
	 *  `two_handed,melee`. The roll path applies the fact only for a weapon carrying every tag; a
	 *  non-weapon roll (no scope set supplied) skips scoped facts entirely. */
	scope?: string;
}

/** One `extra_attack` statement: what it says about the extra attack `property` grants. */
/** One `weapon_rule` statement: what an attack its scope names may do. */
export interface WeaponRule {
	word: WeaponRuleWord;
	scope: string;
	/** The `grant_roll` id a `die` rolls. */
	value?: string;
	source: string;
}

export interface ExtraAttackRule {
	property: string;
	words: ExtraAttackWord[];
	/** Tags the weapon must carry for the statement to apply (ALL of them). */
	scope?: string;
	/** The row that says it, by name — what the control is called when this row shaped it. */
	source: string;
}

/**
 * A form the character may assume, as every `form` statement about it adds up (Wild Shape). The
 * numbers are resolved; an absent one was not stated, and what a rule does not state is not
 * assumed — an absent `maxCr` limits nothing, an absent `known` means forms are not chosen ahead.
 */
export interface FormRules {
	id: string;
	/** The row that first spoke of the form — what the form is CALLED on the sheet. */
	source: string;
	/** The creature type an eligible stat block has (`beast`). */
	creature?: string;
	/** The highest Challenge Rating eligible, as a number (1/4 is 0.25). */
	maxCr?: number;
	/** Movement modes an eligible stat block may not have. */
	without: string[];
	/** The form has its own hit points, the stat block's. */
	ownHp: boolean;
	/** Temporary Hit Points gained on assuming it. */
	tempHp?: number;
	/** How many forms the character knows, where they are chosen ahead of time. */
	known?: number;
	/** How long the form lasts, in hours. */
	hours?: number;
	/** Spells can be cast in the form. */
	casts: boolean;
	/** A special sense the stat block does not list is not the character's to use in the form. */
	onlySenses: boolean;
	/** The states that end the form (`unconscious`, `incapacitated`) — state rows' ids. */
	endsWhen: string[];
	/** What the character does not keep in the form, by where it came from (`FORM_SHEDS`). */
	sheds: string[];
	/** Equipment works in the form only where the form wears it. */
	wornOnly: boolean;
}

/** The rules a form keeps as a LIST each statement joins, and the ones a single statement turns on. */
const FORM_LISTS = ['without', 'endsWhen', 'sheds'] as const;
const FORM_FLAGS = ['ownHp', 'casts', 'onlySenses', 'wornOnly'] as const;

/** What one or more statements say about a form — every field optional, because one token says one. */
export type FormStatement = Partial<Omit<FormRules, 'id' | 'source'>>;

/** Add what further statements say about the SAME form onto what is known (in place): a stated
 *  value replaces an unstated one, a ban joins the bans, and a yes stays a yes. */
export function addFormStatement(rules: FormRules, said: FormStatement): void {
	if (said.creature !== undefined) rules.creature = said.creature;
	if (said.maxCr !== undefined) rules.maxCr = said.maxCr;
	if (said.tempHp !== undefined) rules.tempHp = said.tempHp;
	if (said.known !== undefined) rules.known = said.known;
	if (said.hours !== undefined) rules.hours = said.hours;
	for (const list of FORM_LISTS)
		for (const word of said[list] ?? []) if (!rules[list].includes(word)) rules[list].push(word);
	for (const flag of FORM_FLAGS) rules[flag] ||= said[flag] ?? false;
}

/** A resolved numeric token (`flat_bonus`/`set_override`) — its L2 expression already evaluated
 *  against the derive ctx, so every consumer folds a NUMBER (or rides a dice formula), never
 *  re-parses/re-evaluates. Exactly one of `amount`/`diceFormula`/`error` is set. */
export interface NumericFact {
	target: string;
	/** `add`/`set` from flat_bonus/set_override; `floor`/`cap` from set_override's mode slot (A9);
	 *  `base` from set_base; `mult` from `halve` (G4, ×½) and plugin `contributions` (plugins.md §4.3). */
	op: Op;
	layer: Layer;
	source: string;
	/** The guard-stripped token, for provenance notes. */
	token: string;
	/** The carried item the effect rides on — see `Contribution.origin`. */
	origin?: string;
	amount?: number;
	/** A dice quantity (`1d4`, `-2d6`) — rides the roll path; folds as a note on stats. */
	diceFormula?: string;
	/** §A: weapon-category scope from `flat_bonus:attack:<category>` (Archery). A scoped fact folds
	 *  per-weapon in `computeAttacks` (matched against a weapon's category tags), NOT into the generic
	 *  `attack` roll path — so the roll path skips it to avoid double-counting. */
	scope?: string;
	/** The value failed to resolve — the token degrades to a note (the inert-fallback contract). */
	error?: string;
}
/** A non-numeric fact tied to a target key (`advantage:attack` → {target:'attack', source}). */
export interface FactRef {
	target: string;
	source: string;
	/** What NARROWS this flag, when it applies to one case rather than to every roll on the target:
	 *  Spellguard Shield's `advantage:attacked.spell` is about a SPELL attack aimed at you, not every
	 *  attack. Absent means "always", which is what every flag was before the qualifier existed. */
	scope?: string;
}
interface ProficiencyFact {
	target: string;
	/** The ladder RUNG granted. `partial` is half a proficiency bonus; the sheet's own ladder carries
	 *  a `none` below these, which no token can grant (a grant only ever raises). */
	level: 'partial' | 'proficient' | 'expertise';
	/** How the PARTIAL rung rounds — `up` is 2014 Remarkable Athlete, absent is RAW Jack of All
	 *  Trades' "rounded down". Meaningless on the other rungs, which have nothing to halve. */
	rounding?: 'up';
	source: string;
}
/** A feature-granted named rollable (EFX-ROLL): `grant_roll:<id>:<expr>` with the L2 expression
 *  already resolved to a dice `formula` string, ready to hand to the DiceTrayRequest seam. */
interface RollFact {
	id: string;
	source: string;
	label: string;
	formula: string;
	/** How often the roll may be made, when its rule says (`turn` — Sneak Attack). */
	limit?: RollLimit;
}
/** A condition the character cannot be given (`condition_immunity`). `id` is a state row's id,
 *  or a word no row carries (2014 says "immune to disease", and disease is not a condition). */
interface ConditionImmunityFact {
	id: string;
	source: string;
}
interface DamageSensitivityFact {
	bucket: DamageSensitivity;
	type: string;
	source: string;
}

/** A trackable resource pool a feature/effect grants (rage, ki, sorcery points, an item's N/day…). */
export interface ResourceDef {
	id: string;
	name: string; // display label (title-cased from id)
	max: number;
	recharge: RechargePolicy;
	source: string; // the granting effect/feature
	spell?: string;
	/** The id the content names the pool by, when `id` is not it: a carried item's pool is that
	 *  copy's own (`itemPoolKey`), and options and names still join it by the authored id. */
	pool?: string;
	/** The inventory entry a carried item's pool belongs to. */
	origin?: string;
}

/** The key a carried item's pool is stored under: the copy's own, so two wands keep two counts. */
const ITEM_POOL_SEPARATOR = '@';
export const itemPoolKey = (pool: string, origin: string): string =>
	`${pool}${ITEM_POOL_SEPARATOR}${origin}`;

/** The authored id a stored pool key names — what a pool no longer granted is called by. */
export const poolIdOfKey = (key: string): string => key.split(ITEM_POOL_SEPARATOR)[0] ?? key;

export const resourceGrantWins = (
	candidate: ResourceDef,
	previous: ResourceDef | undefined,
): boolean =>
	previous === undefined ||
	candidate.max > previous.max ||
	(candidate.max === previous.max &&
		rechargeRank(candidate.recharge) > rechargeRank(previous.recharge));

export const resourcesForChoices = (
	resource: ResourceDef,
	choices: NonNullable<ActiveEffect['resourceChoices']>,
): ResourceDef[] =>
	choices.map((choice) => ({
		...resource,
		id: `${resource.id}:${choice.key}`,
		spell: choice.spell,
		name: `${resource.source} · ${choice.name}`,
	}));

/**
 * The ONE typed-facts object (AUDIT D7): every token of the resolved effect list, parsed once and
 * value-resolved once per derive. Every downstream consumer — stat folds (`applyEffects`), the
 * roll path (`rollEffectsFor`), proficiency/defense/resource scans, the action economy — reads
 * THIS, never its own re-scan of raw tokens.
 */
export interface EffectFacts {
	numeric: NumericFact[];
	/** `block_bonus:<target>` facts (A9): while active, effect-borne POSITIVE bonuses to the target
	 *  are dropped (grappled/restrained "can't benefit from any bonus to its speed"). */
	blockedBonuses: FactRef[];
	advantage: FactRef[];
	disadvantage: FactRef[];
	/** Rolls whose OUTCOME is forced (paralyzed → auto-fail STR/DEX saves): the target roll fails
	 *  (`autoFail`) or succeeds (`autoSucceed`) regardless of the die. Consumed as a save note + the
	 *  roll-outcome check (combat), NOT as a die modifier — so it never mixes with advantage math. */
	autoFail: FactRef[];
	autoSucceed: FactRef[];
	proficiencies: ProficiencyFact[];
	damageSensitivities: DamageSensitivityFact[];
	conditionImmunities: ConditionImmunityFact[];
	/** Feature-granted named rollables (`grant_roll`), expr resolved to a dice formula (EFX-ROLL). */
	rolls: RollFact[];
	/** Fully-specified resource pools (id:max:recharge), expression maxes resolved. */
	resources: ResourceDef[];
	/** Every granted resource id, incl. bare `grant_resource:<id>` flags (deduped). */
	resourceIds: string[];
	/** Applied condition ids (deduped). */
	conditions: string[];
	/** RAW `blocks_concentration` marker present on some active state (Rage) — the combat layer drops
	 *  and withholds Concentration while true. */
	breaksConcentration: boolean;
	spellcastingBlocks: { source: string }[];
	/** `damage_reroll` markers (2024 Savage Attacker): the feature(s) that let you reroll a weapon's
	 *  damage dice once per turn. Carries the source NAME so the combat layer can OFFER a post-roll
	 *  reroll labelled from the feature itself — no id/string hardcoded (data-driven). Empty = no such
	 *  feature; the once-per-turn cadence + keep-higher live in the combat layer. */
	damageReroll: { source: string }[];
	/** `ignores_armor_speed_penalty` markers (2014 Dwarf): the speed armour too heavy for the wearer's
	 *  Strength would cost is not lost. The source names it in the speed's trace. */
	armorSpeedPenaltyIgnored: { source: string }[];
	/** `regain_on_initiative` auto features (Perfect Focus, Superior Inspiration): at combat start the
	 *  combat layer restores `id` up to `upTo` uses and NOTIFIES (auto-apply + toast, the maintainer's
	 *  call for these no-choice features). `source` = the feature name, for the notice. Empty = none. */
	initiativeRegain: { id: string; upTo: number; source: string }[];
	/** `on_event` hooks (2024 Champion's Heroic Rally): when `event` fires, the combat layer runs
	 *  `action` — a resolved executor verb (actions.md §2) — and NOTIFIES, labelled from `source`, the
	 *  feature's name. A hook whose L2 guard is false right now was never gathered, which is how
	 *  "if you are Bloodied" is said: `is_bloodied ? on_event:turn_start:heal:5+con_mod`. */
	/** `origin` is the carried item copy a hook rides on, which a `last_charge` hook fires for. */
	onEvent: { event: PlayEvent; action: string; source: string; origin?: string }[];
	rerolls: RollMod[];
	minDie: RollMod[];
	/** `extra_attack` statements made by the CHARACTER rather than by a weapon — a feature that
	 *  re-prices or adjusts the extra attack a property grants (2024 Two-Weapon Fighting puts the
	 *  ability modifier back on the Light property's). Read where the attack rows are built. */
	extraAttackRules: ExtraAttackRule[];
	weaponRules: WeaponRule[];
	/** The forms this character may assume (`form`), one entry per form id. */
	forms: FormRules[];
	unknown: { source: string; token: string }[];
	/** Plain-text notes returned by plugin handlers (plugins.md §4.3) — panel display only,
	 *  rendered as TEXT (PLG-SEC 3). Filled by the plugin pre-pass, empty otherwise. */
	pluginNotes: { source: string; text: string }[];
}

export const emptyFacts = (): EffectFacts => ({
	numeric: [],
	blockedBonuses: [],
	advantage: [],
	disadvantage: [],
	autoFail: [],
	autoSucceed: [],
	proficiencies: [],
	damageSensitivities: [],
	conditionImmunities: [],
	rolls: [],
	resources: [],
	resourceIds: [],
	conditions: [],
	breaksConcentration: false,
	spellcastingBlocks: [],
	damageReroll: [],
	armorSpeedPenaltyIgnored: [],
	initiativeRegain: [],
	onEvent: [],
	rerolls: [],
	minDie: [],
	extraAttackRules: [],
	weaponRules: [],
	forms: [],
	unknown: [],
	pluginNotes: [],
});

/**
 * Merge a SECOND `collectFacts` result into `base` (in place) — the plugin pre-pass path: returned
 * tokens become synthetic effects, collected separately, then merged. Arrays concatenate;
 * condition/resource ids dedupe; resource pools keep the largest max per id and, at an equal max, the
 * faster recharge — the same rule `collectFacts` itself applies within one pass.
 */
export function mergeFacts(base: EffectFacts, extra: EffectFacts): void {
	base.numeric.push(...extra.numeric);
	base.blockedBonuses.push(...extra.blockedBonuses);
	base.advantage.push(...extra.advantage);
	base.disadvantage.push(...extra.disadvantage);
	base.autoFail.push(...extra.autoFail);
	base.autoSucceed.push(...extra.autoSucceed);
	base.proficiencies.push(...extra.proficiencies);
	base.damageSensitivities.push(...extra.damageSensitivities);
	base.conditionImmunities.push(...extra.conditionImmunities);
	for (const r of extra.rolls)
		if (!base.rolls.some((b) => b.id === r.id && b.source === r.source)) base.rolls.push(r);
	base.rerolls.push(...extra.rerolls);
	base.minDie.push(...extra.minDie);
	base.extraAttackRules.push(...extra.extraAttackRules);
	base.weaponRules.push(...extra.weaponRules);
	for (const form of extra.forms) {
		const known = base.forms.find((f) => f.id === form.id);
		if (known) addFormStatement(known, form);
		else base.forms.push(form);
	}
	base.unknown.push(...extra.unknown);
	base.pluginNotes.push(...extra.pluginNotes);
	base.conditions = [...new Set([...base.conditions, ...extra.conditions])];
	base.breaksConcentration ||= extra.breaksConcentration;
	base.spellcastingBlocks.push(...extra.spellcastingBlocks);
	base.damageReroll.push(...extra.damageReroll);
	base.armorSpeedPenaltyIgnored.push(...extra.armorSpeedPenaltyIgnored);
	base.initiativeRegain.push(...extra.initiativeRegain);
	base.onEvent.push(...extra.onEvent);
	base.resourceIds = [...new Set([...base.resourceIds, ...extra.resourceIds])];
	for (const def of extra.resources) {
		const prev = base.resources.find((r) => r.id === def.id);
		if (!prev) base.resources.push(def);
		else if (resourceGrantWins(def, prev)) base.resources[base.resources.indexOf(prev)] = def;
	}
}
