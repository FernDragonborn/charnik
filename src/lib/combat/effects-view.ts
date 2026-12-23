/*
 * The Combat "Effects & conditions" panel view-model: turn a Computed's trace into a "why" string,
 * turn effect tokens / typed facts into short display tags, split active effects into buffs /
 * debuffs / resources, and duration math. Pure. Split out of the old combat/helpers.ts junk-drawer.
 */
import { parseToken, EFFECT_KIND, type RechargePolicy } from '#lib/effects/token-parser.ts';
import type { EffectInstance } from '#lib/character/schema.ts';
import type { SaidText } from '#lib/util/say.ts';
import { RECHARGE_ALL } from '#lib/rules/recharge.ts';

/** A runtime effect instance — the character-schema type, re-exported for the combat views. */
export type { EffectInstance } from '#lib/character/schema.ts';

/** The display text of a `note:` token (a rules effect shown but NOT auto-applied — attacks against
 *  you, auto-crit, sense/relational), or null for any other token. Lets the panel style notes apart
 *  from the mechanical tags so it's clear the engine isn't computing them. */
export function noteText(token: string): string | null {
	const p = parseToken(token);
	return p.kind === EFFECT_KIND.note && p.target ? p.target : null;
}

/** The condition id an effect applies (its `apply_condition:<id>` token), or null — so the combat
 *  panel can surface a condition's rules text (the "attacks against you" / concealed parts that no
 *  stat token carries). First applied condition wins (an effect usually applies at most one). */
export function conditionIdOf(e: Pick<EffectInstance, 'effects'>): string | null {
	for (const token of e.effects) {
		const p = parseToken(token);
		if (p.kind === EFFECT_KIND.applyCondition && p.target) return p.target;
	}
	return null;
}

/** A grant_resource effect, resolved for the Resources section (name + charges + recharge). */
export interface ResourceView {
	iid: string;
	name: string;
	id: string;
	max: number;
	recharge: RechargePolicy;
}

/** If an effect grants a fully-specified resource pool, resolve it — else null. The effect's Resources
 *  section membership is decided by this (grant_resource ⇒ Resources, not Buffs/Debuffs). */
export function parseResourceEffect(eff: EffectInstance): ResourceView | null {
	for (const tok of eff.effects) {
		const p = parseToken(tok);
		// runtime effects carry a LITERAL max (user-entered via the "+" form); an expression max
		// (`class_level.monk`) needs a derive ctx to resolve and is handled there, not in this panel.
		if (p.kind === EFFECT_KIND.grantResource && p.resource && p.resource.max !== undefined)
			return {
				iid: eff.iid,
				name: eff.label,
				id: p.resource.id,
				max: p.resource.max,
				recharge: p.resource.recharge,
			};
	}
	return null;
}

/** Split active effects into the three panel sections. Resource-granting effects go to Resources
 *  (they recharge on rests, not rounds); the rest split by their positive flag. */
export function groupEffects(effects: EffectInstance[]): {
	buffs: EffectInstance[];
	debuffs: EffectInstance[];
	resources: ResourceView[];
} {
	const buffs: EffectInstance[] = [];
	const debuffs: EffectInstance[] = [];
	const resources: ResourceView[] = [];
	for (const eff of effects) {
		const res = parseResourceEffect(eff);
		if (res) resources.push(res);
		else if (eff.positive) buffs.push(eff);
		else debuffs.push(eff);
	}
	return { buffs, debuffs, resources };
}

/** What a recharge chip SAYS: the boundary, plus the amount when it is not the whole pool. One key
 *  per shape rather than a composed sentence — "(+1d6+1)" is a parenthetical a translator has to be
 *  able to move, and a partial refill reads differently in different languages. The amount is dice
 *  NOTATION or a number, so it passes through untranslated. */
export const rechargeLabel = (policy: RechargePolicy): SaidText =>
	policy.amount === RECHARGE_ALL
		? { key: `combat.recharge.${policy.trigger}` }
		: { key: `combat.recharge.${policy.trigger}Amount`, values: { amount: policy.amount } };
