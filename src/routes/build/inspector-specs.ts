/*
 * What each inspector target IS: the table of `edit` panes, and the descriptor every `pick` target
 * is driven by.
 *
 * Split from the `Inspector` class because none of it is reactive — it is a pure function of
 * `(target, host) → Spec`, which is the half worth unit-testing and the half the class kept it from
 * being. What is left next door needs runes; this does not.
 */
import type { ContentType } from '#lib/content/schemas.ts';
import type { LoadedRow } from '#lib/content/loader.ts';
import type { BuildTodo } from '#lib/build/build-todos.ts';
import { rowName, rowOfType } from './rows';
import type { Ability } from '#lib/rules/core.ts';
import { unmetMulticlassPrereq } from '#lib/rules/multiclass.ts';
import { isStrictIn, type RuleSection } from '#lib/character/rule-enforcement.ts';
import type { BuildVM } from './build-view-model.svelte';

/**
 * What the inspector needs from the build view-model around it. The view-model owns the draft and
 * every derivation; this pane only reads option lists, writes single choices, and asks for a trial
 * derive — so the surface is worth naming, but naming it TWICE is what drifts. A `Pick` says the
 * same thing and cannot disagree with the class it came from.
 *
 * `import type` is erased, so this costs no runtime cycle — and `madge` is configured to measure
 * runtime cycles, which is the thing a cycle check is for.
 */
export type InspectorHost = Pick<
	BuildVM,
	| 'draft'
	| 'settledIn'
	| 'sheet'
	| 'previewSheet'
	| 'row'
	| 'speciesList'
	| 'speciesRow'
	| 'speciesOptions'
	| 'speciesOptionLabel'
	| 'backgroundList'
	| 'classList'
	| 'subclassesFor'
	| 'feats'
	| 'pickSpecies'
	| 'pickBackground'
	| 'classRows'
	| 'levelUp'
>;

/** Which thing on the sheet the inspector is currently about. */
export type InspectorTarget =
	| { id: 'species' }
	| { id: 'speciesOption' }
	| { id: 'background' }
	| { id: 'class'; index: number }
	| { id: 'subclass'; index: number }
	| { id: 'feat'; slotKey: string; level: number }
	| { id: EditPane };

/**
 * One target's identity, as a string.
 *
 * A switch on the discriminant, because the obvious alternative is not equivalent: comparing two
 * targets by `JSON.stringify` agrees only while every call site happens to spell the keys in the
 * same order, and what rests on that is the `active` state of eight sheet cards and the remount that
 * starts each pane clean. Property-declaration order in unrelated `.svelte` files is not a contract.
 */
export function targetKey(t: InspectorTarget): string {
	switch (t.id) {
		case 'class':
		case 'subclass':
			return `${t.id}:${t.index}`;
		case 'feat':
			return `${t.id}:${t.slotKey}:${t.level}`;
		default:
			return t.id;
	}
}

const RULES_OF_TARGET: Readonly<Partial<Record<InspectorTarget['id'], RuleSection>>> = {
	abilities: 'abilities',
	class: 'classes',
	subclass: 'classes',
	options: 'classes',
	languages: 'languages',
	spells: 'spells',
	skills: 'skills',
	feat: 'feats',
	originFeat: 'feats',
	startingEquipment: 'equipment',
};
const SETTLED_ORIGIN: readonly InspectorTarget['id'][] = ['species', 'speciesOption', 'background'];

/** The section whose Strict or Free the pane answers to, or null where neither changes anything. The
 *  origin is held only once the character has been played. */
export const rulesOfTarget = (t: InspectorTarget, isEdit: boolean): RuleSection | null =>
	SETTLED_ORIGIN.includes(t.id) ? (isEdit ? 'origin' : null) : (RULES_OF_TARGET[t.id] ?? null);

/** Is the pane about this exact thing? `null` on either side is "no target", never a match. */
export const sameTarget = (a: InspectorTarget | null, b: InspectorTarget | null): boolean =>
	!!a && !!b && targetKey(a) === targetKey(b);

/**
 * Every `edit` target — a control surface that is its own thing, so the pane only has to name it.
 *
 * ONE entry per pane, because everything else about a pane is derived from this: the id it answers
 * to, the two lines of copy above it, and whether it brings its own scroll region.
 *
 * `ownsScroll` marks a picker whose list scrolls under a fixed search box and section rail. For
 * everything else the shell's body is the scroll region, which is how a pane ends up with exactly
 * one either way (ui.md §1: never a scroll container around another).
 */
