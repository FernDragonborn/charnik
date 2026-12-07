/**
 * An article printed in both editions — Fireball in SRD 5.1 and in SRD 5.2.1 — is two rows sharing a
 * type and an id. The compendium reads them as one article with a switch between its editions
 * (`internals/content.md` ▸ One article, two editions): one row in the list, the switch in the article, and a
 * line naming what differs. The two stay two rows; this module only finds and compares them.
 *
 * A homebrew fork shares the id too, but it is the player's own article, not an edition, so it is
 * never folded in.
 */
import { SYSTEMS } from '#lib/rules/pipeline.ts';
import type { ContentGraph, LoadedRow } from './loader';
import { HOMEBREW_SOURCE } from './homebrew';
import { PROSE_BASES } from './schemas';

const isEdition = (row: LoadedRow): boolean => row.source !== HOMEBREW_SOURCE;
const articleKey = (row: LoadedRow): string => `${row.type}:${row.id}`;
const editionRank = (row: LoadedRow): number =>
	Math.max(-1, ...row.systems.map((s) => (SYSTEMS as readonly string[]).indexOf(s)));

/** Every edition's row of this row's article, oldest edition first — the row itself among them, and
 *  alone when it is the only edition or the player's own. */
export function editionsOf(row: LoadedRow, graph: ContentGraph): LoadedRow[] {
	if (!isEdition(row)) return [row];
	return (graph.articles.get(articleKey(row)) ?? [row])
		.filter((r) => r.type === row.type && isEdition(r))
		.sort((a, b) => editionRank(a) - editionRank(b));
}

/**
 * The list with each article's editions folded into one row, in the list's own order. The row kept
 * is the one `shown` names when it belongs to the article — the edition the reader switched to —
 * and otherwise the newest edition in the list. `shown` is matched by its identity, not by object:
 * a view's selected row is often a reactive copy of the graph's.
 */
export function foldEditions(rows: readonly LoadedRow[], shown: LoadedRow | null): LoadedRow[] {
	const keep = new Map<string, LoadedRow>();
	for (const row of rows) {
		if (!isEdition(row)) continue;
		const key = articleKey(row);
		const held = keep.get(key);
		const shownHere =
			shown && articleKey(shown) === key
				? rows.find((r) => r.effectiveId === shown.effectiveId)
				: undefined;
		if (shownHere && isEdition(shownHere)) keep.set(key, shownHere);
		else if (!held || editionRank(row) > editionRank(held)) keep.set(key, row);
	}
	return rows.filter((row) => !isEdition(row) || keep.get(articleKey(row)) === row);
}

/** Identity and bookkeeping columns: they differ between editions by definition. */
const NOT_COMPARED = new Set(['id', 'systems', 'source']);
const ENGLISH_PROSE = new RegExp(`^(${PROSE_BASES.join('|')})_en$`);
const OTHER_PROSE = new RegExp(`^(${PROSE_BASES.join('|')})_`);

/**
 * The columns two editions of an article disagree on, by name — prose compared in English alone, so
 * a translation present for one edition is not a rules difference. Read from the cells, never from
 * the prose's meaning.
 */
export function differingColumns(a: LoadedRow, b: LoadedRow): string[] {
	const columns = new Set([...Object.keys(a.data), ...Object.keys(b.data)]);
	const cell = (row: LoadedRow, column: string): string => {
		for (const [key, value] of Object.entries(row.data))
			// a CRLF a Windows-written file keeps inside a cell is no difference a reader can see
			if (key === column)
				return value == null ? '' : JSON.stringify(value).replaceAll('\\r\\n', '\\n');
		return '';
	};
	const out: string[] = [];
	for (const column of columns) {
		if (NOT_COMPARED.has(column)) continue;
		const english = ENGLISH_PROSE.exec(column);
		if (!english && OTHER_PROSE.test(column)) continue;
		const empty = (value: string) => value === '' || value === '""' || value === '[]';
		const [left, right] = [cell(a, column), cell(b, column)];
		if (left !== right && !(empty(left) && empty(right))) out.push(english?.[1] ?? column);
	}
	return out;
}
