/*
 * An effect token said for a player: the tag on a chip, the caption of an active effect, the groups of
 * derived ones.
 */
import { SENSE_PREFIX } from '#lib/character/derive-targets.ts';
import type { Translate } from '#lib/rules/pipeline.ts';
import { titleCase, signed } from '#lib/util/format.ts';
import {
	parseToken,
	resolveEffectValue,
	splitGuard,
	EFFECT_KIND,
} from '#lib/effects/token-parser.ts';
import type { ExprContext } from '#lib/effects/expression-evaluator.ts';
import type { EffectFacts, NumericFact } from '#lib/effects/apply.ts';
import { OP_SYMBOL } from './effect-words';
import { say, targetLabel } from './effect-words';

type ParsedEffect = ReturnType<typeof parseToken>;

/** flat_bonus delta: "+2" / "−1" / "+1d4" / "−1d6" (literal amount OR a dice string). */
function flatDelta(p: ParsedEffect): string {
	return p.amount !== undefined
		? `${p.amount < 0 ? '−' : '+'}${Math.abs(p.amount)}`
		: `${p.dice?.startsWith('-') ? '−' : '+'}${p.dice?.replace('-', '') ?? ''}`;
}

/** Per-kind tag formatter (assumes the required field is present — the caller guards on the result).
 *  Each returns undefined when its token lacks a target/plugin, falling through to the raw fallback. */
const TAG_FORMATTERS: Partial<
	Record<ParsedEffect['kind'], (p: ParsedEffect, tr?: Translate) => string | undefined>
> = {
	[EFFECT_KIND.flatBonus]: (p, tr) => p.target && `${targetLabel(p.target, tr)} ${flatDelta(p)}`,
	[EFFECT_KIND.setOverride]: (p, tr) =>
		p.target &&
		`${targetLabel(p.target, tr)} ${OP_SYMBOL[p.setMode ?? 'set']} ${p.amount ?? p.valueExpr ?? '?'}`,
	[EFFECT_KIND.setBase]: (p, tr) =>
		p.target && `${targetLabel(p.target, tr)} ${OP_SYMBOL.base} ${p.amount ?? p.valueExpr ?? '?'}`,
	[EFFECT_KIND.blockBonus]: (p, tr) => p.target && prefixed(tr, 'block', p.target),
	[EFFECT_KIND.halve]: (p, tr) =>
		p.target &&
		say(tr, 'combat.tag.halve', `${targetLabel(p.target)} ×½`, {
			target: targetLabel(p.target, tr),
		}),
	[EFFECT_KIND.double]: (p, tr) =>
		p.target &&
		say(tr, 'combat.tag.double', `${targetLabel(p.target)} ×2`, {
			target: targetLabel(p.target, tr),
		}),
	[EFFECT_KIND.damageSensitivity]: (p, tr) =>
		p.target &&
		p.sensitivity &&
		say(tr, 'combat.tag.sensitivity', `${p.sensitivity} · ${p.target}`, {
			sensitivity: say(tr, `combat.sensitivity.${p.sensitivity}`, p.sensitivity),
			target: say(tr, `damageType.${p.target}`, p.target),
		}),
	[EFFECT_KIND.advantage]: (p, tr) => p.target && prefixed(tr, 'advantage', p.target),
	[EFFECT_KIND.disadvantage]: (p, tr) => p.target && prefixed(tr, 'disadvantage', p.target),
	[EFFECT_KIND.grantProficiency]: (p, tr) =>
		p.target &&
		say(tr, 'combat.tag.proficiency', `prof · ${titleCase(p.target)}`, {
			target: targetLabel(p.target, tr),
		}),
	[EFFECT_KIND.grantRoll]: (p, tr) =>
		p.target &&
		say(tr, 'combat.tag.grantRoll', `roll · ${titleCase(p.target)}`, {
			target: targetLabel(p.target, tr),
		}),
	[EFFECT_KIND.applyCondition]: (p) => p.target && titleCase(p.target),
	[EFFECT_KIND.conditionImmunity]: (p, tr) =>
		p.target &&
		say(tr, 'combat.tag.conditionImmunity', `immune · ${titleCase(p.target)}`, {
			target: titleCase(p.target),
		}),
	[EFFECT_KIND.autoFail]: (p, tr) => p.target && prefixed(tr, 'autoFail', p.target),
	[EFFECT_KIND.autoSucceed]: (p, tr) => p.target && prefixed(tr, 'autoSucceed', p.target),
	[EFFECT_KIND.note]: (p) => p.target, // free-form display text, as authored
	// the two roll MANIPULATIONS read as what they do to a die, not as their token
	[EFFECT_KIND.reroll]: (p, tr) =>
		p.target &&
		say(tr, 'combat.tag.reroll', `reroll ≤${p.amount} · ${targetLabel(p.target)}`, {
			value: p.amount ?? 0,
			target: targetLabel(p.target, tr),
		}),
	[EFFECT_KIND.minDie]: (p, tr) =>
		p.target &&
		say(tr, 'combat.tag.minDie', `min ${p.amount} · ${targetLabel(p.target)}`, {
			value: p.amount ?? 0,
			target: targetLabel(p.target, tr),
		}),
	// the two MARKERS carry no target or value — the whole tag is the sentence
	[EFFECT_KIND.blocksConcentration]: (_p, tr) =>
		say(tr, 'combat.tag.blocksConcentration', 'blocks concentration'),
	[EFFECT_KIND.blocksSpellcasting]: (_p, tr) =>
		say(tr, 'combat.tag.blocksSpellcasting', 'blocks spellcasting'),
	[EFFECT_KIND.damageReroll]: (_p, tr) => say(tr, 'combat.tag.damageReroll', 'may reroll damage'),
	[EFFECT_KIND.ignoresArmorSpeedPenalty]: (_p, tr) =>
		say(tr, 'combat.tag.ignoresArmorSpeedPenalty', 'heavy armour does not slow'),
	[EFFECT_KIND.regainOnInitiative]: (p, tr) =>
		p.target &&
		say(tr, 'combat.tag.regainOnInitiative', `${titleCase(p.target)} +${p.amount} on initiative`, {
			value: p.amount ?? 0,
			target: titleCase(p.target),
		}),
	// an event HOOK: when it fires, and what it runs. The action keeps its own machine spelling —
	// it is a verb token, and translating half of it would read worse than showing it whole.
	[EFFECT_KIND.onEvent]: (p, tr) =>
		p.target &&
		p.action &&
		say(tr, 'combat.tag.onEvent', `on ${p.target.replace(/_/g, ' ')} · ${p.action}`, {
			event: say(tr, `combat.playEvent.${p.target}`, p.target.replace(/_/g, ' ')),
			action: p.action,
		}),
	// one sentence of a form's rules: the form it speaks of is the readable part, the sentence itself
	// is in the granting feature's own text
	[EFFECT_KIND.form]: (p, tr) =>
		p.target &&
		say(tr, 'combat.tag.form', `form · ${titleCase(p.target)}`, { target: titleCase(p.target) }),
	// a handler REFERENCE — the namespace is the readable part; args are opaque machine input
	[EFFECT_KIND.plugin]: (p, tr) =>
		p.plugin &&
		say(tr, 'combat.tag.plugin', `plugin · ${p.plugin.namespace}`, {
			namespace: p.plugin.namespace,
		}),
};