export const EDIT_PANES = {
	// an `edit` pane: the answer is a class ROW of this character, not a content row to pick
	levelUp: { titleKey: 'levelUpTitle', blurbKey: 'levelUpBlurb', ownsScroll: false },
	abilities: { titleKey: 'abilitiesTitle', blurbKey: 'abilitiesBlurb', ownsScroll: false },
	// an `edit` pane rather than a `pick` one because nothing here is chosen: the background hands the
	// feat over, and the pane exists for the questions it then asks back
	originFeat: { titleKey: 'originFeatTitle', blurbKey: 'originFeatBlurb', ownsScroll: false },
	skills: { titleKey: 'skillsTitle', blurbKey: 'skillsBlurb', ownsScroll: false },
	masteries: { titleKey: 'masteriesTitle', blurbKey: 'masteriesBlurb', ownsScroll: true },
	forms: { titleKey: 'formsTitle', blurbKey: 'formsBlurb', ownsScroll: false },
	options: { titleKey: 'optionsTitle', blurbKey: 'optionsBlurb', ownsScroll: false },
	languages: { titleKey: 'languagesTitle', blurbKey: 'languagesBlurb', ownsScroll: false },
	tools: { titleKey: 'toolsTitle', blurbKey: 'toolsBlurb', ownsScroll: false },
	spells: { titleKey: 'spellsTitle', blurbKey: 'spellsBlurb', ownsScroll: true },
	inventory: { titleKey: 'inventoryTitle', blurbKey: 'inventoryBlurb', ownsScroll: true },
	startingEquipment: {
		titleKey: 'startingEquipmentTitle',
		blurbKey: 'startingEquipmentBlurb',
		ownsScroll: false,
	},
	notes: { titleKey: 'notesTitle', blurbKey: 'notesBlurb', ownsScroll: false },
	// the walk's last step: the name and the button that makes the character
	finish: { titleKey: 'finishTitle', blurbKey: 'finishBlurb', ownsScroll: false },
} as const satisfies Record<string, { titleKey: string; blurbKey: string; ownsScroll: boolean }>;

/** The `edit` targets, as the pane names them — read off the table, so a pane cannot exist in the
 *  type and be missing from the copy, or the other way round. */
export type EditPane = keyof typeof EDIT_PANES;

/** The words a target is described with: catalog KEYS under `build.spec`, not sentences — this
 *  module has no locale, and the shell that renders it does. */
interface SpecCopy {
	titleKey: string;
	blurbKey: string;
	/** ICU values both keys may interpolate. */
	values?: Record<string, string | number>;
}

/** How a `pick` target behaves: what it is called, what it chooses from, what it writes. */
export interface PickSpec extends SpecCopy {
	kind: 'pick';
	type: ContentType;
	options: LoadedRow[];
	currentId: string | null;
	/** Write the pick into a host's draft. `null` clears it. The host is a PARAMETER because the same
	 *  spec is applied twice over: for real when you take an option, and to a throwaway when the pane
	 *  works out what taking it would do. */
	apply: (host: InspectorHost, id: string | null) => void;
	/** Can this choice be un-made? Settled choices stay locked in Strict level-up. */
	clearable: boolean;
	/**
	 * Why an option cannot be taken here, as a catalog KEY — this module has no locale.
	 *
	 * An option nothing can be done with is shown and explained rather than dropped from the list:
	 * a feat quietly missing from the menu is a player searching for it and concluding the app has
	 * lost it (ui.md §10 — dimmed and disabled is a statement, an absence is a silence).
	 */
	blockedKey?: (id: string) => string | null;
	/** The scores a class option falls short of, for `blockedKey`'s sentence to name. */
	shortOfScores?: (id: string) => Ability[][] | null;
}

interface EditSpec extends SpecCopy {
	kind: 'edit';
	pane: EditPane;
}

export type Spec = PickSpec | EditSpec;

/** The name's field in the header: its todo leads there rather than to an inspector pane. */
export const NAME_FIELD_ID = 'build-character-name';

/** The inspector target that fixes a todo, so every "still to do" line is a link into the control
 *  that resolves it. `null` for the name, whose field is always on screen in the header. */
export function targetForTodo(todo: BuildTodo): InspectorTarget | null {
	switch (todo.kind) {
		case 'name':
			return null;
		case 'class':
			return { id: 'class', index: todo.index ?? 0 };
		case 'subclass':
			return { id: 'subclass', index: todo.index ?? 0 };
		case 'feat':
			return { id: 'feat', slotKey: todo.slotKey ?? '', level: todo.level ?? 1 };
		default:
			return { id: todo.kind };
	}
}

/** Is this target one of the edit panes? A predicate over the table rather than a cast, so the table
 *  stays the only list of them. */
const isEditPane = (id: InspectorTarget['id']): id is EditPane => id in EDIT_PANES;

