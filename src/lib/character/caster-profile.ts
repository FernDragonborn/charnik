/*
 * What casts, and how: one build class normalized into a caster profile, read off the class row or off
 * a casting subclass.
 */
import type { ContentGraph, LoadedRowOf } from '../content/loader';
import { RITUAL_SOURCE, type RitualSource } from '../content/schemas';
import { featureSpellsFor, type FeatureSpells } from './feature-spells';
import type { Character } from './schema';
import { activeClassFeatures, heldClassOptions } from './features';
import type { Ability } from '../rules/core';
import { shareFromCaster, type CasterShare } from '../rules/spellcasting';
import { slotTable, castingCounts } from './casting-tables';

/** Does this class row cast spells at all? The ONE place the `caster !== 'none'` sentinel is compared,
 *  so the "is a caster class" test can't drift across the derive, the builder's `isCaster`, and the
 *  homebrew form's spellcaster-class list (keeps the bare-string compare in a single seam). */
export const classCasts = (classRow: LoadedRowOf<'class'>): boolean =>
	classRow.data.caster !== 'none';

/** Does this caster class cast at its level? Not when its own slot table has a row for the level and
 *  the row is all zeros, with no cantrips either — the 2014 half-caster's level 1. A level the table
 *  has no row for is not evidence of anything, so it stays a caster. */
export function castsAtItsLevel(graph: ContentGraph, p: CasterProfile, systems: string[]): boolean {
	const row = slotTable(graph, p.slotKind, systems).get(p.level);
	if (!row || row.some((count) => count > 0)) return true;
	return (castingCounts(graph, p.ownerId, p.level, systems).cantrips ?? 0) + p.extraCantrips > 0;
}

/** A build class normalized into "what casts, and how" — so the slot/DC/prepared pipeline is
 *  source-agnostic. The caster columns come from the CLASS row for a caster class, or from the chosen
 *  SUBCLASS row for a casting subclass (Eldritch Knight / Arcane Trickster; B25). `level` is always the
 *  class level (it drives slots + the effective caster level regardless of which row casts). */
export interface CasterProfile {
	entry: Character['build']['classes'][number];
	level: number;
	caster: string;
	share: CasterShare;
	ability: Ability;
	prepareStyle: 'prepared' | 'known';
	slotKind: string;
	className: string;
	/** Bare id owning the `class_casting` rows (the class, or the subclass for a subclass caster). */
	ownerId: string;
	/** The build ref (`class:…`/`subclass:…`) used as identity + for the spell-access lookup. */
	accessRef: string;
	ritualSource: RitualSource | null;
	/** Cantrips known beyond the casting table, from held options. */
	extraCantrips: number;
	featureSpells: FeatureSpells;
}

/**
 * Which of its spells a class casts as rituals. An option the character chose of one of the
 * class's features wins (a warlock's Book of Ancient Secrets) — a feature the level has not
 * reached has given nothing — then the subclass's own statement, then the class's; a class still
 * written with the boolean reads as `prepared`.
 */
function ritualSourceFor(of: {
	entry: Character['build']['classes'][number];
	classRow: LoadedRowOf<'class'>;
	subclass: LoadedRowOf<'subclass'> | undefined;
	graph: ContentGraph;
	character: Pick<Character, 'system' | 'build' | 'play'>;
}): RitualSource | null {
	for (const { row } of heldClassOptions(of.entry, of.graph, of.character))
		if (row.data.ritual_source) return row.data.ritual_source;
	return (
		of.subclass?.data.ritual_source ??
		of.classRow.data.ritual_source ??
		(of.classRow.data.ritual ? RITUAL_SOURCE.prepared : null)
	);
}

/** The cantrips a class knows beyond its table, from the options it holds (Thaumaturge, Magician). */
function extraCantripsFor(
	entry: Character['build']['classes'][number],
	graph: ContentGraph,
	character: Pick<Character, 'system' | 'build' | 'play'>,
): number {
	let extra = 0;
	const classes = [
		{ classId: entry.class, subclassId: entry.subclass ?? null, level: entry.level },
	];
	for (const { row } of activeClassFeatures(classes, graph, character.system))
		extra += row.data.cantrips ?? 0;
	for (const { row } of heldClassOptions(entry, graph, character)) extra += row.data.cantrips ?? 0;
	return extra;
}

/** Resolve a build class into its caster profile, or null if it doesn't cast. Which ROW owns the
 *  casting differs (the class itself, or a casting SUBCLASS once it's online at `caster_from_level` —
 *  RAW: EK/AT gain Spellcasting at level 3), but both rows carry the SAME caster-descriptor columns,
 *  so we pick the owner + its identity fields, then build the profile ONCE (no per-branch dup). */
export function casterProfileFor(
	entry: Character['build']['classes'][number],
	graph: ContentGraph,
	character: Pick<Character, 'system' | 'build' | 'play'>,
): CasterProfile | null {
	const classRow = graph.get(entry.class);
	if (classRow?.type !== 'class') return null;

	const subclassRow = entry.subclass == null ? undefined : graph.get(entry.subclass);
	const chosenSubclass = subclassRow?.type === 'subclass' ? subclassRow : undefined;
	// the row that OWNS the casting + the identity bits that DON'T come from the shared columns
	let owner: LoadedRowOf<'class'> | LoadedRowOf<'subclass'>;
	let accessRef: string;
	let ownerId: string;
	if (classCasts(classRow)) {
		// base-class caster (Wizard/Cleric/Sorcerer/Warlock/…)
		owner = classRow;
		accessRef = entry.class;
		ownerId = classRow.id;
	} else {
		// else a casting SUBCLASS whose caster columns are filled + which is online at its grant level.
		// `class_casting`/`slot_table`/spell-list access all key off the SUBCLASS id (a homebrew author
		// adds them there). Which LIST it draws is the subclass row's `spell_list` column — RAW an EK
		// casts off the Wizard list, and the access index resolves that (B25, spellAccess.ts).
		if (
			chosenSubclass?.data.caster == null ||
			entry.level < (chosenSubclass.data.caster_from_level ?? 1)
		)
			return null;
		owner = chosenSubclass;
		// the ref the BUILD holds, which is what the access index is keyed by
		accessRef = entry.subclass ?? chosenSubclass.effectiveId;
		ownerId = chosenSubclass.id;
	}

	// both class + subclass rows share these caster-descriptor columns → one construction
	const caster = String(owner.data.caster);
	return {
		entry,
		level: entry.level,
		caster,
		share: owner.data.caster_share ?? shareFromCaster(caster),
		ability: owner.data.spell_ability ?? 'int',
		prepareStyle: owner.data.prepare_style ?? 'prepared',
		slotKind: String(owner.data.slot_table || caster),
		className: classRow.data.name_en,
		ownerId,
		accessRef,
		ritualSource: ritualSourceFor({ entry, classRow, subclass: chosenSubclass, graph, character }),
		extraCantrips: extraCantripsFor(entry, graph, character),
		featureSpells: featureSpellsFor(entry, graph, character),
	};
}
