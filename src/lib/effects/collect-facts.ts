/*
 * One pass over the resolved effect list into the typed facts the derive folds and the panels read.
 */
import { ISSUE_KEY, grantsExtraAttack } from './token-parser';
import { collectFormStatement } from './form-statements';
import { titleCase } from '../util/format';
import { grantedPools } from './granted-pools';
import {
	parseToken,
	resolveEffectValue,
	ctxOf,
	EFFECT_KIND,
	type ActiveEffect,
	type EffectCtx,
	type EffectIssue,
	type ParsedEffect,
	isPlayEvent,
} from './token-parser';
import { resolveActionFormula } from './action-token';
import { emptyFacts, resourceGrantWins } from './facts';
import type {
	EffectFacts,
	NumericFact,
	FactRef,
	RollMod,
	TargetValidator,
	ResourceDef,
} from './facts';

/**
 * Builds the typed-facts object (D7) in ONE pass over the resolved effect list. State (the facts +
 * the dedup pools/sets) lives in fields so each effect KIND is a small handler — was one
 * complexity-76 for/for/switch. Numeric values (incl. L2 expressions) resolve HERE, once — a
 * resolution failure becomes an `error` fact + an `issues` entry (SPEC10), never a silent drop.
 */
class FactsCollector {
	private readonly facts = emptyFacts();
	private readonly pools = new Map<string, ResourceDef>();
	private readonly resourceIds = new Set<string>();
	private readonly conditions = new Set<string>();

	constructor(
		private readonly ctx?: EffectCtx,
		private readonly issues?: EffectIssue[],
		private readonly isTargetSupported?: TargetValidator,
	) {}

	collect(effects: ActiveEffect[]): EffectFacts {
		for (const eff of effects)
			for (const token of eff.tokens) this.collectToken(parseToken(token), eff, token);
		this.facts.resources = [...this.pools.values()];
		this.facts.resourceIds = [...this.resourceIds];
		this.facts.conditions = [...this.conditions];
		return this.facts;
	}

	private collectToken(p: ParsedEffect, eff: ActiveEffect, token: string): void {
		if (this.collectStatFact(p, eff, token)) return;
		if (this.collectRollFact(p, eff, token)) return;
		this.collectOtherFact(p, eff, token);
	}

	// B13 exhaustiveness: a KNOWN kind whose target no consumer reads would fold onto nothing and
	// vanish silently (`flat_bonus:armorclass+1`). The derive that owns the consumers passes a
	// validator over the CLOSED-vocab targets; an unsupported one is kept inert AND surfaced as an
	// issue (content-health) instead of dropped. Returns true = the token was rejected + reported.
	private rejectTarget(kind: string, target: string, source: string, token: string): boolean {
		if (!this.isTargetSupported) return false;
		const check = this.isTargetSupported(kind, target);
		if (check.supported) return false;
		this.issues?.push({
			source,
			token,
			key: check.options ? ISSUE_KEY.unknownTargetSuggested : ISSUE_KEY.unknownTarget,
			values: { target, ...(check.options ? { options: { options: check.options } } : {}) },
			detail: `${kind}: unknown target "${target}"`,
		});
		return true;
	}

	/** flat_bonus / set_override (→ numeric) + block_bonus + halve / double — the numeric-fold + bonus-block
	 *  kinds. Returns true iff `p.kind` was one of them. */
	private collectStatFact(p: ParsedEffect, eff: ActiveEffect, token: string): boolean {
		switch (p.kind) {
			case EFFECT_KIND.flatBonus:
			case EFFECT_KIND.setOverride:
			case EFFECT_KIND.setBase:
				this.pushNumeric(p, eff, token);
				return true;
			case EFFECT_KIND.blockBonus:
				if (p.target && !this.rejectTarget(p.kind, p.target.trim(), eff.source, token))
					this.facts.blockedBonuses.push({ target: p.target.trim(), source: eff.source });
				return true;
			case EFFECT_KIND.halve:
			case EFFECT_KIND.double:
				// G4: ×½ or ×2 on the finished value, through the pipeline's `mult` op (`fold`)
				if (p.target && !this.rejectTarget(p.kind, p.target.trim(), eff.source, token))
					this.facts.numeric.push({
						target: p.target.trim(),
						op: 'mult',
						amount: p.kind === EFFECT_KIND.double ? 2 : 0.5,
						layer: eff.layer,
						source: eff.source,
						token,
					});
				return true;
			default:
				return false;
		}
	}

	private pushNumeric(p: ParsedEffect, eff: ActiveEffect, token: string): void {
		if (!p.target || this.rejectTarget(p.kind, p.target, eff.source, token)) return;
		// a flat bonus always adds; a set_base is a base; a set_override's mode slot names the bound it
		// is (plain set if none)
		const op: NumericFact['op'] =
			p.kind === EFFECT_KIND.flatBonus
				? 'add'
				: p.kind === EFFECT_KIND.setBase
					? 'base'
					: (p.setMode ?? 'set');
		const v = resolveEffectValue(p, ctxOf(this.ctx, eff));
		const fact: NumericFact = { target: p.target, op, layer: eff.layer, source: eff.source, token };
		if (eff.origin !== undefined) fact.origin = eff.origin;
		if (p.scope) fact.scope = p.scope; // §A: scoped per-weapon in computeAttacks
		if (v.amount !== undefined) fact.amount = v.amount;
		else if (v.diceFormula && op === 'add') fact.diceFormula = v.diceFormula;
		else if (v.diceFormula) fact.error = 'an override cannot be a dice value';
		else fact.error = v.error ?? 'no value';
		this.facts.numeric.push(fact);
	}

