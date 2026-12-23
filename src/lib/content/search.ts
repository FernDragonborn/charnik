/*
 * Global fuzzy search over the content graph. Two Fuse indexes with different rebuild
 * triggers (see the plan):
 *  - nameIndex: over every locale's name (cross-language), rebuilt only on content change.
 *  - textIndex: over the active-locale-or-EN article text, rebuilt on content OR locale
 *    change. Edition is never part of an index — it's a cheap post-filter on results, so
 *    toggling editions never rebuilds anything.
 * Both are blind projections over `graph.rows`, so any new type/homebrew/edition is searchable
 * automatically.
 */
import Fuse, { type FuseResultMatch } from 'fuse.js';
import type { ContentGraph, LoadedRow } from './loader';
import { localesOf, localizedName, namesByLocale } from './names';
import { isBrowsable, type ContentType } from './schemas';
import { foldForSearch } from '#lib/util/search-fold.ts';

export interface NameDoc {
	effectiveId: string;
	type: ContentType;
	id: string;
	source: string;
	systems: string[];
	names: Record<string, string>; // locale → name (for display)
	nameAll: string[]; // every locale's name, folded for search (indexed key)
}
export interface TextDoc {
	effectiveId: string;
	type: ContentType;
	id: string;
	source: string;
	systems: string[];
	names: Record<string, string>;
	text: string; // active-locale-or-EN, plain text
	/** `text` folded for search — the indexed key. The fold keeps length, so a match index in it is
	 *  the same index in `text`, which is what the snippet is cut from. */
	searchText: string;
}

export interface SearchResult {
	effectiveId: string;
	type: ContentType;
	id: string;
	source: string; // disambiguates same-slug rows across editions/sources in the deep-link
	systems: string[];
	name: string; // display name in the active locale (EN fallback)
	snippet: string; // set for text-only matches
	exact: boolean; // the whole name was typed, in any language
}