export function editSpecFor(t: InspectorTarget, b?: Pick<InspectorHost, 'levelUp'>): EditSpec | null {
	if (!isEditPane(t.id)) return null;
	const { titleKey, blurbKey } = EDIT_PANES[t.id];
	const level = t.id === 'levelUp' ? b?.levelUp.to : null;
	return { kind: 'edit', pane: t.id, titleKey, blurbKey, ...(level ? { values: { level } } : {}) };
}

/** Why a settled choice cannot be re-made, as a catalog KEY — this module has no locale. */
const SETTLED_KEY = 'build.strictSettled';

/**
 * How a pick behaves once the loaded character has already made it (Strict level-up).
 *
 * Every other option is shown, dimmed and explained rather than dropped — the same statement a feat
 * spent elsewhere makes — and Clear stops offering to unmake a decision the character has played
 * with. The way out is Free, on the section or on the whole character.
 */
function settledPick(isSettled: boolean, currentId: string | null) {
	return {
		blocked: (id: string): string | null => (isSettled && id !== currentId ? SETTLED_KEY : null),
		clearable: !isSettled,
	};
}

/**
 * The classes a class row may take: every class except the ones the OTHER rows already hold.
 *
 * Two rows of one class is not a table variant to leave open — it is `Rogue 3 / Rogue 1` where the
 * character means `Rogue 4`, and previewing it reports things like "spell save DC 9 → 0" that are
 * true of the broken shape and true of nothing anyone wants. Moving a class between rows is done by
 * removing the row that holds it, which its own ✕ does.
 */
function classesOfferedTo(b: InspectorHost, row: number): LoadedRow[] {
	const heldElsewhere = new Set(
		b.draft.classes.flatMap((c, i) => (i !== row && c.classId ? [c.classId] : [])),
	);
	return b.classList.filter((r) => !heldElsewhere.has(r.effectiveId));
}

/**
 * One class row's picker.
 *
 * A row that already holds a class SWAPS it. That has to be said out loud, because the control is
 * the same shape as the one that adds a class and its diff is not: swapping the first class moves
 * the saving throws and the spellcasting with it — RAW they come from the first class alone — so a
 * player who thought they were multiclassing reads "INT save +1 → −1" as the app getting the rule
 * wrong. Adding a class is the "+ Multiclass" button, and the blurb points at it.
 */
function classPickSpec(b: InspectorHost, index: number): PickSpec {
	const held = b.draft.classes[index]?.classId ?? null;
	const rowId = b.draft.classes[index]?.rowId;
	const settled = settledPick(
		!!b.settledIn('classes')?.classes.find((c) => c.rowId === rowId)?.classId,
		held,
	);
	const shortOf = (id: string) => multiclassShortfall(b, index, id);
	return {
		kind: 'pick',
		titleKey: index === 0 ? 'classTitle' : 'classTitleExtra',
		// spread rather than `values: held ? … : undefined` — `exactOptionalPropertyTypes` reads an
		// explicit `undefined` as a value, not as an absent key
		...(held
			? { blurbKey: 'classReplaceBlurb', values: { class: rowName(b.row(held)) } }
			: { blurbKey: 'classBlurb' }),
		type: 'class',
		options: classesOfferedTo(b, index),
		currentId: held,
		apply: (host, id) => host.classRows.setClass(index, id),
		// Strict is "rules only": a class the scores do not open is shown, said, and not taken
		blockedKey: (id) =>
			settled.blocked(id) ?? (isStrictIn(b.draft, 'classes') && shortOf(id) ? PREREQ_KEY : null),
		shortOfScores: shortOf,
		clearable: settled.clearable,
	};
}

const PREREQ_KEY = 'build.classes.prereqBlocked';

/**
 * What multiclassing into `id` on row `index` falls short of, or null. RAW both SRDs ask 13 in the
 * new class's scores AND in every class the character already has; a first class with no other
 * row is not multiclassing at all.
 */
function multiclassShortfall(b: InspectorHost, index: number, id: string): Ability[][] | null {
	const sheet = b.sheet;
	const others = b.draft.classes.filter((c, i) => i !== index && c.classId);
	if (!sheet || !others.length) return null;
	const scoreOf = (a: Ability) => sheet.abilities[a].score.value;
	const cellOf = (ref: string | null) => {
		const row = rowOfType(b.row(ref), 'class');
		return row ? row.data.multiclass_prereq : undefined;
	};
	const asked = [id, ...others.map((c) => c.classId)];
	return asked.map((ref) => unmetMulticlassPrereq(cellOf(ref), scoreOf)).find((u) => u) ?? null;
}

function speciesPickSpec(b: InspectorHost): PickSpec {
	const lock = settledPick(!!b.settledIn('origin')?.speciesId, b.draft.speciesId);
	return {
		kind: 'pick',
		titleKey: 'speciesTitle',
		blurbKey: 'speciesBlurb',
		type: 'species',
		options: b.speciesList,
		currentId: b.draft.speciesId,
		apply: (host, id) => host.pickSpecies(id),
		blockedKey: lock.blocked,
		clearable: lock.clearable,
	};
}

