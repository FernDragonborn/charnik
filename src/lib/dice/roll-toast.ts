/*
 * The roll-toast view model + the ONE way to toast a completed roll. Every roll site (combat's
 * pushRoll, the RollButton, the no-tray fallback) went through its own `toast(string)` template, so
 * the same roll rendered three different ways. They now all call `toastRoll`, which hands the model
 * built here to the toast gate (`#lib/toast/toast`) — the roll's card, joined by whatever else the
 * same action says.
 *
 * The shape is the final toast design (design-preview/toast-update): the card shrinks to its
 * content, one grid row per ATTACK, and the damage half of the row only exists when something was
 * damaged. A plain check is that same row minus the damage half. Pure — the component just renders.
 */
import {
	droppedD20s,
	keptD20,
	naturalOf,
	type AdvantageMode,
	type FlatPart,
	type RolledDie,
	type Rolled,
} from '#lib/rules/dice.ts';
import {
	AMENDMENT_KIND,
	damageTotal,
	type AutoOutcome,
	type RollAmendment,
	type RollLogEntry,
	type TypedRoll,
} from '#lib/combat/roll.ts';
import { toastRollCard } from '#lib/toast/toast.ts';
import { say, type SaidValue } from '#lib/util/say.ts';
import type { LogKind } from '#lib/character/log-kind.ts';
import { translator, type Translate } from '#lib/i18n/index.ts';

/** One damage type inside an attack: its glyph key, the dice it rolled (a crit's doubled dice ride
 *  ONE pill, divided), the flat mod folded in, and what the part came to. */
export interface RollToastDamage {
	/** Damage-type key ("fire") → glyph. "" when the content row carried no type. */
	type: string;
	chips: RolledDie[];
	mod: number;
	/** What `mod` was made of, when the roll recorded it — the modifier's hover says which effect
	 *  each part came from. Absent when nothing named a source. */
	modParts?: FlatPart[];
	total: number;
}

/** One attack line: the d20 that decided it plus the damage it rolled. A plain check/save is the
 *  same line with an empty `damage` — the toast then simply has no damage half. */
export interface RollToastAttack {
	chips: RolledDie[];
	/** The adv/disadv d20 that lost — shown struck through next to the kept one. */
	dropped?: number;
	/** How the pair was read — the one thing about a roll you can't read off the numbers (two 12s look
	 *  identical either way). Shown as the green/red cue in the d20 itself, and on a toast also as the
	 *  colour of the card edge. Absent when no pair decided the roll; the roll's own
	 *  `ADVANTAGE_MODE.neither` is not a state to report. */
	advantageMode?: AdvantageMode;
	mod: number;
	/** See `RollToastDamage.modParts`. */
	modParts?: FlatPart[];
	/** What the to-hit (or, with no damage, the roll itself) came to. */
	subtotal: number;
	/** The natural face of the d20. `critThreshold` and above tints the line gold, 1 calls it a miss.
	 *  Deliberately NOT called a crit: the same 20 is a crit on an attack and just a 20 on a check, and
	 *  the toast doesn't know which (play-tracker surfaces, never rules). */
	natural?: number;
	/** The lowest face that was as good as a 20 on THIS roll — a Champion's 19. Absent means the RAW 20,
	 *  which is every roll that is not an attack and every attack by anyone else. Carried rather than
	 *  looked up, so a log line re-read next level still says what was true when it was thrown. */
	critThreshold?: number;
	damage: RollToastDamage[];
	/** What the roll's own record says about it — the player's words, an upcast, a fragment the
	 *  formula could not read — and, apart from it, what was changed after it landed. The log says the
	 *  second beside the dice it changed; every other surface reads both as the model's `note`. */
	said?: string;
	amended?: string;
	/** This line's damage sum — shown per line only when several attacks share the toast. */
	damageTotal: number;
}

/** How a roll is presented. An open named enum, not a boolean: the two cases differ in CONTENT as
 *  well as shape — `strip` folds a pool into a count, shows a damage part's total instead of its
 *  dice, summarises a volley and moves the note to a tooltip — so "true" would be carrying policy
 *  under a name that only describes layout, and a third presentation would have nowhere to go
 *  (AGENTS.md ▸ Taste (open enums, never booleans)). Compare via the named members, never bare strings. */