/** Strip HTML tags + markdown markers so matches hit prose, not markup. */
export const plainText = (s: string) =>
	s
		.replace(/<[^>]+>/g, ' ')
		.replace(/[*_#>`~|]+/g, ' ')
		.replace(/&[a-z]+;/gi, ' ')
		.replace(/\s+/g, ' ')
		.trim();

const base = (r: LoadedRow) => ({
	effectiveId: r.effectiveId,
	type: r.type,
	id: r.id,
	source: r.source,
	systems: r.systems,
});

// Both index projections carry every locale's name (not just the active one) so a name match in ANY
// language surfaces the row and the UI can still show the active-locale label. `namesByLocale` +
// `localesOf` live in `./names`: the roller's suggestion menu matches the same way, and two
// cross-language name projections would be one fact spelled twice.
function buildNameDocs(graph: ContentGraph): NameDoc[] {
	const locales = localesOf(graph);
	return graph.rows
		.filter((r) => isBrowsable(r.type))
		.map((r) => {
			const names = namesByLocale(r, locales);
			return { ...base(r), names, nameAll: [...new Set(Object.values(names).map(foldForSearch))] };
		});
}

/** A row's prose as the reader sees it — the caller supplies the override lookup, because a player
 *  who rewrote a description and then cannot find their own words has been given nothing. Absent is
 *  the pure projection, which is what the tests index. */
export type ProseOverride = (effectiveId: string, locale: string) => string | undefined;

function buildTextDocs(graph: ContentGraph, locale: string, override?: ProseOverride): TextDoc[] {
	const locales = localesOf(graph);
	return graph.rows
		.filter((r) => isBrowsable(r.type))
		.map((r) => {
			const text = plainText(
				override?.(r.effectiveId, locale) ??
					String(r.data[`text_${locale}`] || r.data.text_en || ''),
			);
			return {
				...base(r),
				names: namesByLocale(r, locales),
				text,
				searchText: foldForSearch(text),
			};
		});
}

const OPTS = {
	ignoreLocation: true,
	minMatchCharLength: 3,
	includeMatches: true,
	includeScore: true,
};

export const makeNameIndex = (graph: ContentGraph) =>
	new Fuse(buildNameDocs(graph), { ...OPTS, threshold: 0.3, keys: ['nameAll'] });

export const makeTextIndex = (graph: ContentGraph, locale: string, override?: ProseOverride) =>
	new Fuse(buildTextDocs(graph, locale, override), {
		...OPTS,
		threshold: 0.34,
		keys: ['searchText'],
	});

function snippetFor(text: string, matches: readonly FuseResultMatch[] | undefined): string {
	const m = matches?.find((x) => x.key === 'searchText');
	const at = m?.indices?.[0]?.[0] ?? 0;
	const start = Math.max(0, at - 24);
	const s = text.slice(start, start + 72).trim();
	return (start > 0 ? '…' : '') + s + (start + 72 < text.length ? '…' : '');
}

/** How closely a name answers the query, closest first. Fuse scores every name that merely CONTAINS
 *  the word alike, so the entry called exactly that needs a rank of its own. */
const NAME_FIT = { exact: 0, start: 1, wordStart: 2, loose: 3 } as const;
function nameFit(names: readonly string[], q: string): number {
	if (names.includes(q)) return NAME_FIT.exact;
	if (names.some((name) => name.startsWith(q))) return NAME_FIT.start;
	return names.some((name) => name.includes(` ${q}`)) ? NAME_FIT.wordStart : NAME_FIT.loose;
}

/** Every article's names in every language, folded for search: what a list filtered as you type
 *  matches against, so an English name finds an entry shown under its translation. */
export function foldedNames(graph: ContentGraph): Map<string, string[]> {
	const locales = localesOf(graph);
	return new Map(
		graph.rows.map((r) => [
			r.effectiveId,
			Object.values(namesByLocale(r, locales)).map(foldForSearch),
		]),
	);
}

/** Are most of these entries named in another language than the reader's? Then an empty result is
 *  about the language, and says so. */
export const mostlyUnnamedIn = (rows: readonly LoadedRow[], locale: string): boolean =>
	rows.filter((r) => !r.data[`name_${locale}`]).length * 2 > rows.length;

export interface SearchOpts {
	editions: string[];
	locale: string;
	limit?: number;
}

/** Project a matched doc into a result row. `snippet` is empty for name matches and a text excerpt
 *  for text matches — the only field that differs between the two index passes. */
const toSearchResult = (
	doc: NameDoc | TextDoc,
	locale: string,
	snippet: string,
	exact = false,
): SearchResult => ({
	effectiveId: doc.effectiveId,
	type: doc.type,
	id: doc.id,
	source: doc.source,
	systems: doc.systems,
	name: localizedName(doc.names, locale),
	snippet,
	exact,
});

/** name hits first, the closest name at the top, then text-only hits (deduped), post-filtered to active editions. */
export function searchContent(
	nameIndex: Fuse<NameDoc>,
	textIndex: Fuse<TextDoc>,
	query: string,
	{ editions, locale, limit = 30 }: SearchOpts,
): SearchResult[] {
	const q = foldForSearch(query.trim());
	if (q.length < 2) return [];
	const inEdition = (systems: string[]) => systems.some((s) => editions.includes(s));
	// Name pass runs first and wins on collision (deduped by effectiveId), so a name match keeps its
	// empty snippet even if the same row also matches on text — name relevance beats a text excerpt.
	const out = new Map<string, SearchResult>();

	// ranked before the cut, or the exact name is lost among the first thirty that contain the word;
	// `sort` is stable, so Fuse's own order holds inside one fit
	const named = nameIndex
		.search(q)
		.filter((h) => inEdition(h.item.systems))
		.map((h) => ({ doc: h.item, fit: nameFit(h.item.nameAll, q) }))
		.sort((a, b) => a.fit - b.fit)
		.slice(0, limit);
	for (const { doc, fit } of named) {
		if (out.has(doc.effectiveId)) continue;
		out.set(doc.effectiveId, toSearchResult(doc, locale, '', fit === NAME_FIT.exact));
	}
	for (const h of textIndex.search(q, { limit })) {
		const d = h.item;
		if (!inEdition(d.systems) || out.has(d.effectiveId)) continue;
		out.set(d.effectiveId, toSearchResult(d, locale, snippetFor(d.text, h.matches)));
	}
	return [...out.values()].slice(0, limit);
}
