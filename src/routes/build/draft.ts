/*
 * The Build draft MODEL — every user-editable creation choice as one typed object, plus its pure
 * factories (blank / from-an-existing-character) and the small pick helpers. Split out of the reactive
 * BuildVM so the draft shape + its construction are unit-testable with no Svelte runtime.
 */
import type { CharacterRules } from '#lib/character/rule-enforcement.ts';
import { z } from 'zod';
import type { SystemId } from '#lib/stores/app.svelte.ts';
import type { Ability } from '#lib/rules/core.ts';
import { DEFAULT_SYSTEM } from '#lib/rules/pipeline.ts';
import {
	abilityScores,
	ABILITIES,
	SHORT_REST_MODES,
	ruleOverridesSchema,
	SYSTEMS,
	inventoryEntry,
	type Character,
	type ShortRestMode,
} from '#lib/character/schema.ts';
import { moveSlotKeysToRow } from '#lib/character/migrations.ts';
import { TOOL_PREFIX } from '#lib/character/granted-proficiency.ts';
import type { ContentType } from '#lib/content/schemas.ts';
import { KIT_SOURCES, type KitSource } from '#lib/content/starting-equipment.ts';
import type { TakenKit } from './starting-kit';
import {
	baseAbilities,
	BOOST_SHAPES,
	MAX_CHARACTER_LEVEL,
	STAT_METHODS,
	type StatMethod,
	type BoostShape,
} from '#lib/build/rules.ts';

/** ASI allocation shape: +2 to one ability ('2') or +1 to two ('1-1'). */
const ASI_SHAPES = ['2', '1-1'] as const;
export type AsiShape = (typeof ASI_SHAPES)[number];
/** How many abilities an ASI shape lets you pick ('2' → 1 target, '1-1' → 2 targets). */
export const asiPickCount = (shape: AsiShape): number => (shape === '2' ? 1 : 2);

/**
 * Toggle `item` in a capped multi-select list: drop it if already picked, else add it — and at the
 * cap, add it in place of the oldest pick rather than refusing.
 *
 * A full "+2 to one ability" picker that ignores the chip you click is a dead end you have to work
 * out for yourself: nothing on screen says the way forward is to un-pick something first. Making the
 * click land is both what a player means by it and the way back out of a wrong pick.
 *
 * The shared shape behind every "pick up to N" control in the builder (ability boosts, ASI targets,
 * a feat's granted skills) so they cannot drift apart.
 */
export function toggleCapped<T>(list: T[], item: T, cap: number): T[] {
	if (list.includes(item)) return list.filter((x) => x !== item);
	if (cap <= 0) return list;
	return [...list.slice(Math.max(0, list.length - cap + 1)), item];
}

/** A keyed set of picks (`forms`, `options`), copied so a draft and a character never share a list. */
export const copyPicks = (picks: Record<string, string[]> | undefined): Record<string, string[]> =>
	Object.fromEntries(Object.entries(picks ?? {}).map(([id, list]) => [id, [...list]]));

/** One class row in the draft (pre-resolution: nullable ids while the user is still choosing). */
export interface DraftClass {
	/**
	 * The ROW's identity, and the prefix of every slot key that belongs to it.
	 *
	 * A GUID rather than the row's position, because the position is not an identity: dropping a row
	 * out of the middle used to move every row behind it onto keys belonging to somebody else, and
	 * fifty lines existed to read the maps out and write them back under the indexes each row had
	 * just inherited. An id nobody has to renumber is what makes that go away — and it is what an
	 * `{#each}` needs to stop keying rows by their place in the list.
	 */
	rowId: string;
	classId: string | null;
	subclassId: string | null;
	level: number;
}

/** A fresh empty class row. */
export const newClassRow = (): DraftClass => ({
	rowId: crypto.randomUUID(),
	classId: null,
	subclassId: null,
	level: 1,
});

