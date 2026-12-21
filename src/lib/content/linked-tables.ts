/*
 * Which article owns which LINKED TABLE. A class, a subclass, a species and a resource say almost
 * nothing on their own row — their mechanical content lives in a second table joined by a foreign
 * key (`content.md` ▸ nested data uses linked tables, not JSON in a cell). So authoring one of these
 * from the UI and stopping there leaves a row that can never be given any content, which is the
 * shape of unfinished a user only discovers after doing the work (HOMEBREW-LINKED).
 *
 * Pure: the table of links, the query over it, and the draft a new child row starts from.
 * `LinkedRows` is the markup over these — so the join rules are node-testable without a component.
 */
import { OPTION_PAID_WITH_ITEM, splitList, type ContentType } from './schemas';
import type { ContentGraph, LoadedRow } from './loader';
import { localizedName } from './detail';
import { optionParentKey } from './options';
import { asText } from '#lib/util/format.ts';

export interface LinkSpec {
	/** The type whose rows belong to this article. */
	child: ContentType;
	/** The child column naming the parent row. */
	fk: string;
	/** Parent columns copied onto a new child row, so the joins a person cannot guess are filled
	 *  (a subclass feature also needs the `class_id` the subclass itself carries). */
	carry?: readonly string[];
	/** A child column that must be EMPTY for the parent to own the row: a class's own features are
	 *  the ones no subclass has claimed, or a class article would list every subclass's rows too. */
	unclaimed?: string;
	/** Column seeded on a new child row, because the schema requires it and blank is not valid. */
	seed?: Readonly<Record<string, string>>;
	/** The child names its parent as `<type>:<id>` rather than by the bare id, because rows of more
	 *  than one type own this table (`option.option_of`). */
	typed?: true;
	/** The catalog key the section is headed by, where the child type's own name says the wrong
	 *  thing — an item's options are what the player DOES with it. */
	label?: string;
	/** Only a parent this holds for owns the table: a variety of an item has acts, a class
	 *  feature's option does not. */
	when?: (parent: LoadedRow) => boolean;
}

/** An item's varieties and a class feature's options are one table, `option`. */
const OPTIONS: LinkSpec = { child: 'option', fk: 'option_of', typed: true };

/** What a player does with an item or a variety of one (ITEM-ACTS): an option it grants, paid with
 *  one of the item unless its author says otherwise. */
const ITEM_ACTS: LinkSpec = {
	child: 'resource_option',
	fk: 'granted_by',
	typed: true,
	label: 'compendium.itemActs',
	seed: { resource_id: OPTION_PAID_WITH_ITEM, cost: '1' },
	when: (parent) =>
		parent.type === 'item' ||
		splitList(asText((parent.data as Record<string, unknown>).option_of)).some((of) =>
			of.startsWith('item:'),
		),
};

const LINKED_TABLES: Partial<Record<ContentType, readonly LinkSpec[]>> = {
	class: [
		{ child: 'class_feature', fk: 'class_id', unclaimed: 'subclass_id', seed: { level: '1' } },
	],
	subclass: [
		{ child: 'class_feature', fk: 'subclass_id', carry: ['class_id'], seed: { level: '1' } },
	],
	species: [{ child: 'species_option', fk: 'species_id' }],
	resource: [{ child: 'resource_option', fk: 'resource_id' }],
	item: [OPTIONS, ITEM_ACTS],
	class_feature: [OPTIONS],
	option: [ITEM_ACTS],
};

/** How a child row spells this parent in its foreign key. */
const parentKey = (link: LinkSpec, parent: LoadedRow): string =>
	link.typed ? optionParentKey(parent) : parent.id;

/** The linked tables this row owns, in the order its article lists them. */
export const linksOf = (row: LoadedRow): LinkSpec[] =>
	(LINKED_TABLES[row.type] ?? []).filter((link) => !link.when || link.when(row));

/** A linked row's level, when its table has one (class features read in level order); else 0. */
export const linkedLevel = (row: LoadedRow): number =>
	Number((row.data as Record<string, unknown>).level) || 0;

/**
 * The rows of `parent`'s linked table, in reading order. Matched on edition OVERLAP rather than
 * source equality — a homebrew feature written for the SRD cleric carries its own source tag and
 * must still attach (`loader.ts` ▸ featuresForClass says why).
 */
export function linkedRowsOf(
	graph: ContentGraph,
	parent: LoadedRow,
	link: LinkSpec,
	locale = 'en',
): LoadedRow[] {
	return graph
		.list(link.child)
		.filter((r) => {
			const data = r.data as Record<string, unknown>;
			// an option may name several parents (`optionParents`); every other link names one
			const named = link.typed ? splitList(asText(data[link.fk])) : [data[link.fk]];
			return (
				named.includes(parentKey(link, parent)) &&
				(!link.unclaimed || !data[link.unclaimed]) &&
				r.systems.some((s) => parent.systems.includes(s))
			);
		})
		.sort(
			(a, b) =>
				linkedLevel(a) - linkedLevel(b) ||
				localizedName(a, locale).localeCompare(localizedName(b, locale), locale),
		);
}

/** The draft a new linked row starts from: the joins the user cannot guess, plus the parent's
 *  editions and whatever the child's schema requires non-blank. */
export function linkedPrefill(parent: LoadedRow, link: LinkSpec): Record<string, string> {
	const data = parent.data as Record<string, unknown>;
	return {
		...Object.fromEntries((link.carry ?? []).map((c) => [c, asText(data[c])])),
		...(link.seed ?? {}),
		[link.fk]: parentKey(link, parent),
		systems: parent.systems.join(','),
	};
}
