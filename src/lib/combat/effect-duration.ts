/*
 * How long an effect lasts, in rounds and in words.
 */
import type { Translate } from '#lib/rules/pipeline.ts';
import type { EffectInstance } from '#lib/character/schema.ts';

/** Rounds an effect has left at the given round counter (null = indefinite, floor 0). */
export const remainingRounds = (e: EffectInstance, round: number): number | null =>
	e.durationRounds == null ? null : Math.max(0, (e.startedRound ?? 0) + e.durationRounds - round);

/** A round-timed effect is expired once the counter has advanced past its duration. */
export const isEffectExpired = (e: EffectInstance, round: number): boolean =>
	e.durationRounds != null && round >= (e.startedRound ?? 0) + e.durationRounds;

/** Rounds in one of the units a duration is said in — 1 round = 6 seconds. Exported because a REST
 *  is a duration too, and the rule about which effects it outlasts is arithmetic on these. */
export const ROUNDS_PER_UNIT: Record<string, number> = {
	round: 1,
	minute: 10,
	hour: 600,
	day: 14400,
};

/** The units a duration is SAID in, largest first. */
const SPOKEN_UNITS = ['day', 'hour', 'minute'] as const;

/** Below this many rounds a duration is said in rounds: it is combat time, and the count is the
 *  thing the table ticks down. */
const ROUNDS_SAID_AS_ROUNDS = 10;

/**
 * Rounds → the words a table uses: "30 days", "8 h", "10 min", "7 rds". The largest unit that fits;
 * a count that does not divide evenly rounds UP and is marked approximate ("≈8 h" for 4799 rounds),
 * so a countdown does not fall from "8 h" to "4799 rds" one round after it starts.
 */
export function sayRounds(rounds: number, translate: Translate): string {
	if (rounds > ROUNDS_SAID_AS_ROUNDS) {
		for (const unit of SPOKEN_UNITS) {
			const size = ROUNDS_PER_UNIT[unit] ?? 1;
			if (rounds < size) continue;
			const n = Math.ceil(rounds / size);
			const said = translate(`combat.duration.span.${unit}`, { values: { n } });
			return rounds % size === 0 ? said : translate('combat.duration.approx', { values: { said } });
		}
	}
	return translate('combat.duration.span.round', { values: { n: rounds } });
}

/** Spell duration text → rounds (1 round = 6 s): "1 minute" → 10, "Concentration, up to 1 hour" →
 *  600, "2 rounds" → 2. Null when it doesn't map to rounds (Instantaneous / Until dispelled /
 *  Special) — a cast-applied effect is then indefinite (until removed). Pure. */
export function durationToRounds(text: string): number | null {
	const m = /(\d+)\s*(round|minute|hour|day)/i.exec(text);
	if (!m) return null;
	const n = Number(m[1]);
	const unit = (m[2] ?? '').toLowerCase();
	return n * (ROUNDS_PER_UNIT[unit] ?? 1);
}

/** The common effect durations offered in the duration dropdown (game terms, no round/minute dup).
 *  `rounds: null` = indefinite (until removed). "Custom…" is handled separately in the menu. */
export const EFFECT_DURATION_PRESETS: { label: string; rounds: number | null }[] = [
	{ label: 'combat.duration.round1', rounds: 1 },
	{ label: 'combat.duration.minute1', rounds: 10 },
	{ label: 'combat.duration.minutes10', rounds: 100 },
	{ label: 'combat.duration.hour1', rounds: 600 },
	{ label: 'combat.duration.untilRemoved', rounds: null },
];