/**
 * The key the background's origin feat keeps its own choices under.
 *
 * Not a `<rowId>:<level>` slot, because the feat is GRANTED rather than chosen — but the choices it
 * then asks for (a half-feat's +1, a Skilled-shaped feat's skills) are the same shape as a slot's, so
 * they live in the same maps under one reserved key.
 */
export const ORIGIN_SLOT_KEY = 'origin';

/**
 * The slot key a SPECIES-granted feat sits in.
 *
 * Also not a `<rowId>:<level>` slot: the species grants the feat at creation rather than at a level,
 * and it is a CHOICE rather than the background's outright grant. Everything a filled slot then asks
 * — a half-feat's +1, a Skilled-shaped feat's skills, a spell-teaching feat's list — is the same
 * shape as any other slot's, so it rides the same maps under this one reserved key.
 */
export const SPECIES_SLOT_KEY = 'species';

/** What a spell-granting feat was answered with, in the slot it sits in (§D, Magic Initiate). */
export type FeatSpellChoice = Pick<
	Character['build']['featSpells'][number],
	'list' | 'ability' | 'spells'
>;

/** The per-slot maps as the draft holds them — keyed `<rowId>:<level>`. */
interface SlotMaps {
	slotFeats: Record<string, string>;
	slotAsi: Record<string, { shape: AsiShape; picks: Ability[] }>;
	slotFeatAbility: Record<string, Ability>;
	slotFeatSkills: Record<string, string[]>;
	slotFeatSpells: Record<string, FeatSpellChoice>;
}

/**
 * Give every row an id, moving the slot keys of any row that has none.
 *
 * A draft stored before rows had ids keys its slots by the row's INDEX, so a row getting `rowId`
 * now takes its `0:4`, `0:8` … with it. A row that already carries an id is left alone, so this
 * costs one pass and never fires twice. A saved character needs none of it: its own migration does
 * the same move (`character/migrations.ts`).
 */
function adoptRowIds(rows: DraftClass[], slots: SlotMaps): void {
	// one element type, so a write into any of them is a write of that map's own value type — the
	// four maps hold different values, and reading them as one union makes every write a cast
	const maps: Record<string, unknown>[] = [
		slots.slotFeats,
		slots.slotAsi,
		slots.slotFeatAbility,
		slots.slotFeatSkills,
		slots.slotFeatSpells,
	];
	rows.forEach((row, index) => {
		if (row.rowId) return;
		row.rowId = crypto.randomUUID();
		moveSlotKeysToRow(maps, index, row.rowId);
	});
}

/** Every user-editable build choice, as ONE typed object (single source of the field set — adding a
 *  field means editing `DraftState` + the two factories below, never three scattered places). */
