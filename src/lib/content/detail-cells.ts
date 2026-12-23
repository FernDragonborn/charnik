/*
 * The cells of an article: a label, a value, and how a raw column value reads.
 */
import type { LoadedRow } from '#lib/content/loader.ts';
import { metres, titleCase } from '#lib/util/format.ts';
import type { Said, SaidText } from '#lib/util/say.ts';
import type { ColumnLink } from './column-reading';

/** What a COLUMN is called, as a meta-cell heading: the `contentField` catalog, with the column's
 *  own name title-cased as the fallback — a homebrew column reads as its author wrote it rather than
 *  as a missing key. The same catalog the homebrew form labels its inputs from. */
export const fieldLabel = (column: string): SaidText => ({
	key: `contentField.${column}`,
	fallback: titleCase(column),
});
const nonEmpty = (v: unknown) => v !== '' && v != null && !(Array.isArray(v) && v.length === 0);
// skip noisy negative/placeholder values ("false", "none", "0") from the meta grid
export const meaningful = (v: unknown) => nonEmpty(v) && !/^(false|none|0)$/i.test(String(v));

/** One k/v cell: what it is called (always a catalog entry) and what it says — a catalog entry when
 *  the word is the app's own vocabulary, the row's own text when it is data — and, where the words
 *  in it are defined by rows of their own, those rows, for the view to explain the cell with. */
export type MetaCell = [
	label: SaidText,
	value: Said,
	explainedBy?: LoadedRow[],
	links?: ColumnLink[],
];

/** A range cell with its metric beside it: a bare distance reads in the reader's units, anything
 *  longer ("Self (15-foot cone)") keeps its own words and gains the metres in parentheses. */
export const withMetric = (range: string): Said => {
	const bare = /^\s*(\d+)\s*(?:feet|ft)\.?\s*$/i.exec(range);
	if (bare) return distance(Number(bare[1]));
	const m = range.match(/(\d+)\s*(?:feet|ft)\.?/i);
	if (!m) return range;
	const metric = metres(Number(m[1]));
	return {
		key: 'contentValue.rangeWithMetric',
		values: { range, metres: metric },
		fallback: `${range} (${metric} m)`,
	};
};

export const distance = (feet: number): SaidText => {
	const metric = metres(feet);
	return {
		key: 'units.distance',
		values: { feet, metres: metric },
		fallback: `${feet} ft (${metric} m)`,
	};
};
