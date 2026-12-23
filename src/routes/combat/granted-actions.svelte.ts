/*
 * What a feature gives the player to press: a named roll (Sneak Attack, a Bardic Inspiration die) and
 * the ways to spend a resource (Ki on a Flurry of Blows).
 */
import { ROLL_LIMIT, type RollLimit } from '#lib/effects/token-words.ts';
import { openDiceTray } from '#lib/dice/tray.svelte.ts';
import { spendableLeft } from '#lib/play/resources.ts';
import type { CombatVM } from './combat-view-model.svelte';

/** What this needs of the view-model around it, picked off the class so the two cannot drift apart. */
export type GrantedActionsHost = Pick<CombatVM, 'character' | 'economy' | 'notify' | 'sheet'>;

export class GrantedActions {
	constructor(private host: () => GrantedActionsHost) {}

	/** EFX-ROLL: feature-granted named rollables (Sneak Attack, Bardic Inspiration die) — the derive
	 *  already resolved each expr to a dice formula against this character's levels. */
	featureRolls = $derived.by(() => this.host().sheet?.facts.rolls ?? []);
	/** Roll a feature rollable through the tray seam (registered above → opens the rich tray). */
	rollFeature = (r: { id: string; label: string; formula: string; limit?: RollLimit }) => {
		if (r.limit === ROLL_LIMIT.turn && this.host().economy.isRollUsed(r.id)) {
			this.host().notify({
				text: { key: 'combat.notice.notAvailable', values: { name: r.label } },
			});
			return;
		}
		openDiceTray({ label: r.label, formula: r.formula });
	};

	/** Piece 3: spend-options on granted resources (Ki → Flurry of Blows…), shown in the actions
	 *  block with a cost chip. `left` is the pool remaining so the UI can disable an unaffordable one. */
	resourceOptions = $derived.by(() => {
		const { character, sheet } = this.host();
		return (sheet?.resourceOptions ?? []).map((o) => ({
			...o,
			left:
				character && sheet
					? spendableLeft(character, sheet, {
							resource: o.resourceId,
							...(o.stack ? { stack: o.stack } : {}),
						})
					: 0,
		}));
	});
}