export interface DraftState {
	name: string;
	system: SystemId;
	/** Strict (rules-enforced) vs Free (lenient) authoring. */
	strict: boolean;
	/** Sections with a rule of their own (`character/rule-enforcement.ts`). */
	ruleOverrides: CharacterRules['ruleOverrides'];
	/** Short-rest healing model (rules variant): `dice` (RAW) or `half` (½ max HP). */
	shortRestMode: ShortRestMode;
	speciesId: string | null;
	speciesOptionId: string | null;
	speciesSpellAbility: Ability | null;
	speciesCantrip: string | null;
	/** Abilities the user picked for a 5e species floating ASI. */
	speciesBoostPicks: Ability[];
	/** Skills picked against the species' own `skill_choice` grant. Its OWN list, never the class's:
	 *  a species grant that ate a class pick would silently cost the player a proficiency. Folds into
	 *  `build.speciesSkills`. */
	speciesSkills: string[];
	backgroundId: string | null;
	classes: DraftClass[];
	method: StatMethod;
	abilities: Record<Ability, number>;
	arrayPick: Partial<Record<Ability, number>>;
	boostShape: BoostShape;
	boostPicks: Ability[];
	skills: string[];
	expertise: string[];
	/** Weapon kinds drilled for their mastery property, as bare weapon ids (`build.masteries`). */
	masteries: string[];
	/** Forms chosen ahead of time, as monster refs by form id (`build.forms`). */
	forms: Record<string, string[]>;
	/** What was chosen of each class feature that asks, as option ids by feature id (`build.options`). */
	options: Record<string, string[]>;
	selectedLanguages: string[];
	/** Granted languages taken off in Free — see `character/schema.ts`. Strict reads none of them. */
	droppedLanguages: string[];
	/** Tool proficiencies picked from the content (bare `tool` item ids) — `build.tools`. */
	selectedTools: string[];
	classToolPicks: Record<string, string[]>;
	/** What the player typed instead of picking — see `character/schema.ts`. */
	customLanguages: string[];
	customTools: string[];
	slotFeats: Record<string, string>;
	slotAsi: Record<string, { shape: AsiShape; picks: Ability[] }>;
	/** Half-feat ability choice per slot: the +1 a feat like Grappler (STR/DEX) or an Epic Boon
	 *  (any) grants, keyed by slot. Folds into `abilityBoosts` at assemble. */
	slotFeatAbility: Record<string, Ability>;
	/** §C skill choice-grant per slot: the chosen skill ids for a feat that grants N picks (Skilled),
	 *  keyed by slot (the origin feat's own picks live under {@link ORIGIN_SLOT_KEY}). Folds into
	 *  `build.featSkills`. */
	slotFeatSkills: Record<string, string[]>;
	/** §D spell choice-grant per slot: which list a spell-teaching feat (Magic Initiate) draws from
	 *  and which ability casts it. The spells it then teaches are picked in the Spells pane like any
	 *  other, because the feat becomes a caster profile of its own. Folds into `build.featSpells`. */
	slotFeatSpells: Record<string, FeatSpellChoice>;
	selectedSpells: string[];
	spellbook: Record<string, { caster: string; prepared: boolean; copied?: true | undefined }>;
	/** Carried items, in the SAVE's own entry shape rather than a hand-listed copy of it: the copy had
	 *  already dropped `attuned` once and `base` (which weapon a template magic item IS) once, and each
	 *  loss was silent because the draft type agreed with the mapper. Borrowing the type makes a new
	 *  REQUIRED column fail here; the round-trip test in `build.test.ts` covers the optional ones. */
	inventory: Character['build']['inventory'];
	/** The starting equipment taken from the class and the background, and the rows each put in
	 *  `inventory` (`starting-kit.ts`). Creation only: a character already played has spent its kit. */
	startingKits: Partial<Record<KitSource, TakenKit>>;
	/** Free prose for the table — bonds, flaws, a debt. One bullet per line; affects nothing. */
	notes: string;
	/** The portrait file already SAVED beside this character (`photo.webp`), or null. A portrait
	 *  picked during a build is not here — it is bytes with nowhere to land until the character has a
	 *  folder, so it waits in the view-model and this becomes its name at the first save. */
	photo: string | null;
}

/** A blank new-character draft. The one source of default choices (reset + the initial state). */
export function blankDraft(): DraftState {
	return {
		name: '',
		photo: null,
		// newest ruleset by default; the build page's edition switcher changes it before saving
		system: DEFAULT_SYSTEM,
		strict: true,
		ruleOverrides: {},
		// ½ max HP by default: most tables run the flat-heal variant, and spending Hit Dice is the
		// opt-in the header switches to.
		shortRestMode: 'half',
		speciesId: null,
		speciesOptionId: null,
		speciesSpellAbility: null,
		speciesCantrip: null,
		speciesBoostPicks: [],
		speciesSkills: [],
		backgroundId: null,
		classes: [newClassRow()],
		method: 'point_buy',
		abilities: baseAbilities(),
		arrayPick: {},
		boostShape: '2-1',
		boostPicks: [],
		skills: [],
		masteries: [],
		forms: {},
		options: {},
		expertise: [],
		selectedLanguages: [],
		droppedLanguages: [],
		selectedTools: [],
		classToolPicks: {},
		customLanguages: [],
		customTools: [],
		slotFeats: {},
		slotAsi: {},
		slotFeatAbility: {},
		slotFeatSkills: {},
		slotFeatSpells: {},
		selectedSpells: [],
		spellbook: {},
		inventory: [],
		startingKits: {},
		notes: '',
	};
}

