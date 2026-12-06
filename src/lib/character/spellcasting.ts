/*
 * Character-level spellcasting derive — turns a character + the content graph into a per-class
 * casting profile and the shared/pact slot pools. This is the CONSUMER that feeds the pure rules
 * (rules/spellcasting) real data from the graph.
 *
 * Fixes L11 (multiclass has one DC PER caster class, not a single one). Slots follow L1: a single
 * caster class uses its own kind table at its level; 2+ casters share ONE pool from the full table
 * at the summed caster level; warlock Pact Magic is always its own short-rest pool (L2), and the
 * highest spell level a class can LEARN is its own single-class table's max (a Wizard 1 can't
 * prepare 3rd-level spells even if a Cleric multiclass grants 3rd-level slots).
 */
import type { ArmorCategory } from '#lib/content/item-tags.ts';
import { ISSUE_KEY } from '#lib/effects/token-parser.ts';
import type { ContentGraph, LoadedRowOf } from '../content/loader';
import { RITUAL_SOURCE, type RitualSource } from '../content/schemas';
import { featureSpellsFor, type FeatureSpells } from './feature-spells';
export { spellEntries } from './feature-spells';
import { getSpellAccess } from '../content/spellAccess';
import { featCasterProfiles } from './feat-spells';
import { speciesCasterProfile } from './species-spells';
export { featSpellGrants, type FeatSpellGrant } from './feat-spells';
import type { Character } from './schema';
import { activeClassFeatures, heldClassOptions } from './features';
import { spellbookBenefits, type SpellbookCopyRate } from './spellbook';
import { abilityModifier, spellSaveDC, spellAttackBonus, type Ability } from '../rules/core';
import { SYSTEM_LABELS, type Computed } from '../rules/pipeline';
import { applyEffects, type EffectFacts } from '../effects/apply';
import type { EffectIssue } from '../effects/token-parser';
import {
	effectiveCasterLevel,
	shareFromCaster,
	slotCountsFor,
	maxSpellLevel,
	preparedCap,
	slotPools,
	withGainedSlots,
	type CastPool,
	type CasterShare,
	type SlotTable,
	type SpellbookGrant,
} from '../rules/spellcasting';

export interface SpellcastingClass {
	classId: string;
	classEffectiveId: string;
	className: string;
	ability: Ability;
	saveDC: Computed;
	attack: Computed;
	prepareStyle: 'prepared' | 'known';
	cantripCap: number;
	preparedCap: number;
	/** Highest spell level this class can learn/prepare (its own table's max). */
	maxSpellLevel: number;
	/** Spell effectiveIds this class can pick (the access map). */
	accessSpellIds: string[];
	isPact: boolean;
	/** Which of this class's spells it casts as rituals, or `null` when it has no ritual casting. Per
	 *  CLASS, because a ritual is cast as the class the spell is cast as: a wizard's spellbook does
	 *  not make a sorcerer's spell a ritual. */
	ritualSource: RitualSource | null;
	/** Spell effectiveIds a feature keeps always prepared for this class (Domain, Oath, Patron
	 *  spells) — never counted against its prepared or known number, and on its list either way. */
	grantedSpells: string[];
	chosenSpells?: string[];
	spellbook?: {
		grants: SpellbookGrant[];
		entries: Character['build']['spells'];
		copyRates: SpellbookCopyRate[];
	};
	innate?: { pools: string[]; slotPolicy: 'shared' | 'resource_only' };
}

/**
 * May this spell be cast as a ritual by the class it is cast AS? The spell must carry the ritual tag
 * and the class must have ritual casting; then `prepared` asks for it to be prepared (a known
 * caster's known spells are), and `spellbook` asks for nothing more — every spell on the sheet under
 * that class is in its book.
 */
export function canCastAsRitual(
	caster: Pick<SpellcastingClass, 'ritualSource' | 'spellbook'> | undefined,
	spell: { ritual: boolean; isPrepared: boolean; ref?: string },
): boolean {
	if (!spell.ritual || !caster?.ritualSource) return false;
	if (caster.ritualSource !== RITUAL_SOURCE.spellbook) return spell.isPrepared;
	return caster.spellbook?.entries.some((entry) => entry.spell === spell.ref) ?? true;
}

