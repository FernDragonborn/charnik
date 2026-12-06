import type { RosterEntry } from '#lib/character/repository.ts';

/** Who the Sit as list offers, in order: the character open on the play screen, the ones opened
 *  lately, then the rest by name. A save that does not read cannot sit, so it is left out. */
export function sitAsOrder(
	roster: readonly RosterEntry[],
	openId: string | null,
	recentIds: readonly string[],
	locale: string,
): RosterEntry[] {
	const rank = (entry: RosterEntry): number => {
		if (entry.id === openId) return -1;
		const recent = recentIds.indexOf(entry.id);
		return recent === -1 ? recentIds.length : recent;
	};
	return roster
		.filter((entry) => !entry.error)
		.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, locale));
}