/**
 * A draft as it comes back off disk.
 *
 * The file is the user's own unfinished work: hand-editable, and written by whatever version of
 * Charnik they had when they left it. So it is PARSED, never cast. Every field falls back to the
 * blank draft's value, which is what lets a draft saved before a field existed still open — the
 * alternative is the first `.reduce` or `.length` on `undefined` taking the page down at render,
 * with no way back to the work.
 *
 * Fallbacks are FUNCTIONS, not values: a shared `[]` or `{}` would be handed to every draft that
 * needed one, and the slot maps are edited in place.
 */
/** The four per-slot maps, shared with the class stash — which holds the same maps re-keyed by level,
 *  and is read back off the same file. */
export const slotMapSchemas = {
	feats: z.record(z.string(), z.string()),
	asi: z.record(
		z.string(),
		z.object({ shape: z.enum(ASI_SHAPES), picks: z.array(z.enum(ABILITIES)) }),
	),
	ability: z.record(z.string(), z.enum(ABILITIES)),
	skills: z.record(z.string(), z.array(z.string())),
	spells: z.record(
		z.string(),
		z.object({
			list: z.string(),
			ability: z.enum(ABILITIES),
			spells: z.array(z.string()).optional(),
		}),
	),
} as const;

export const spellbookDraftSchema = z.record(
	z.string(),
	z.object({ caster: z.string().min(1), prepared: z.boolean(), copied: z.literal(true).optional() }),
).catch(() => ({}));

const draftStateSchema: z.ZodType<DraftState> = z.object({
	name: z.string().catch(''),
	photo: z.string().nullable().catch(null),
	system: z.enum(SYSTEMS).catch(DEFAULT_SYSTEM),
	strict: z.boolean().catch(true),
	ruleOverrides: ruleOverridesSchema,
	shortRestMode: z.enum(SHORT_REST_MODES).catch('half'),
	speciesId: z.string().nullable().catch(null),
	speciesOptionId: z.string().nullable().catch(null),
	speciesSpellAbility: z.enum(ABILITIES).nullable().catch(null),
	speciesCantrip: z.string().nullable().catch(null),
	speciesBoostPicks: z.array(z.enum(ABILITIES)).catch(() => []),
	speciesSkills: z.array(z.string()).catch(() => []),
	backgroundId: z.string().nullable().catch(null),
	classes: z
		.array(
			z.object({
				rowId: z.string().catch(''),
				classId: z.string().nullable().catch(null),
				subclassId: z.string().nullable().catch(null),
				level: z.number().int().min(1).max(MAX_CHARACTER_LEVEL).catch(1),
			}),
		)
		.catch(() => [newClassRow()]),
	method: z.enum(STAT_METHODS).catch('point_buy'),
	abilities: abilityScores.catch(() => baseAbilities()),
	arrayPick: z.partialRecord(z.enum(ABILITIES), z.number().int()).catch(() => ({})),
	boostShape: z.enum(BOOST_SHAPES).catch('2-1'),
	boostPicks: z.array(z.enum(ABILITIES)).catch(() => []),
	skills: z.array(z.string()).catch(() => []),
	expertise: z.array(z.string()).catch(() => []),
	masteries: z.array(z.string()).catch(() => []),
	forms: z.record(z.string(), z.array(z.string())).catch(() => ({})),
	options: z.record(z.string(), z.array(z.string())).catch(() => ({})),
	selectedLanguages: z.array(z.string()).catch(() => []),
	droppedLanguages: z.array(z.string()).catch(() => []),
	selectedTools: z.array(z.string()).catch(() => []),
	classToolPicks: z.record(z.string(), z.array(z.string())).catch(() => ({})),
	customLanguages: z.array(z.string()).catch(() => []),
	customTools: z.array(z.string()).catch(() => []),
	slotFeats: slotMapSchemas.feats.catch(() => ({})),
	slotAsi: slotMapSchemas.asi.catch(() => ({})),
	slotFeatAbility: slotMapSchemas.ability.catch(() => ({})),
	slotFeatSkills: slotMapSchemas.skills.catch(() => ({})),
	slotFeatSpells: slotMapSchemas.spells.catch(() => ({})),
	selectedSpells: z.array(z.string()).catch(() => []),
	spellbook: spellbookDraftSchema,
	// the character's own row, whole: a row cut down to the four fields a mundane item has would
	// resume a draft without the base, the bonus and the choice the player had answered
	inventory: z.array(inventoryEntry).catch(() => []),
	startingKits: z
		.partialRecord(
			z.enum(KIT_SOURCES),
			z.object({
				picks: z.array(z.number().int().min(0)),
				asks: z.record(z.string(), z.string()),
				granted: z.record(z.string(), z.string()),
			}),
		)
		.catch(() => ({})),
	notes: z.string().catch(''),
});

