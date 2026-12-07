/*
 * Starting combat offers the initiative roll (P30, `internals/characters.md` ▸ A tracker surfaces,
 * it never decides): the app starts round 1 and asks nothing, so the last-roll line says "Combat
 * started · Initiative · Roll +4". Ignoring it changes nothing.
 *
 * The view-model notes the log's newest line when combat is entered HERE. The offer stands while the
 * character is in combat, still in the round the fight began, and nothing has been rolled since:
 * the first roll of any kind, or leaving combat, takes it away.
 */
import type { Character } from '#lib/character/schema.ts';
import type { RollLogEntry } from '#lib/combat/roll.ts';
import { LOG_KIND } from '#lib/character/log-kind.ts';

export interface InitiativeOfferHost {
	character: Character | null;
	log: readonly RollLogEntry[];
}

/** Whether a roll stands in the log above the line that was newest when combat began. */
export function rolledSince(log: readonly RollLogEntry[], head: RollLogEntry | undefined): boolean {
	const at = head ? log.indexOf(head) : log.length;
	// a line rewritten in place (advantage amended) is no longer the line noted: count it as rolled
	if (at < 0) return true;
	return log.slice(0, at).some((entry) => (entry.kind ?? LOG_KIND.roll) === LOG_KIND.roll);
}

export class InitiativeOffer {
	constructor(private host: () => InitiativeOfferHost) {}

	/** The log's newest line when combat was entered here, or null when it was not. */
	private entered = $state<{ head: RollLogEntry | undefined } | null>(null);

	/** After the combat toggle: entering notes the log, leaving forgets it. */
	noteToggled = (): void => {
		const { character, log } = this.host();
		this.entered = character?.play.inCombat ? { head: log[0] } : null;
	};

	shown = $derived.by(() => {
		const { character, log } = this.host();
		const entered = this.entered;
		if (!entered || !character?.play.inCombat) return false;
		if (character.play.round !== character.play.fightStartRound) return false;
		return !rolledSince(log, entered.head);
	});
}
