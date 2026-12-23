/*
 * The effect FOLD seam: `applyEffects` is the one place the typed facts `collect-facts.ts` makes of
 * the resolved effect list fold onto a core `Computed` (numeric → contribution, the rest → notes),
 * preserving the on/off invariant.
 * Every consumer (stat folds, roll path, action economy, panels) reads `EffectFacts`, never a
 * re-scan of raw tokens. The one resolve stage that produces the effect list lives in
 * dependency-graph.ts (`resolveActiveEffects`, in dependency order).
 */
import { computed, NOTE_KEY, type Computed, type Contribution, type Note } from '../rules/pipeline';
import type { ActiveEffect, EffectCtx } from './token-parser';
import { matchesTarget } from './facts';
import type { EffectFacts, NumericFact, FactRef } from './facts';
import { collectFacts } from './collect-facts';

// re-export the public facts contract so `#lib/effects/apply.ts` import sites are unchanged
export { matchesTarget };
export type { EffectFacts, NumericFact, TargetCheck, ResourceDef } from './facts';

/**
 * The seam: compose effects onto a core-computed stat for `targetKey`. Returns a new
 * `Computed` with the matching numeric contributions folded in and non-numeric effects as
 * notes. With no effects, the value/trace are unchanged (the on/off invariant).
 *
 * Preferred input is the derive's ONE `EffectFacts` (built once via `collectFacts` — D7); a raw
 * `ActiveEffect[]` is also accepted (tests / one-off folds) and converted on the spot.
 */
/** The accumulator a single `applyEffects` fold writes into: the target being folded + the growing
 *  trace and note lists. Bundled so the fold helpers stay within the param budget. */
interface FoldCtx {
	targetKey: string;
	contribs: Contribution[];
	notes: Note[];
}

/** Fold one target-matched numeric fact into the trace (or a degrade note): honors the A9 bonus-block
 *  (effect-borne POSITIVE adds/dice dropped with a note, penalties kept), D12 layering (the fact's own
 *  layer, sets no longer forced to `override`), and the dice/error degrade-to-note paths. */
function foldNumericFact(f: NumericFact, block: FactRef | undefined, acc: FoldCtx): void {
	const { targetKey, contribs, notes } = acc;
	if (f.amount !== undefined) {
		if (block && f.op === 'add' && f.amount > 0)
			notes.push({
				text: `${block.source}: +${f.amount} to ${targetKey} blocked (${f.source})`,
				key: NOTE_KEY.bonusBlocked,
				params: { blocker: block.source, amount: f.amount, target: targetKey, source: f.source },
			});
		else
			contribs.push({
				source: f.source,
				layer: f.layer,
				op: f.op,
				amount: f.amount,
				note: f.token,
				...(f.origin !== undefined ? { origin: f.origin } : {}),
			});
		return;
	}
	if (f.diceFormula) {
		const d = f.diceFormula;
		if (block && !d.startsWith('-'))
			notes.push({
				text: `${block.source}: +${d} to ${targetKey} blocked (${f.source})`,
				key: NOTE_KEY.bonusBlocked,
				params: { blocker: block.source, amount: d, target: targetKey, source: f.source },
			});
		// `amount` param carries its own sign — a positive dice bonus reads "+1d4", a penalty "-1d4"
		else
			notes.push({
				text: `${f.source}: ${d.startsWith('-') ? d : `+${d}`} to ${targetKey}`,
				key: NOTE_KEY.diceBonus,
				params: { source: f.source, amount: d.startsWith('-') ? d : `+${d}`, target: targetKey },
			});
		return;
	}
	if (f.error)
		notes.push({
			text: `${f.source}: unresolved "${f.token}" (${f.error})`,
			key: NOTE_KEY.unresolved,
			params: { source: f.source, token: f.token, error: f.error },
		});
}

/** Push a `<source>: <label> on <target>` note for each target-matched fact (adv/dis/auto-fail/-succeed
 *  all share this shape). */
function pushFlagNotes(list: FactRef[], label: string, key: string, acc: FoldCtx): void {
	for (const a of list)
		// a QUALIFIED flag is not true of this stat — "advantage on saves against spells" is not
		// advantage on your Strength save, and a note saying so on every save would be a lie in the
		// one place the sheet promises to explain itself
		if (!a.scope && matchesTarget(a.target, acc.targetKey))
			acc.notes.push({
				text: `${a.source}: ${label} on ${acc.targetKey}`,
				key,
				params: { source: a.source, target: acc.targetKey },
			});
}

export function applyEffects(
	targetKey: string,
	base: Computed,
	effects: ActiveEffect[] | EffectFacts,
	ctx?: EffectCtx,
): Computed {
	const facts = Array.isArray(effects) ? collectFacts(effects, ctx) : effects;
	const acc: FoldCtx = { targetKey, contribs: [...base.trace], notes: [...(base.notes ?? [])] };
	// A9 speed-bonus block: while a block_bonus matches this target, effect-borne POSITIVE bonuses
	// are dropped (RAW). Negative adds (penalties) survive; the BASE trace is never touched.
	const block = facts.blockedBonuses.find((b) => matchesTarget(b.target, targetKey));
	// A QUALIFIED fact is not about this stat, it is about this stat IN A CASE: "+2 AC against ranged
	// attacks" is not +2 AC, and folding it here would be a wrong number wearing the right label. The
	// sheet states those separately (`deriveQualifiedDefenses`), so they are skipped rather than lost.
	for (const f of facts.numeric)
		if (!f.scope && matchesTarget(f.target, targetKey)) foldNumericFact(f, block, acc);
	pushFlagNotes(facts.advantage, 'advantage', NOTE_KEY.advantage, acc);
	pushFlagNotes(facts.disadvantage, 'disadvantage', NOTE_KEY.disadvantage, acc);
	pushFlagNotes(facts.autoFail, 'auto-fail', NOTE_KEY.autoFail, acc);
	pushFlagNotes(facts.autoSucceed, 'auto-succeed', NOTE_KEY.autoSucceed, acc);
	// BUG-3: re-fold under the base's OWN clamp — a clamped base (speed `{min:0}`, maxHp `{min:1}`)
	// must keep its floor even when zero effects fold, or the on/off/deleted invariant breaks.
	return computed(acc.contribs, base.clamp, acc.notes.length ? acc.notes : undefined);
}