/** Read a stored draft. Anything unrecognisable in place of the whole object is a blank draft — the
 *  record was already dropped by the repository if it would not even parse as JSON. */
export function parseDraftState(value: unknown): DraftState {
	const parsed = draftStateSchema.safeParse(value);
	if (!parsed.success) return blankDraft();
	adoptRowIds(parsed.data.classes, parsed.data); // a draft saved when slot keys named a row index
	return parsed.data;
}

/** Load an existing character into a fresh draft (edit / level-up). Straightforward fields map
 *  directly; abilities become manual with prior boosts/feats carried separately (see hydrate). New
 *  per-level picks (slotFeats/slotAsi/boost*) start blank so a prior session can't leak in. */
export function draftFromCharacter(char: Character): DraftState {
	const featSpells = new Map<string, FeatSpellChoice>(
		char.build.featSpells.map((choice) => [
			choice.key,
			{
				list: choice.list,
				ability: choice.ability,
				...(choice.spells ? { spells: [...choice.spells] } : {}),
			},
		]),
	);
	for (const [key, choice] of Object.entries(char.build.slotPicks.featSpells)) {
		const spells = choice.spells ?? featSpells.get(key)?.spells;
		featSpells.set(key, { ...choice, ...(spells ? { spells: [...spells] } : {}) });
	}
	const draft: DraftState = {
		...blankDraft(),
		name: char.build.name,
		system: char.system,
		strict: char.ui.strict,
		ruleOverrides: { ...char.ui.ruleOverrides },
		shortRestMode: char.ui.shortRestMode,
		speciesId: char.build.species ?? null,
		speciesOptionId: char.build.speciesOption ?? null,
		speciesSpellAbility: char.build.speciesSpellAbility ?? null,
		speciesCantrip: char.build.speciesCantrip ?? null,
		backgroundId: char.build.background ?? null,
		classes: char.build.classes.length
			? char.build.classes.map((c) => ({
					rowId: c.rowId,
					classId: c.class,
					subclassId: c.subclass ?? null,
					level: c.level,
				}))
			: [newClassRow()],
		method: 'manual',
		abilities: { ...char.build.abilities },
		skills: [...char.build.skills],
		speciesSkills: [...(char.build.speciesSkills ?? [])],
		expertise: [...char.build.expertise],
		masteries: [...(char.build.masteries ?? [])],
		forms: copyPicks(char.build.forms),
		options: copyPicks(char.build.options),
		selectedLanguages: [...char.build.languages],
		droppedLanguages: [...char.build.droppedLanguages],
		// a tool a feat's choice granted comes back through its slot's picks, not as a free pick —
		// or un-picking it in the feat would leave it on the character
		classToolPicks: copyPicks(char.build.classToolPicks ?? {}),
		selectedTools: char.build.tools.filter(
			(id) =>
				!Object.values(char.build.slotPicks.featSkills).some((picks) =>
					picks.includes(`${TOOL_PREFIX}${id}`),
				),
		),
		customLanguages: [...char.build.customLanguages],
		customTools: [...char.build.customTools],
		selectedSpells: char.build.spells.map((s) => s.spell),
		spellbook: Object.fromEntries(
			char.build.spells.flatMap((entry) => entry.spellbook
				? [[entry.spell, { ...entry.spellbook, prepared: entry.prepared }]]
				: []),
		),
		// restore the per-slot ASI/feat picks so a level-up shows already-filled slots and re-derives
		// their boosts from the slots (never re-offers + double-applies them — UBUG-13). Old saves have
		// empty maps → slots open blank and their boosts stay carried flat via `edit.boosts`.
		slotFeats: { ...char.build.slotPicks.feats },
		slotAsi: { ...char.build.slotPicks.asi },
		slotFeatAbility: { ...char.build.slotPicks.featAbility },
		slotFeatSkills: { ...char.build.slotPicks.featSkills },
		slotFeatSpells: Object.fromEntries(featSpells),
		notes: char.build.notes,
		photo: char.build.photo ?? null,
		// every row whole — its identity, its attunement, and what the player answered for THIS
		// instance: without `base` a level-up strips a Flame Tongue of its dice, and without `bonus`
		// and `choice` a Weapon +2 and a Ring of Resistance come back granting nothing
		inventory: char.build.inventory.map((i) => ({ ...i })),
	};
	return draft;
}

