/*
 * The resource pools a `grant_resource` token gives: how many, what each is called, and whose it is when
 * an item carries it.
 */
import { titleCase } from '../util/format';
import { evalExpression, type ExprContext } from './expression-evaluator';
import {
	MAX_RESOURCE_MAX,
	RESOURCE_SPELL_CHOICE,
	type ActiveEffect,
	type ParsedEffect,
} from './token-parser';
import { itemPoolKey, resourcesForChoices, type ResourceDef } from './facts';

type GrantedResource = NonNullable<ParsedEffect['resource']>;

/** The stated maximum: a literal, or an expression (`class_level.monk`). One that cannot be read leaves
 *  the count unknown, which is reported, since a pool drawn with no pips would only be noise. */
function maxOf(
	resource: GrantedResource,
	ctx: ExprContext | undefined,
	unreadable: (detail: string) => void,
): number | undefined {
	if (resource.max !== undefined) return resource.max;
	if (!resource.maxExpr) return undefined;
	const read = ctx
		? evalExpression(resource.maxExpr, ctx)
		: ({ ok: false, error: 'expression needs a context' } as const);
	if (read.ok && read.value.type === 'number') return Math.floor(read.value.value);
	unreadable(read.ok ? 'the max expression is not a number' : read.error);
	return undefined;
}

/** A pool an item grants is that item's own, called what the item is, which its id only spells. */
const ownedBy = (eff: ActiveEffect, pool: ResourceDef): ResourceDef =>
	eff.origin === undefined
		? pool
		: {
				...pool,
				id: itemPoolKey(pool.id, eff.origin),
				pool: pool.id,
				name: eff.source,
				origin: eff.origin,
			};

export function grantedPools(
	resource: ParsedEffect['resource'],
	eff: ActiveEffect,
	ctx: ExprContext | undefined,
	unreadable: (detail: string) => void,
): ResourceDef[] {
	if (!resource) return [];
	const max = maxOf(resource, ctx, unreadable);
	// zero or less (a shared pack's `class_level.monk` on a non-monk, a step() below its first
	// threshold): the pool is absent, and nothing is wrong
	if (max === undefined || max <= 0) return [];
	const pool: ResourceDef = {
		id: resource.id,
		// an unlimited pool (Rage at barbarian 20) passes the cap: the cap bounds how many pips are
		// drawn, and ∞ draws none
		max: max === Infinity ? Infinity : Math.min(max, MAX_RESOURCE_MAX),
		recharge: resource.recharge,
		name: titleCase(resource.id),
		source: eff.source,
		...(resource.spell ? { spell: resource.spell } : {}),
	};
	const pools =
		pool.spell === RESOURCE_SPELL_CHOICE
			? resourcesForChoices(pool, eff.resourceChoices ?? [])
			: [pool];
	return pools.map((each) => ownedBy(eff, each));
}