/** The caster class a spell is cast AS — whose DC / attack / ability are actually used (RAW: a
 *  multiclass caster has one profile PER class, not a shared DC — A18). Picks the caster class whose
 *  spell list grants the spell; on an overlap (a spell on two class lists) the higher save DC wins;
 *  falls back to the first caster class when no list matches. THE single attribution rule shared by
 *  the play sheet (prepared tallies, cast) AND the build spell picker (RV1) — so a dual-list spell
 *  counts the SAME way at build time and play time. Takes only the caster profiles (structural, no
 *  `CharacterSheet` dependency, so it lives here in the spellcasting core). */
export function casterForSpell(
	sheet: { spellcasting: { classes: readonly SpellcastingClass[] } } | null,
	spellRef: string,
	pool?: string,
): SpellcastingClass | undefined {
	const classes = sheet?.spellcasting.classes ?? [];
	const innate =
		pool &&
		classes.find(
			(entry) => entry.innate?.pools.includes(pool) && entry.grantedSpells.includes(spellRef),
		);
	if (innate) return innate;
	const bookOwner = classes.find((caster) =>
		caster.spellbook?.entries.some((entry) => entry.spell === spellRef),
	);
	if (bookOwner) return bookOwner;
	const owning = classes.filter((c) => (c.chosenSpells ?? c.accessSpellIds).includes(spellRef));
	return (owning.length ? owning : classes).reduce<SpellcastingClass | undefined>(
		(best, c) => (!best || c.saveDC.value > best.saveDC.value ? c : best),
		undefined,
	);
}

export function canCastWithSlots(
	character: Character,
	sheet: { spellcasting: { classes: readonly SpellcastingClass[] } } | null,
	spellRef: string,
): boolean {
	const profiles = sheet?.spellcasting.classes ?? [];
	const limited = profiles.some(
		(entry) =>
			entry.innate?.slotPolicy === 'resource_only' && entry.grantedSpells.includes(spellRef),
	);
	return (
		!limited ||
		character.build.spells.some((entry) => entry.spell === spellRef) ||
		profiles.some(
			(entry) =>
				entry.innate?.slotPolicy !== 'resource_only' && entry.grantedSpells.includes(spellRef),
		)
	);
}

export interface Spellcasting {
	/** One profile per caster class (empty for a non-caster character). */
	classes: SpellcastingClass[];
	/** Shared leveled slots (long rest) + warlock pact slots (short rest), as pips. */
	pools: CastPool[];
	/** The shared multiclass caster level (0 for a pure warlock). */
	casterLevel: number;
	/** Does ANY of the classes above cast rituals — what the builder's summary says. Whether one
	 *  spell may be cast as one is `canCastAsRitual`, asked of the class that spell is cast as. */
	ritualCasting: boolean;
	/** B9: set when the character wears armor they lack proficiency with — RAW you can't cast
	 *  spells while doing so. The UI shows this as a rule-based block (the PLAN's canonical
	 *  "why is casting blocked" hover). Absent = not blocked. */
	/** The worn armor and its WEIGHT class — the sentence about it is the view's to say. */
	armorBlock?: { source: string; category: ArmorCategory };
	/** Set while the character is in a form that cannot cast (Wild Shape, before Beast Spells): the
	 *  stat block's name, for the same kind of rule-based block the armor one is. */
	formBlock?: { source: string };
}

/** Does this class row cast spells at all? The ONE place the `caster !== 'none'` sentinel is compared,
 *  so the "is a caster class" test can't drift across the derive, the builder's `isCaster`, and the
 *  homebrew form's spellcaster-class list (keeps the bare-string compare in a single seam). */
export const classCasts = (classRow: LoadedRowOf<'class'>): boolean =>
	classRow.data.caster !== 'none';

const num = (v: unknown): number | undefined => (v === '' || v == null ? undefined : Number(v));

/** The nine spell-slot columns, as literal keys so `spell_slots` rows are read type-safely (a
 *  `slot_${number}` template would be too wide for `keyof SpellSlots`). */
const SLOT_COLUMNS = [
	'slot_1',
	'slot_2',
	'slot_3',
	'slot_4',
	'slot_5',
	'slot_6',
	'slot_7',
	'slot_8',
	'slot_9',
] as const;

/** Build a slot table (charLevel → counts) for a `kind`, scoped to the character's edition. */
function slotTable(graph: ContentGraph, kind: string, systems: string[]): SlotTable {
	const m = new Map<number, number[]>();
	for (const r of graph.list('spell_slots')) {
		if (r.data.kind !== kind) continue;
		if (!r.systems.some((s) => systems.includes(s))) continue;
		m.set(
			r.data.level,
			SLOT_COLUMNS.map((col) => r.data[col] || 0),
		);
	}
	return m;
}