/**
 * Is there anything here worth keeping if the user walks away?
 *
 * Opening /build must not litter the data folder with empty drafts, so a draft is only persisted
 * once it holds a decision. Ability scores and the rules toggles are excluded on purpose: they have
 * defaults, so they are never evidence that someone started building.
 */
export function isDraftWorthKeeping(draft: DraftState): boolean {
	return Boolean(
		draft.name.trim() ||
		draft.speciesId ||
		draft.backgroundId ||
		draft.classes.some((c) => c.classId),
	);
}

/** The one line the roster shows for an unfinished build. Refs are `type:source:id`, so the last
 *  segment is the readable part — the roster does the same for saved characters. */
export function draftSummary(draft: DraftState): {
	name: string;
	classes: string;
	level: number;
	system: SystemId;
} {
	const taken = draft.classes.filter((c) => c.classId);
	return {
		name: draft.name.trim(),
		classes: taken.map((c) => `${c.classId?.split(':').pop()} ${c.level}`).join(' / '),
		level: taken.reduce((n, c) => n + c.level, 0),
		system: draft.system,
	};
}

/** RV3: the refs the draft currently holds for a content type. A picker keeps these even when their
 *  source is disabled, so a selection made BEFORE turning a source off never vanishes from its own
 *  picker (and stays re-pickable) — mirroring how the spellbook keeps the character's own spells
 *  regardless of the source filter. Refs are stored as `effectiveId` (the picker option values). */
export function selectedRefs(draft: DraftState, type: ContentType): Set<string> {
	return new Set((refsHeld(draft)[type] ?? []).filter((x): x is string => !!x));
}

/** Every ref the draft holds, by the type it was picked from. ONE table: a newly picked field is
 *  added here and both readers — the per-type picker filter and the edition switch — see it. */