export const ROLL_LAYOUT = {
	/** The full card: every die, captions, a row per attack. The toast and the dice tray. */
	card: 'card',
	/** One line of an already-crowded screen: bounded content, no captions. The Playbar. */
	strip: 'strip',
	/** The phone's last roll: a strip, except that a volley is a box per attack — its to-hit large,
	 *  its damage with the parts by type (`work/play-layout.md` ▸ MULTI-ATTACK-RESULT, 46B). */
	boxes: 'boxes',
	/** The log's row: attacks as a line or a grid of their answers, the dice behind a press
	 *  (`AttackLog`); anything that dealt no damage, the card. */
	log: 'log',
} as const;
export type RollLayout = (typeof ROLL_LAYOUT)[keyof typeof ROLL_LAYOUT];

export interface RollToastModel {
	label: string;
	/** The catalog key for `label`, when the roll had one. Translated by `RollRow` — this module has
	 *  no locale and must not acquire one (docs/internals/ui.md ▸ Strings live in the catalogs). */
	labelKey?: string;
	/** ICU values for `labelKey`. */
	labelValues?: Record<string, SaidValue>;
	/** A condition decided this one instead of the die — `RollRow` says so beside the name. */
	outcome?: AutoOutcome;
	attacks: RollToastAttack[];
	/** True once anything was damaged: the damage column and the per-type footer hang off this. */
	damaging: boolean;
	/** True when a d20 (or at least a modifier) decided something — i.e. there IS a to-hit half.
	 *  A Fireball has damage and no test: the target saves, not you. Without this the card would draw
	 *  an empty "to hit" column reading 0, which is the unfinished-card look the spec rejects. */
	tested: boolean;
	/** Damage summed per type across the attacks — the footer of a multi-attack toast. */
	byType: { type: string; total: number }[];
	/** The big number on the right: total damage when there is any, else the roll total. */
	total: number;
	note?: string;
	/** The line's kind, when it is not a roll — what `RollRow` dresses a note by: an upcast's arrow
	 *  belongs to a roll's provenance, not to a notice's explanation. */
	kind?: LogKind;
}

/**
 * Amendments → the words under the card. THE one place a roll's amendment becomes a sentence, which
 * is the whole reason the record keeps facts instead: prose written into `log.jsonl` cannot be
 * localised afterwards, and a sentence composed there had to be matched back out with a regex.
 *
 * The dice are read from the ROLL rather than from the amendment: `keptD20`/`droppedD20s` derive
 * from the pair actually recorded, so the sentence cannot disagree with the numbers beside it.
 */
export function describeAmendments(
	roll: Rolled,
	amendments: RollAmendment[] | undefined,
	t: Translate,
): string[] {
	return (amendments ?? []).map((a) => {
		if (a.kind === AMENDMENT_KIND.advantage)
			return t('roller.amendment.advantage', {
				values: {
					mode: a.to,
					kept: keptD20(roll)?.value ?? 0,
					dropped: droppedD20s(roll)[0]?.value ?? 0,
				},
			});
		// the d20 reroll says which die REPLACED which, not which was better: the new one stands
		// whatever it shows, and a line reading "kept 4" after a 17 is the point of the rule
		if (a.kind === AMENDMENT_KIND.d20Reroll)
			return t('roller.amendment.d20Reroll', {
				values: { source: say(a.source, t), was: a.from, now: a.to },
			});
		return t('roller.amendment.damageReroll', {
			values: { source: say(a.source, t), kept: a.to, other: a.from },
		});
	});
}

/** A pool folded into counts for a one-line strip: `8d6`, and the d20 left out, since the strip
 *  draws it as its own die. Counted per sign — a Bless d4 beside a Bane d4 is `1d4 − 1d4`, never
 *  `2d4`. */
export function foldDice(chips: readonly RolledDie[]): string {
	const counts = new Map<string, { sides: number; sign: 1 | -1; n: number }>();
	for (const c of chips) {
		if (c.sides === 20) continue;
		const key = `${c.sign}d${c.sides}`;
		const held = counts.get(key) ?? { sides: c.sides, sign: c.sign, n: 0 };
		counts.set(key, { ...held, n: held.n + 1 });
	}
	return [...counts.values()]
		.sort((x, y) => y.sign - x.sign || y.sides - x.sides)
		.map(({ sides, sign, n }, i) => `${sign < 0 ? '− ' : i ? '+ ' : ''}${n}d${sides}`)
		.join(' ');
}

/** A nat 1 is the ONE miss the app can call without knowing the target's AC — so its damage is shown
 *  struck and left out of every total. Anything else is the DM's call, not the toast's. */
const landed = (a: RollToastAttack): boolean => a.natural !== 1;

/** A damage part → its toast row: the type keeps its glyph, the dice come straight off the roll. */
const damagePart = (part: TypedRoll): RollToastDamage => ({
	type: part.type,
	chips: part.dice,
	mod: part.mod,
	...(part.modParts ? { modParts: part.modParts } : {}),
	total: part.total,
});

