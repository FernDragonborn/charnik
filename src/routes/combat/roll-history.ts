/*
 * The roll log on disk: one line per completed roll in the character's `log.jsonl`, rewritten when the
 * roll is amended, and read back when the character is opened. A write is never awaited, since it must
 * not hold up a roll, but it is said when it fails.
 */
import { sayIfFails } from '#lib/toast/toast.ts';
import { t } from '#lib/i18n/index.ts';
import { appendLog, reviseLog, readLog, logLineFor } from '#lib/character/log-repository.ts';
import { getUserStorage } from '#lib/storage/provider.ts';
import { rehydrateLogEntry } from '#lib/combat/roll.ts';
import type { RollLogEntry } from '#lib/combat/helpers.ts';

export function keepRoll(characterId: string | undefined, entry: RollLogEntry): void {
	if (!characterId) return;
	sayIfFails(
		t('combat.notice.logNotSaved'),
		appendLog(getUserStorage(), characterId, logLineFor(entry)),
	);
}

/** An amendment rewrites the line its roll already wrote: same roll, decided differently. */
export function keepRevision(characterId: string | undefined, entry: RollLogEntry): void {
	if (!characterId) return;
	sayIfFails(
		t('combat.notice.logNotSaved'),
		reviseLog(getUserStorage(), characterId, logLineFor(entry)),
	);
}

/** A line carries the whole roll, or in an older log only the flattened summary. Either goes through
 *  `rehydrateLogEntry`, the one place that legacy text is still read. */
export const pastRolls = async (characterId: string): Promise<RollLogEntry[]> =>
	(await readLog(getUserStorage(), characterId)).map((line) =>
		rehydrateLogEntry(
			line.roll ?? {
				label: line.label,
				expr: line.detail ?? '',
				total: line.result ?? NaN,
				at: line.t,
			},
		),
	);
