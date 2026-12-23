/*
 * Why a number is what it is, in words: the trace of a computed value rendered for a hover.
 */
import {
	formatNote,
	NOTE_KEY,
	sourceNoteText,
	sourceText,
	type Computed,
	type Contribution,
	type Note,
	type Translate,
} from '#lib/rules/pipeline.ts';
import { shownTrace } from './shown-trace';
import { signed } from '#lib/util/format.ts';
import type { SkillId } from '#lib/character/skills.ts';
import { OP_SYMBOL, say, targetLabel } from './effect-words';

/** One contribution as a reader meets it: who, and what they did to the number. An addend carries
 *  its sign; a value that SETS or bounds the number carries the op's symbol and the bare value — a
 *  Wolf's Armor Class is `= 13`, and `+13` would say it was added to something. */
export function contributionText(t: Contribution, translate?: Translate): string {
	const symbol = OP_SYMBOL[t.op];
	return `${sourceText(t, translate)} ${symbol ? `${symbol} ${t.amount}` : signed(t.amount)}`;
}

const FLAG_NOTE_KEYS: ReadonlySet<string> = new Set([
	NOTE_KEY.advantage,
	NOTE_KEY.disadvantage,
	NOTE_KEY.autoFail,
	NOTE_KEY.autoSucceed,
]);

function provenanceNote(note: Note, translate?: Translate): string {
	const target = note.params?.target;
	if (!note.key || !FLAG_NOTE_KEYS.has(note.key) || typeof target !== 'string')
		return formatNote(note, translate);
	const label = targetLabel(target, translate);
	const english = note.text.endsWith(` on ${target}`)
		? `${note.text.slice(0, -target.length)}${label}`
		: note.text;
	return say(translate, note.key, english, { ...note.params, target: label });
}

/** Provenance trace of a Computed, rendered in the reader's language. */
export function why(c: Computed, translate?: Translate): string {
	const parts = shownTrace(c).map((t) => {
		const detail = sourceNoteText(t, translate);
		return `${contributionText(t, translate)}${detail ? ` (${detail})` : ''}`;
	});
	return (
		(parts.join(', ') || '—') +
		(c.notes?.length
			? ' · ' + c.notes.map((note) => provenanceNote(note, translate)).join(' · ')
			: '')
	);
}

/** `why` for the hit-point number. Under a 2014 Wild Shape the number shown is the form's, so the
 *  character's own hit points (`ownUnderForm`) are said first — where the player looks for them. */
export function whyHitPoints(
	maxHp: Computed,
	ownUnderForm: number | undefined,
	translate?: Translate,
): string {
	if (ownUnderForm === undefined) return why(maxHp, translate);
	const own = translate
		? translate('combat.controls.formHintOwnHp', { values: { hp: ownUnderForm } })
		: `Your own hit points: ${ownUnderForm}`;
	// the popover renders `pre-line`, so the sentence and the breakdown read as two lines
	return `${own}\n${why(maxHp, translate)}`;
}

/** What a passive score IS, said before the arithmetic of one. The sheet shows a passive beside
 *  every skill and never said what the number is FOR, which is the one thing a player new to it asks.
 *  Carries its own English for the translator-less callers, the same contract `why` keeps. */
/** The locale-free fallback, for a caller that hands this module no translator. The app never sees
 *  it: every passive the UI renders is a skill, and each skill has its own sentence in the catalog. */
const PASSIVE_MEANING_EN =
	'Passive: what you notice without rolling — the DM reads this instead of asking for a check.';

/**
 * `why` for a passive score, with the sentence that says what THIS passive means on top of it.
 *
 * Per skill, not one sentence for all eighteen: "what you notice without rolling" says everything
 * about passive Perception and nothing about passive Athletics or passive Sleight of Hand, which are
 * exactly the ones a player needs told. `provenance.passive.<skill>` carries each.
 *
 * Without a translator — a node test, a caller outside the app — it degrades to the generic line
 * rather than restating eighteen English sentences here beside the catalog that already holds them.
 */
export function whyPassive(c: Computed, skill: SkillId, translate?: Translate): string {
	const meaning = translate ? translate(`provenance.passive.${skill}`) : PASSIVE_MEANING_EN;
	// the popover renders `pre-line`, so the sentence and the breakdown read as two lines
	return `${meaning}\n${why(c, translate)}`;
}