	/** advantage / disadvantage / auto_fail / auto_succeed (→ FactRef) + reroll / min_die (→ RollMod)
	 *  — the roll-matched flag kinds. Returns true iff `p.kind` was one of them. */
	private collectRollFact(p: ParsedEffect, eff: ActiveEffect, token: string): boolean {
		switch (p.kind) {
			case EFFECT_KIND.advantage:
				return this.pushFlag(this.facts.advantage, p, eff, token);
			case EFFECT_KIND.disadvantage:
				return this.pushFlag(this.facts.disadvantage, p, eff, token);
			case EFFECT_KIND.autoFail:
				return this.pushFlag(this.facts.autoFail, p, eff, token);
			case EFFECT_KIND.autoSucceed:
				return this.pushFlag(this.facts.autoSucceed, p, eff, token);
			case EFFECT_KIND.reroll:
				return this.pushDieMod(this.facts.rerolls, p, eff, token);
			case EFFECT_KIND.minDie:
				return this.pushDieMod(this.facts.minDie, p, eff, token);
			default:
				return false;
		}
	}
	private pushFlag(list: FactRef[], p: ParsedEffect, eff: ActiveEffect, token: string): boolean {
		if (p.target && !this.rejectTarget(p.kind, p.target, eff.source, token))
			list.push({ target: p.target, source: eff.source, ...(p.scope ? { scope: p.scope } : {}) });
		return true;
	}
	private pushDieMod(list: RollMod[], p: ParsedEffect, eff: ActiveEffect, token: string): boolean {
		if (
			p.target &&
			p.amount !== undefined &&
			!this.rejectTarget(p.kind, p.target, eff.source, token)
		)
			list.push({
				target: p.target,
				value: p.amount,
				...(p.scope ? { scope: p.scope } : {}), // §B per-weapon scope (GWF)
			});
		return true;
	}

	/** The kinds that say what is TRUE of the character rather than moving a number:
	 *  grant_proficiency / grant_roll / damage_sensitivity / apply_condition / condition_immunity.
	 *  Everything else falls through to `collectMarkerFact`. */
	private collectOtherFact(p: ParsedEffect, eff: ActiveEffect, token: string): void {
		switch (p.kind) {
			case EFFECT_KIND.grantProficiency:
				if (p.target && !this.rejectTarget(p.kind, p.target.trim(), eff.source, token))
					this.facts.proficiencies.push({
						target: p.target.trim(),
						level: p.proficiency ?? 'proficient',
						...(p.profRounding ? { rounding: p.profRounding } : {}),
						source: eff.source,
					});
				break;
			case EFFECT_KIND.grantRoll:
				this.pushRoll(p, eff, token);
				break;
			case EFFECT_KIND.damageSensitivity:
				if (p.target && p.sensitivity)
					this.facts.damageSensitivities.push({
						bucket: p.sensitivity,
						type: p.target.trim(),
						source: eff.source,
					});
				break;
			case EFFECT_KIND.applyCondition:
				if (p.target) this.conditions.add(p.target.trim());
				break;
			case EFFECT_KIND.conditionImmunity:
				if (p.target)
					this.facts.conditionImmunities.push({ id: p.target.trim(), source: eff.source });
				break;
			default:
				this.collectMarkerFact(p, eff, token);
		}
	}