/** Cantrips-known + prepared/known-set size for a class at a level (from class_casting). */
/** Does this caster class cast at its level? Not when its own slot table has a row for the level and
 *  the row is all zeros, with no cantrips either — the 2014 half-caster's level 1. A level the table
 *  has no row for is not evidence of anything, so it stays a caster. */
function castsAtItsLevel(graph: ContentGraph, p: CasterProfile, systems: string[]): boolean {
	const row = slotTable(graph, p.slotKind, systems).get(p.level);
	if (!row || row.some((count) => count > 0)) return true;
	return (castingCounts(graph, p.ownerId, p.level, systems).cantrips ?? 0) + p.extraCantrips > 0;
}

function castingCounts(
	graph: ContentGraph,
	classId: string,
	level: number,
	systems: string[],
): { cantrips: number | undefined; prepared: number | undefined; book: number | undefined } {
	// FILL-DOWN (E5): a class_casting table may be sparse (rows only where counts change). Use the
	// highest defined level ≤ the target — a gap means "unchanged since the last row", NOT zero.
	let best: {
		level: number;
		cantrips: number | undefined;
		prepared: number | undefined;
		book: number | undefined;
	} | null = null;
	for (const r of graph.list('class_casting')) {
		if (r.data.class_id !== classId) continue;
		if (!r.systems.some((s) => systems.includes(s))) continue;
		const rowLevel = r.data.level;
		if (rowLevel > level || (best && rowLevel <= best.level)) continue;
		best = {
			level: rowLevel,
			cantrips: num(r.data.cantrips_known),
			prepared: num(r.data.prepared_known),
			book: num(r.data.spellbook_known),
		};
	}
	return best
		? { cantrips: best.cantrips, prepared: best.prepared, book: best.book }
		: { cantrips: undefined, prepared: undefined, book: undefined };
}

function spellbookGrants(
	graph: ContentGraph,
	profile: CasterProfile,
	systems: string[],
	slots: SlotTable,
): SpellbookGrant[] {
	const grants: SpellbookGrant[] = [];
	let granted = 0;
	for (let level = 1; level <= profile.level; level++) {
		const count = castingCounts(graph, profile.ownerId, level, systems).book ?? 0;
		const maxLevel = maxSpellLevel(slotCountsFor(slots, level));
		if (maxLevel && count > granted) {
			grants.push({ maxLevel, count: count - granted });
			granted = count;
		}
	}
	return grants;
}

function assignSpellbooks(
	classes: SpellcastingClass[],
	spells: Character['build']['spells'],
	graph: ContentGraph,
): void {
	if (!classes.some((caster) => caster.spellbook)) return;
	const sheet = { spellcasting: { classes } };
	const entries = new Map<string, Character['build']['spells']>();
	for (const entry of spells) {
		const row = graph.get(entry.spell);
		if (row?.type !== 'spell' || row.data.level <= 0) continue;
		const owner = entry.spellbook?.caster ?? casterForSpell(sheet, entry.spell)?.classEffectiveId;
		if (!owner) continue;
		const owned = entries.get(owner) ?? [];
		owned.push(entry);
		entries.set(owner, owned);
	}
	for (const caster of classes)
		if (caster.spellbook) caster.spellbook.entries = entries.get(caster.classEffectiveId) ?? [];
}

/** Casting ability per caster class id (`spell_ability`, default INT) — the cheap slice the
 *  effects resolve needs BEFORE final scores exist (`spellcasting_mod` reads a live score by
 *  ability; the full `deriveSpellcasting` waits for the final scores to compute DCs). */
export function castingAbilityByClass(
	character: Character,
	graph: ContentGraph,
): Record<string, Ability> {
	const out: Record<string, Ability> = {};
	for (const c of character.build.classes) {
		const row = graph.get(c.class);
		if (row?.type === 'class' && classCasts(row)) out[row.id] = row.data.spell_ability ?? 'int';
	}
	return out;
}

/** A build class normalized into "what casts, and how" — so the slot/DC/prepared pipeline is
 *  source-agnostic. The caster columns come from the CLASS row for a caster class, or from the chosen
 *  SUBCLASS row for a casting subclass (Eldritch Knight / Arcane Trickster; B25). `level` is always the
 *  class level (it drives slots + the effective caster level regardless of which row casts). */
