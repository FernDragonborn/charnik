import type { RosterEntry } from '#lib/character/repository.ts';

export const ROSTER_SORT = { recent: 'recent', name: 'name', level: 'level' } as const;
export type RosterSort = (typeof ROSTER_SORT)[keyof typeof ROSTER_SORT];
export const ROSTER_SORTS: readonly RosterSort[] = Object.values(ROSTER_SORT);

/** The cards to show: those whose name or classes hold the query, in the order asked for. Recent
 *  puts the characters opened lately first, newest first, and the rest by name after them; a tie
 *  in level falls back to the name too, so two orders of one roster never differ by chance. */
export function rosterInOrder(
	entries: readonly RosterEntry[],
	query: string,
	sort: RosterSort,
	recent: readonly string[],
): RosterEntry[] {
	const needle = query.trim().toLocaleLowerCase();
	const shown = needle
		? entries.filter((entry) =>
				`${entry.name} ${entry.classes}`.toLocaleLowerCase().includes(needle),
			)
		: [...entries];
	const byName = (a: RosterEntry, b: RosterEntry) => a.name.localeCompare(b.name);
	const rank = (entry: RosterEntry) => {
		const at = recent.indexOf(entry.id);
		return at < 0 ? recent.length : at;
	};
	const compare: Record<RosterSort, (a: RosterEntry, b: RosterEntry) => number> = {
		recent: (a, b) => rank(a) - rank(b) || byName(a, b),
		name: byName,
		level: (a, b) => b.level - a.level || byName(a, b),
	};
	return shown.sort(compare[sort]);
}