/** The tags shaped "<what> · <target>" — one key, one target label, said once. */
const PREFIX_EN: Record<string, string> = {
	block: 'block',
	advantage: 'adv',
	disadvantage: 'disadv',
	autoFail: 'auto-fail',
	autoSucceed: 'auto-succeed',
};
function prefixed(tr: Translate | undefined, kind: keyof typeof PREFIX_EN, target: string): string {
	return say(tr, `combat.tag.${kind}`, `${PREFIX_EN[kind]} · ${targetLabel(target)}`, {
		target: targetLabel(target, tr),
	});
}

/** A bounded-vocab effect token → a short readable tag for the effects panel:
 *  flat_bonus → "AC +2" / "saves +1d4"; set_override → "AC = 13"; damage_sensitivity → "resist · fire";
 *  advantage → "adv · <target>"; grant_proficiency → "prof · <target>"; apply_condition → the name;
 *  the roll manips, the two markers and `on_event` → what they do. EVERY kind but one has a formatter:
 *  grant_resource is deliberately absent — it gets its own Resources section (see groupEffects) — and
 *  the raw fallback below is for a homebrew token nothing parses, never for a kind we ship. */
export function effectTag(token: string, translate?: Translate): string {
	const p = parseToken(token);
	return TAG_FORMATTERS[p.kind]?.(p, translate) || token.replace(/[-:]/g, ' ');
}

/** Panel tag for a token, preferring the DERIVE-RESOLVED value when the token's value is an L2
 *  EXPRESSION — `effectTag` alone can only show a literal, so an expression-valued numeric renders as
 *  a bare "Damage +". Match the resolved `NumericFact` (by its guard-stripped token) and render its
 *  concrete amount ("Damage +2"). Falls back to the literal tag for everything else. */