interface CasterProfile {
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
function casterProfileFor(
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

/** The prepared/known cap for one caster source, with the "this system has no answer" case SURFACED
 *  rather than filled in from another edition's rule. Only 5e states a formula; a 5.5e class with no
 *  `class_casting` row is missing DATA, so we report it and cap at 0 instead of silently applying
 *  2014 math (systems must never mix — docs/internals/compatibility.md). */
function preparedCapOrReport({
	profile: p,
	tableValue,
	abilityMod,
	system,
	issues,
}: {
	profile: CasterProfile;
	/** The class_casting table's own count at this level, or absent when the table has none. */
	tableValue: number | undefined;
	abilityMod: number;
	system: Character['system'];
	issues: EffectIssue[] | undefined;
}): number {
	const cap = preparedCap(tableValue, { system, abilityMod, share: p.share, level: p.level });
	if (cap !== null) return cap;
	issues?.push({
		source: p.className,
		token: `class_casting:${p.ownerId}`,
		key: ISSUE_KEY.noPreparedCount,
		values: { class: p.className, level: p.level, system: SYSTEM_LABELS[system] },
		detail: `class_casting:${p.ownerId} — no prepared/known count at level ${p.level}`,
	});
	return 0;
}

/** The facts as one caster profile reads them: a numeric fact scoped to its class is unscoped for
 *  it, and every other scoped fact stays scoped, which the fold skips. */
function factsFor(facts: EffectFacts, classId: string): EffectFacts {
	if (!facts.numeric.some((f) => f.scope === classId)) return facts;
	return {
		...facts,
		numeric: facts.numeric.map((f) => {
			if (f.scope !== classId) return f;
			const { scope: _ownClass, ...unscoped } = f;
			return unscoped;
		}),
	};
}

/** DC + attack for one caster profile — the same two numbers every profile computes, class or feat.
 *  `spell_dc`/`spell_attack` effects fold onto every profile (a Rod of the Pact Keeper), and one
 *  scoped to a class (`spell_dc.sorcerer+1`, Innate Sorcery's "your Sorcerer spells") onto that
 *  class's profile alone. */
function profileStats(of: {
	ability: Ability;
	classId: string;
	score: number;
	level: number;
	facts: EffectFacts | undefined;
}): Pick<SpellcastingClass, 'saveDC' | 'attack'> {
	const fold = (key: 'spell_dc' | 'spell_attack', base: Computed): Computed =>
		of.facts ? applyEffects(key, base, factsFor(of.facts, of.classId)) : base;
	const stat = { ability: of.ability, score: of.score, level: of.level };
	return {
		saveDC: fold('spell_dc', spellSaveDC(stat)),
		attack: fold('spell_attack', spellAttackBonus(stat)),
	};
}

/** What the full casting derive needs. The two optional halves are the effects engine's: with
 *  auto-calc off there are no `facts` to fold and nowhere to report an `issue`, and casting still
 *  derives — the DCs are just base ones. */
export interface SpellcastingInput {
	character: Character;
	graph: ContentGraph;
	/** The FINAL ability scores, so DCs read a Headband of Intellect (derive.ts calls this after the
	 *  resolve stage for exactly that reason). */
	scores: Record<Ability, number>;
	facts?: EffectFacts;
	issues?: EffectIssue[];
}

/** The shared leveled slots: one slot-casting class reads its own table at its own level, and two
 *  or more read the full caster table at their combined caster level (pact slots are apart). */
function sharedSlotCounts(
	graph: ContentGraph,
	shared: readonly CasterProfile[],
	casterLevel: number,
	systems: string[],
): number[] {
	const only = shared.length === 1 ? shared[0] : undefined;
	if (only) return slotCountsFor(slotTable(graph, only.slotKind, systems), only.level);
	if (shared.length > 1) return slotCountsFor(slotTable(graph, 'full', systems), casterLevel);
	return [];
}

export function deriveSpellcasting({
	character,
	graph,
	scores,
	facts,
	issues,
}: SpellcastingInput): Spellcasting {
	const systems = [character.system];
	const cappedPrepared = (
		profile: CasterProfile,
		tableValue: number | undefined,
		abilityMod: number,
	) => preparedCapOrReport({ profile, tableValue, abilityMod, system: character.system, issues });
	const totalLevel = character.build.classes.reduce((n, c) => n + c.level, 0) || 1;

	// each build class → its caster profile (class row, or a casting subclass — B25); drop non-casters,
	// and a caster class whose own table gives nothing yet at its level — a 2014 Paladin 1 has no
	// Spellcasting feature, so it neither casts nor joins a multiclass ("once you have the
	// Spellcasting feature from more than one class")
	const sources = character.build.classes
		.map((entry) => casterProfileFor(entry, graph, character))
		.filter((p): p is CasterProfile => p !== null)
		.filter((p) => castsAtItsLevel(graph, p, systems));

	const access = getSpellAccess(graph);
	const statsFor = (ability: Ability, classId: string) =>
		profileStats({ ability, classId, score: scores[ability], level: totalLevel, facts });

	// a feat teaches spells whether or not a class does — a Fighter with Magic Initiate casts, so the
	// feat profiles are built BEFORE the "no caster class" exit rather than behind it
	const featProfiles = featCasterProfiles({
		character,
		graph,
		access,
		statsFor,
		...(issues ? { issues } : {}),
	});
	const innate = speciesCasterProfile(character, graph, totalLevel, statsFor);
	const otherProfiles = innate ? [...featProfiles, innate] : featProfiles;

	// a slot a feature gave is a slot whoever holds it, so it is counted before the "no caster class"
	// exit as well as after
	const gained = character.play.spellSlotsGained;
	const sharedPools = (counts: readonly number[]): CastPool[] =>
		slotPools(withGainedSlots(counts, gained), { idPrefix: 'slot', recharge: 'long' });

	if (sources.length === 0)
		return {
			classes: otherProfiles,
			pools: sharedPools([]),
			casterLevel: 0,
			ritualCasting: otherProfiles.some((p) => p.ritualSource !== null),
		};

	const ritualCasting = [...sources, ...otherProfiles].some((p) => p.ritualSource !== null);

	// shared multiclass caster level (pact excluded) + shared leveled slot pool (L1 branch)
	const shared = sources.filter((p) => p.caster !== 'pact');
	const casterLevel = effectiveCasterLevel(shared.map((p) => ({ share: p.share, level: p.level })));
	const pools: CastPool[] = sharedPools(sharedSlotCounts(graph, shared, casterLevel, systems));

	const classes: SpellcastingClass[] = sources.map((p) => {
		const isPact = p.caster === 'pact';
		const score = scores[p.ability];

		// the source's OWN table (drives its learnable max) + pact's separate pool
		const slots = slotTable(graph, p.slotKind, systems);
		const ownCounts = slotCountsFor(slots, p.level);
		if (isPact)
			pools.push(
				...slotPools(ownCounts, { idPrefix: 'pact', recharge: 'short', forcedUpcast: true }),
			);

		const cc = castingCounts(graph, p.ownerId, p.level, systems);
		const benefits =
			cc.book === undefined
				? null
				: spellbookBenefits(
						{
							classId: p.entry.class,
							subclassId: p.entry.subclass ?? null,
							level: p.level,
						},
						graph,
						character.system,
						slots,
					);
		return {
			classId: p.ownerId,
			classEffectiveId: p.accessRef,
			className: p.className,
			ability: p.ability,
			...statsFor(p.ability, p.ownerId),
			prepareStyle: p.prepareStyle,
			cantripCap: (cc.cantrips ?? 0) + p.extraCantrips,
			preparedCap: cappedPrepared(p, cc.prepared, abilityModifier(score)),
			maxSpellLevel: maxSpellLevel(ownCounts),
			accessSpellIds: [
				...new Set([
					...access.spellIdsForClass(p.accessRef),
					...p.featureSpells.prepared,
					...p.featureSpells.list,
				]),
			],
			isPact,
			ritualSource: p.ritualSource,
			grantedSpells: p.featureSpells.prepared,
			...(!benefits
				? {}
				: {
						spellbook: {
							grants: [...spellbookGrants(graph, p, systems, slots), ...benefits.grants],
							entries: [],
							copyRates: benefits.copyRates,
						},
					}),
		};
	});

	assignSpellbooks(classes, character.build.spells, graph);

	// feat profiles come LAST: `classes[0]` is the character's primary caster everywhere it is read as
	// a fallback, and a feat is never that
	return { classes: [...classes, ...otherProfiles], pools, casterLevel, ritualCasting };
}
