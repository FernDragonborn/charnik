/*
 * What changed in a content row, and who changed it: a pack update, the player's own edit, or the
 * fork that copied a shipped row into homebrew. One JSON file in the data folder, keyed by the row's
 * effective id, so a number that moved can be traced to the update that moved it.
 *
 * Only what this app saw is here: a row from before the file existed, or a CSV edited by hand outside
 * the app, has no entry, and the article says so rather than inventing one.
 */
import type { Storage } from '#lib/storage/types.ts';
import { parseCsvTable, type CsvRow } from './csv-table';
import { parseContentDirectives } from './meta';

const HISTORY_FILE = 'row-history.json';
/** Per row, newest last. A row edited every session for a year is still a short read. */
const KEPT_PER_ROW = 30;

export const ROW_CHANGE_BY = { pack: 'pack', edit: 'edit', fork: 'fork' } as const;
type RowChangeBy = (typeof ROW_CHANGE_BY)[keyof typeof ROW_CHANGE_BY];

export interface CellChange {
	column: string;
	before: string;
	after: string;
}

export interface RowChange {
	/** ISO time of the write. */
	at: string;
	by: RowChangeBy;
	/** The pack folder an update came from. */
	pack?: string;
	/** For a fork: the effective id of the row it copied. */
	from?: string;
	cells: CellChange[];
}

type RowHistory = Record<string, RowChange[]>;

/** A cell as a reader sees it: a file written on Windows keeps `\r\n` inside a quoted cell where the
 *  form that edits it hands back `\n`, and that is no change anyone could see. */
const readerText = (cell: string | undefined): string => (cell ?? '').replace(/\r\n/g, '\n');

/** The cells that differ between two versions of one row, in the order the columns first appear. */
export function cellChanges(before: CsvRow, after: CsvRow): CellChange[] {
	const columns = [...new Set([...Object.keys(before), ...Object.keys(after)])];
	return columns
		.map((column) => ({
			column,
			before: readerText(before[column]),
			after: readerText(after[column]),
		}))
		.filter((cell) => cell.before !== cell.after);
}

/** Each row two versions of one CSV both hold, by id, with the cells that changed in it. A row only
 *  one side holds is an addition or a removal, which the update says elsewhere. */
export function rowChangesInFile(beforeText: string, afterText: string): Map<string, CellChange[]> {
	const rowsOf = (text: string) =>
		new Map(
			parseCsvTable(parseContentDirectives(text).body).rows.map((row) => [row['id'] ?? '', row]),
		);
	const before = rowsOf(beforeText);
	const out = new Map<string, CellChange[]>();
	for (const [id, after] of rowsOf(afterText)) {
		const was = before.get(id);
		const cells = was && id ? cellChanges(was, after) : [];
		if (cells.length) out.set(id, cells);
	}
	return out;
}

async function readHistory(storage: Storage): Promise<RowHistory> {
	if (!(await storage.exists(HISTORY_FILE))) return {};
	try {
		const parsed: unknown = JSON.parse(await storage.read(HISTORY_FILE));
		return parsed && typeof parsed === 'object' ? (parsed as RowHistory) : {};
	} catch {
		// a history that does not read is lost history, not a reason to refuse the write that adds to it
		return {};
	}
}

/** What the app has seen happen to one row, oldest first. */
export async function historyOf(storage: Storage, key: string): Promise<RowChange[]> {
	return (await readHistory(storage))[key] ?? [];
}

/** Every row that is a fork of `key`, by its own key. */
export async function forksOf(storage: Storage, key: string): Promise<string[]> {
	return Object.entries(await readHistory(storage))
		.filter(([, changes]) => changes.some((c) => c.by === ROW_CHANGE_BY.fork && c.from === key))
		.map(([fork]) => fork);
}

export async function recordRowChanges(
	storage: Storage,
	entries: readonly { key: string; change: RowChange }[],
): Promise<void> {
	if (!entries.length) return;
	const history = await readHistory(storage);
	for (const { key, change } of entries)
		history[key] = [...(history[key] ?? []), change].slice(-KEPT_PER_ROW);
	await storage.write(HISTORY_FILE, JSON.stringify(history));
}