function speciesOptionPickSpec(b: InspectorHost): PickSpec {
	const lock = settledPick(!!b.settledIn('origin')?.speciesOptionId, b.draft.speciesOptionId);
	return {
		kind: 'pick',
		// the label is the CONTENT's own word for this choice ("Subrace" / "Lineage"), which no UI
		// catalog can know — it is data, so it passes through as a value, not a key
		titleKey: 'lineageTitle',
		blurbKey: 'speciesOptionBlurb',
		values: { label: b.speciesOptionLabel, species: rowName(b.speciesRow) },
		type: 'species_option',
		options: b.speciesOptions,
		currentId: b.draft.speciesOptionId,
		apply: (host, id) => (host.draft.speciesOptionId = id),
		blockedKey: lock.blocked,
		clearable: lock.clearable,
	};
}

function backgroundPickSpec(b: InspectorHost): PickSpec {
	const lock = settledPick(!!b.settledIn('origin')?.backgroundId, b.draft.backgroundId);
	return {
		kind: 'pick',
		titleKey: 'backgroundTitle',
		blurbKey: 'backgroundBlurb',
		type: 'background',
		options: b.backgroundList,
		currentId: b.draft.backgroundId,
		apply: (host, id) => host.pickBackground(id),
		blockedKey: lock.blocked,
		clearable: lock.clearable,
	};
}

function subclassPickSpec(b: InspectorHost, index: number): PickSpec {
	const cls = b.draft.classes[index];
	const settledRow = b.settledIn('classes')?.classes.find((c) => c.rowId === cls?.rowId);
	const lock = settledPick(!!settledRow?.subclassId, cls?.subclassId ?? null);
	return {
		kind: 'pick',
		titleKey: 'subclassTitle',
		blurbKey: 'subclassBlurb',
		values: { class: rowName(b.row(cls?.classId ?? null)) },
		type: 'subclass',
		options: b.subclassesFor(cls?.classId ?? null),
		currentId: cls?.subclassId ?? null,
		apply: (host, id) => host.classRows.setSubclass(index, id),
		blockedKey: lock.blocked,
		clearable: lock.clearable,
	};
}

function featPickSpec(b: InspectorHost, slotKey: string, level: number): PickSpec {
	const held = b.draft.slotFeats[slotKey] ?? null;
	const lock = settledPick(!!b.settledIn('feats')?.slotFeats[slotKey], held);
	// a species' or a feature's slot asks a narrower question — which of the feats IT offers — so it
	// says so and offers only those. Everything else about a filled slot is identical.
	const fromSpecies = b.feats.slotIsSpecies(slotKey);
	const feature = b.feats.featureSlots.find((slot) => slot.key === slotKey);
	return {
		kind: 'pick',
		titleKey: fromSpecies ? 'speciesFeatTitle' : feature ? 'featureFeatTitle' : 'featTitle',
		blurbKey: fromSpecies ? 'speciesFeatBlurb' : feature ? 'featureFeatBlurb' : 'featBlurb',
		values: { level, feature: feature?.feature ?? '' },
		type: 'feat',
		// a feat another slot already spent stays in the list and says so, unless its row says it
		// repeats. Taking one twice grants its benefit once and reads as a bug.
		options: b.feats.optionsForSlot(slotKey, level),
		blockedKey: (id) =>
			lock.blocked(id) ??
			(b.feats.featOptionBlocked(id, slotKey) ? 'build.feats.takenElsewhere' : null),
		currentId: held,
		apply: (host, id) => host.feats.setSlotFeat(slotKey, id ?? ''),
		clearable: lock.clearable,
	};
}

/** What a target is, whichever of the two shapes it has. */
export const specFor = (t: InspectorTarget, b: InspectorHost): Spec | null =>
	editSpecFor(t, b) ?? pickSpecFor(t, b);

/** How each `pick` target behaves — one descriptor per target, so this stays a dispatch rather than
 *  a place specs grow in. Separate from the class so it is a plain function of (target, draft). */
export function pickSpecFor(t: InspectorTarget, b: InspectorHost): PickSpec | null {
	switch (t.id) {
		case 'species':
			return speciesPickSpec(b);
		case 'speciesOption':
			return speciesOptionPickSpec(b);
		case 'background':
			return backgroundPickSpec(b);
		case 'class':
			return classPickSpec(b, t.index);
		case 'subclass':
			return subclassPickSpec(b, t.index);
		case 'feat':
			return featPickSpec(b, t.slotKey, t.level);
		default:
			return null;
	}
}