export function effectTagResolved(
	token: string,
	facts: { numeric: NumericFact[] },
	translate?: Translate,
): string {
	const f = facts.numeric.find(
		(n) => n.token === token && (n.amount !== undefined || n.diceFormula),
	);
	return f ? numericFactTag(f, translate) : effectTag(token, translate);
}

const SET_OP = { floor: 'floor', cap: 'cap' } as const;

/**
 * What a row's effect tokens DO, as one short line — the caption of a spell that rolls no damage
 * ("AC = 15", "Fly speed ≥ 60", "adv · all saves"). Read off the tokens the row carries, so a spell
 * says what it does because its data does, in the reader's language, and a row with no tokens says
 * nothing rather than a guess.
 *
 * A value written as an expression is RESOLVED against `ctx` where one is given — Mage Armor's
 * `13+dex_mod` reads as this character's number — and a token whose value does not resolve falls
 * back to its literal tag. The guard is dropped: the caption says what the spell does, not when.
 */
export function effectsCaption(
	tokens: readonly string[],
	ctx?: ExprContext,
	translate?: Translate,
): string {
	const tags = tokens.map((raw) => {
		const { token } = splitGuard(raw);
		const p = parseToken(token);
		const numeric =
			p.kind === EFFECT_KIND.flatBonus ||
			p.kind === EFFECT_KIND.setOverride ||
			p.kind === EFFECT_KIND.setBase;
		if (!numeric || !p.target || !p.valueExpr) return effectTag(token, translate);
		const value = resolveEffectValue(p, ctx);
		if (value.amount === undefined && !value.diceFormula) return effectTag(token, translate);
		return numericFactTag(
			{
				target: p.target,
				op:
					p.kind === EFFECT_KIND.flatBonus
						? 'add'
						: p.kind === EFFECT_KIND.setBase
							? 'base'
							: p.setMode
								? SET_OP[p.setMode]
								: 'set',
				...(value.amount !== undefined ? { amount: value.amount } : {}),
				...(value.diceFormula ? { diceFormula: value.diceFormula } : {}),
			},
			translate,
		);
	});
	// a comma, not the · a tag already uses inside itself ("adv · DEX save")
	return [...new Set(tags)].join(', ');
}

/** One source's derived contributions, as short display tags (B14). */
export interface DerivedEffectGroup {
	source: string;
	tags: string[];
}

/** A short tag for a numeric fact, formatted from the FACT FIELDS (never re-parsing the token — the
 *  D7 invariant): "AC +1" / "Speed = 0" / "INT ≥ 19" / "hp_max ×½" / "attack +1d6". */
function numericFactTag(
	f: Pick<NumericFact, 'target' | 'op' | 'amount' | 'diceFormula'>,
	translate?: Translate,
): string {
	const t = targetLabel(f.target, translate);
	if (f.amount !== undefined) {
		if (f.op === 'set' || f.op === 'base') return `${t} = ${f.amount}`;
		if (f.op === 'floor') return `${t} ≥ ${f.amount}`;
		if (f.op === 'cap') return `${t} ≤ ${f.amount}`;
		if (f.op === 'mult') return `${t} ×${f.amount === 0.5 ? '½' : f.amount}`;
		return `${t} ${signed(f.amount)}`;
	}
	if (f.diceFormula) return `${t} ${f.diceFormula.startsWith('-') ? '' : '+'}${f.diceFormula}`;
	return say(translate, 'combat.tag.unresolved', `${targetLabel(f.target)} (unresolved)`, {
		target: t,
	});
}

/**
 * B14: the effects panel's read-only "from items & features" view. Reads the sheet's ONE typed-facts
 * object (D7) — NEVER re-parses raw tokens — and surfaces the content-borne NUMERIC contributions
 * (item/feature layers, so it doesn't duplicate the runtime buff/debuff rows or the conditions the
 * panel already lists), grouped by source, plus the unknown tokens (distinctly styled inert notes).
 * Advantage/defense/proficiency facts already surface on their own stats, so they stay out here.
 */
export function describeDerivedEffects(
	facts: EffectFacts,
	translate?: Translate,
): {
	groups: DerivedEffectGroup[];
	unknown: { source: string; token: string }[];
} {
	const bySource = new Map<string, string[]>();
	for (const f of facts.numeric) {
		if (f.layer !== 'item' && f.layer !== 'feature') continue;
		if (f.target.startsWith(SENSE_PREFIX)) continue;
		const cur = bySource.get(f.source);
		if (cur) cur.push(numericFactTag(f, translate));
		else bySource.set(f.source, [numericFactTag(f, translate)]);
	}
	return {
		groups: [...bySource.entries()].map(([source, tags]) => ({ source, tags })),
		unknown: facts.unknown,
	};
}
