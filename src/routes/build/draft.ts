/*
 * The Build draft MODEL — every user-editable creation choice as one typed object, plus its pure
 * factories (blank / from-an-existing-character) and the small pick helpers. Split out of the reactive
 * BuildVM so the draft shape + its construction are unit-testable with no Svelte runtime.
 */
import type { CharacterRules } from '#lib/character/rule-enforcement.ts';
import type { SystemId } from '#lib/stores/app.svelte.ts';
import type { Ability } from '#lib/rules/core.ts';
import { DEFAULT_SYSTEM } from '#lib/rules/pipeline.ts';
import type { Character, ShortRestMode } from '#lib/character/schema.ts';
import { moveSlotKeysToRow } from '#lib/character/migrations.ts';
import { TOOL_PREFIX } from '#lib/character/granted-proficiency.ts';
import type { KitSource } from '#lib/content/starting-equipment.ts';
import type { TakenKit } from './starting-kit';
import { baseAbilities, type StatMethod, type BoostShape } from '#lib/build/rules.ts';

/** ASI allocation shape: +2 to one ability ('2') or +1 to two ('1-1'). */
export const ASI_SHAPES = ['2', '1-1'] as const;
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
export function adoptRowIds(rows: DraftClass[], slots: SlotMaps): void {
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
			char.build.spells.flatMap((entry) =>
				entry.spellbook ? [[entry.spell, { ...entry.spellbook, prepared: entry.prepared }]] : [],
			),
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