/** One completed roll (+ the damage that followed it) → one attack line. */
function attackLine(
	roll: Rolled & Pick<RollLogEntry, 'critThreshold'>,
	damage: TypedRoll[],
): RollToastAttack {
	// the deciding d20 leads the line, so it reads left-to-right as the dice were rolled; it lives
	// apart from the pool because which of a pair counts is a question of how the roll is READ
	const kept = keptD20(roll);
	const dropped = droppedD20s(roll)[0];
	const natural = naturalOf(roll);
	return {
		chips: kept ? [kept, ...roll.dice] : roll.dice,
		...(dropped ? { dropped: dropped.value } : {}),
		...(dropped ? { advantageMode: roll.advantage } : {}),
		mod: roll.mod,
		...(roll.modParts ? { modParts: roll.modParts } : {}),
		subtotal: roll.total,
		...(natural !== undefined ? { natural } : {}),
		...(roll.critThreshold !== undefined ? { critThreshold: roll.critThreshold } : {}),
		damage: damage.map(damagePart),
		damageTotal: damageTotal(damage),
	};
}

/** A record's own words, and what was changed about the roll afterwards. */
function wordsOf(entry: RollLogEntry, t: Translate): Pick<RollToastAttack, 'said' | 'amended'> {
	const said = [entry.note, ...(entry.noteParts ?? []).map((part) => say(part, t))]
		.filter(Boolean)
		.join(' · ');
	const amended = describeAmendments(entry, entry.amendments, t).join(' · ');
	return { ...(said ? { said } : {}), ...(amended ? { amended } : {}) };
}

/** Damage summed per type across the landed attacks, in first-seen order (the footer's reading
 *  order should follow the lines above it, not an alphabet). */
function sumByType(attacks: RollToastAttack[]): { type: string; total: number }[] {
	const totals = new Map<string, number>();
	for (const a of attacks.filter(landed))
		for (const d of a.damage) totals.set(d.type, (totals.get(d.type) ?? 0) + d.total);
	return [...totals].map(([type, total]) => ({ type, total }));
}

/**
 * Build the toast model from completed rolls (the same shape the roll log stores). Pass an ARRAY for
 * several attacks resolved as one action (Extra Attack / Flurry of Blows): they share one card, one
 * line each, and a per-type footer under them. The label comes from the first roll.
 */
export function rollToastModel(
	rolled: RollLogEntry | RollLogEntry[],
	t: Translate,
): RollToastModel {
	const entries = Array.isArray(rolled) ? rolled : [rolled];
	const attacks = entries.map((e) => ({ ...attackLine(e, e.damage ?? []), ...wordsOf(e, t) }));
	const damaging = attacks.some((a) => a.damage.length > 0);
	// the roll's own provenance first, then what was changed about it afterwards — one line, because
	// that is the one line the card has for a record. The player's own words lead: they are theirs,
	// and the app's provenance is a footnote to them.
	const noted = attacks.find((a) => a.said ?? a.amended);
	const note = [noted?.said, noted?.amended].filter(Boolean).join(' · ');
	const first = entries[0];
	return {
		label: first?.label ?? '',
		...(first?.labelKey ? { labelKey: first.labelKey } : {}),
		...(first?.labelValues ? { labelValues: first.labelValues } : {}),
		...(first?.outcome ? { outcome: first.outcome } : {}),
		...(first?.kind ? { kind: first.kind } : {}),
		attacks,
		damaging,
		tested: attacks.some((a) => a.chips.length > 0 || a.mod !== 0),
		byType: attacks.length > 1 ? sumByType(attacks) : [],
		total: damaging
			? attacks.filter(landed).reduce((n, a) => n + a.damageTotal, 0)
			: (attacks[0]?.subtotal ?? 0),
		...(note ? { note } : {}),
	};
}

/** Toast a completed roll. The one roll-toast call site — pass the roll, not a formatted string.
 *
 *  The toast ANNOUNCES; it never controls (UX-3). A toast is a bad host for an edit: it expires
 *  mid-decision, older ones get buried by the stack, and making its pills interactive would collide
 *  with click-anywhere-to-dismiss. So the live controls (retroactive advantage, a damage reroll) live
 *  on the always-visible Playbar for the last roll and in the log for any roll, forever — the same
 *  `RollRow` in each, so they arrive in both for free. With no decision to hold open, a roll toast has
 *  no reason to outlive the normal duration either. */
export function toastRoll(rolled: RollLogEntry | RollLogEntry[]): void {
	// the catalog is read HERE, at the moment the toast is made — a toast is fire-and-forget, so it
	// says its sentence once and never re-reads it
	toastRollCard(rollToastModel(rolled, translator()));
}