	/** The markers and hooks: a flag the combat layer reads (`blocks_concentration`,
	 *  `damage_reroll`), an event or resource it runs, and the token nothing recognised. */
	private collectMarkerFact(p: ParsedEffect, eff: ActiveEffect, token: string): void {
		switch (p.kind) {
			case EFFECT_KIND.blocksConcentration:
				this.facts.breaksConcentration = true;
				break;
			case EFFECT_KIND.blocksSpellcasting:
				this.facts.spellcastingBlocks.push({ source: eff.source });
				break;
			case EFFECT_KIND.damageReroll:
				// carry the feature's name so the combat layer can label the offered reroll from data
				this.facts.damageReroll.push({ source: eff.source });
				break;
			case EFFECT_KIND.ignoresArmorSpeedPenalty:
				this.facts.armorSpeedPenaltyIgnored.push({ source: eff.source });
				break;
			case EFFECT_KIND.regainOnInitiative:
				// auto-regain-at-initiative: id (target) + the floor to top up to (amount); the combat layer
				// applies it on entering combat + notifies, labelled from the feature's name
				if (p.target && p.amount !== undefined)
					this.facts.initiativeRegain.push({
						id: p.target.trim(),
						upTo: p.amount,
						source: eff.source,
					});
				break;
			case EFFECT_KIND.onEvent:
				this.pushEventHook(p, eff);
				break;
			case EFFECT_KIND.grantResource:
				this.pushResource(p, eff, token);
				break;
			case EFFECT_KIND.form:
				collectFormStatement(this.facts.forms, p, {
					source: eff.source,
					ctx: ctxOf(this.ctx, eff),
					unreadable: (detail) =>
						this.issues?.push({
							source: eff.source,
							token,
							key: ISSUE_KEY.unreadableFormValue,
							detail,
						}),
				});
				break;
			case EFFECT_KIND.plugin:
				// resolved by the derive PRE-PASS (`expandPluginEffects`), not here — the pre-pass reports
				// every plugin token itself, so counting it as unknown too would double the panel entry.
				break;
			case EFFECT_KIND.weaponRule:
				this.pushWeaponRule(p, eff);
				break;
			case EFFECT_KIND.extraAttack:
				// a statement that only re-prices or adjusts an attack a weapon grants is the character's
				// to make; one that GRANTS it needs a weapon, and falls through with the stated numbers
				if (p.target && p.extraAttack && !grantsExtraAttack(p.extraAttack)) {
					this.facts.extraAttackRules.push({
						property: p.target,
						words: p.extraAttack,
						source: eff.source,
						...(p.scope ? { scope: p.scope } : {}),
					});
					break;
				}
			// eslint-disable-next-line no-fallthrough -- a grant with no weapon, like a number with no attack
			case EFFECT_KIND.grantValue:
			// a stated number belongs to an attack and is read there; one that reaches the SHEET's
			// facts has nowhere to be said, so it is shown as the text it is rather than vanishing
			// eslint-disable-next-line no-fallthrough -- the same visible fate as an unknown token
			case 'unknown':
				this.facts.unknown.push({ source: eff.source, token });
				break;
		}
	}

	private pushWeaponRule(p: ParsedEffect, eff: ActiveEffect): void {
		if (!p.weaponRule || !p.scope) return;
		const { word, value } = p.weaponRule;
		this.facts.weaponRules.push({
			word,
			scope: p.scope,
			source: eff.source,
			...(value ? { value } : {}),
		});
	}

	/** An event hook: the event (target) + the executor verb to run when it fires, its L2 resolved
	 *  here exactly as a resource-option's action is, so the combat layer only runs what it is handed. */
	private pushEventHook(p: ParsedEffect, eff: ActiveEffect): void {
		if (!p.target || !p.action || !isPlayEvent(p.target)) return;
		this.facts.onEvent.push({
			event: p.target,
			action: resolveActionFormula(p.action, ctxOf(this.ctx, eff), eff.source, this.issues),
			source: eff.source,
			...(eff.origin !== undefined ? { origin: eff.origin } : {}),
		});
	}

	private pushRoll(p: ParsedEffect, eff: ActiveEffect, token: string): void {
		// resolve the expr to a dice formula (or a flat number = a constant roll) for a rollable chip;
		// dedupe by (id, source) like A11. An unresolvable expr → an issue (SPEC10), skipped.
		if (!p.target || !p.valueExpr) return;
		const rv = resolveEffectValue(p, ctxOf(this.ctx, eff));
		const formula = rv.diceFormula ?? (rv.amount !== undefined ? String(rv.amount) : undefined);
		if (formula === undefined) {
			this.issues?.push({
				source: eff.source,
				token,
				key: ISSUE_KEY.unrollableValue,
				detail: rv.error ?? 'the value expression resolved to nothing',
			});
			return;
		}
		if (!this.facts.rolls.some((r) => r.id === p.target && r.source === eff.source))
			this.facts.rolls.push({
				id: p.target,
				source: eff.source,
				label: titleCase(p.target),
				formula,
				...(p.rollLimit ? { limit: p.rollLimit } : {}),
			});
	}

	private pushResource(p: ParsedEffect, eff: ActiveEffect, token: string): void {
		if (!p.target) return;
		// the id registers even where the pool is absent, so `resource.<id>` reads 0 there
		this.resourceIds.add(p.target);
		const unreadable = (detail: string) =>
			this.issues?.push({
				source: eff.source,
				token,
				key: ISSUE_KEY.unreadableResourceMax,
				detail,
			});
		for (const pool of grantedPools(p.resource, eff, ctxOf(this.ctx, eff), unreadable))
			if (resourceGrantWins(pool, this.pools.get(pool.id))) this.pools.set(pool.id, pool);
	}
}

/**
 * One pass over the RESOLVED effect list → the typed-facts object (D7). Numeric values (incl. L2
 * expressions) are resolved HERE, once — resolution failures become `error` facts + `issues`
 * entries (SPEC10), never silent drops. Resource pools follow the largest-max-wins rule; condition
 * and resource ids are deduped (the same condition arriving twice applies once — AUDIT A11).
 */
export function collectFacts(
	effects: ActiveEffect[],
	ctx?: EffectCtx,
	issues?: EffectIssue[],
	isTargetSupported?: TargetValidator,
): EffectFacts {
	return new FactsCollector(ctx, issues, isTargetSupported).collect(effects);
}