function refsHeld(draft: DraftState): Partial<Record<ContentType, (string | null)[]>> {
	return {
		species: [draft.speciesId],
		species_option: [draft.speciesOptionId],
		background: [draft.backgroundId],
		class: draft.classes.map((c) => c.classId),
		subclass: draft.classes.map((c) => c.subclassId),
		feat: Object.values(draft.slotFeats),
		language: [...draft.selectedLanguages, ...draft.droppedLanguages],
		item: draft.inventory.map((i) => i.item),
		spell: draft.selectedSpells,
	};
}

/** Every ref the draft holds, rewritten through `to` — the same fields as `refsHeld`, which the
 *  test over both holds to. A pick the edition switch carries is the same pick under a new ref. */
export function remapRefs(draft: DraftState, to: (type: ContentType, ref: string) => string): void {
	const one = (type: ContentType, ref: string | null) => (ref ? to(type, ref) : ref);
	draft.speciesId = one('species', draft.speciesId);
	draft.speciesOptionId = one('species_option', draft.speciesOptionId);
	draft.backgroundId = one('background', draft.backgroundId);
	for (const row of draft.classes) {
		row.classId = one('class', row.classId);
		row.subclassId = one('subclass', row.subclassId);
	}
	draft.classToolPicks = Object.fromEntries(
		Object.entries(draft.classToolPicks).map(([ref, tools]) => [to('class', ref), tools]),
	);
	for (const [key, ref] of Object.entries(draft.slotFeats)) draft.slotFeats[key] = to('feat', ref);
	draft.selectedLanguages = draft.selectedLanguages.map((r) => to('language', r));
	draft.droppedLanguages = draft.droppedLanguages.map((r) => to('language', r));
	draft.inventory = draft.inventory.map((i) => ({ ...i, item: to('item', i.item) }));
	draft.selectedSpells = draft.selectedSpells.map((r) => to('spell', r));
	draft.spellbook = Object.fromEntries(
		Object.entries(draft.spellbook).map(([spell, entry]) => [
			to('spell', spell),
			{ ...entry, caster: to(entry.caster.startsWith('subclass:') ? 'subclass' : 'class', entry.caster) },
		]),
	);
}

/** Flat, for anything that has to look at the whole set of picks rather than one type of them. */
export function allSelectedRefs(draft: DraftState): { type: ContentType; ref: string }[] {
	return Object.entries(refsHeld(draft)).flatMap(([type, refs]) =>
		refs.flatMap((ref) => (ref ? [{ type: type as ContentType, ref }] : [])),
	);
}

/** What a level-up / edit carries over from the loaded character (null on the BuildVM = creating). */
export interface EditContext {
	id: string;
	play: Character['play'];
	ui: Character['ui'];
	/** Ability boosts carried verbatim, INCLUDING the share the restored slots re-derive for
	 *  themselves — `AbilityAllocation.abilityBoosts` nets that back out. New picks add on top. */
	boosts: Partial<Record<Ability, number>>;
	feats: string[];
	/** Feat-granted skill choices (§C) carried verbatim on edit — new slot picks add on top, mirroring
	 *  `boosts` (feat sub-choices aren't reverse-mapped to slots, so they can't be re-picked, only kept). */
	featSkills: string[];
	/** Spells / skills the character already had — can't be undone in Strict edit. */
	spells: Set<string>;
	/** …and the prepared flags each of those spells was SAVED with. The build cannot re-derive them:
	 *  whether a spell is prepared is the player's answer and `alwaysPrepared` is the class's grant,
	 *  and recomputing both from the spell's level undid every one of those decisions on a level-up. */
	spellFlags: Map<string, { prepared: boolean; alwaysPrepared: boolean }>;
	skills: Set<string>;
	/**
	 * The draft exactly as this character was loaded — every decision it had already made.
	 *
	 * Strict reads it as settled: a level-up ADDS to a character that has been played, so it cannot
	 * re-pick its species, lower a level it has already reached, or drop a class it took. Free lifts
	 * all of it. Kept as the whole draft rather than as a list of frozen fields, because that is what
	 * it is — and a list would need editing every time the draft grows one.
	 */
	loaded: DraftState;
}
