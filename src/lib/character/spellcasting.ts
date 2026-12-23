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
import type { ContentGraph } from '../content/loader';
import { getSpellAccess, type SpellAccess } from '../content/spellAccess';
import { featCasterProfiles } from './feat-spells';
import { speciesCasterProfile } from './species-spells';
import type { Character } from './schema';
import { spellbookBenefits } from './spellbook';
import { abilityModifier, spellSaveDC, spellAttackBonus, type Ability } from '../rules/core';
import { SYSTEM_LABELS, type Computed } from '../rules/pipeline';
import { applyEffects, type EffectFacts } from '../effects/apply';
import type { EffectIssue } from '../effects/token-parser';
import {
	effectiveCasterLevel,
	slotCountsFor,
	maxSpellLevel,
	preparedCap,
	slotPools,
	withGainedSlots,
	type CastPool,
	type SlotTable,
	type SpellbookGrant,
} from '../rules/spellcasting';
import { type SpellcastingClass, casterForSpell } from './spell-attribution';
import { slotTable, castingCounts } from './casting-tables';
import {
	classCasts,
	castsAtItsLevel,
	type CasterProfile,
	casterProfileFor,
} from './caster-profile';

export { spellEntries } from './feature-spells';
export { featSpellGrants, type FeatSpellGrant } from './feat-spells';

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

/** The half of a class's profile its caster row settles on its own, before any score or count. */
const casterIdentity = (p: CasterProfile, slots: SlotTable, access: SpellAccess) => ({
	classId: p.ownerId,
	classEffectiveId: p.accessRef,
	className: p.className,
	ability: p.ability,
	prepareStyle: p.prepareStyle,
	maxSpellLevel: maxSpellLevel(slotCountsFor(slots, p.level)),
	accessSpellIds: [
		...new Set([
			...access.spellIdsForClass(p.accessRef),
			...p.featureSpells.prepared,
			...p.featureSpells.list,
		]),
	],
	isPact: p.caster === 'pact',
	ritualSource: p.ritualSource,
	grantedSpells: p.featureSpells.prepared,
});

/** The book a class that keeps one has, before `assignSpellbooks` puts the spells in it. */
function emptySpellbook(
	graph: ContentGraph,
	p: CasterProfile,
	system: Character['system'],
	slots: SlotTable,
): NonNullable<SpellcastingClass['spellbook']> {
	const benefits = spellbookBenefits(
		{ classId: p.entry.class, subclassId: p.entry.subclass ?? null, level: p.level },
		graph,
		system,
		slots,
	);
	return {
		grants: [...spellbookGrants(graph, p, [system], slots), ...benefits.grants],
		entries: [],
		copyRates: benefits.copyRates,
	};
}

export function deriveSpellcasting({
	character,
	graph,
	scores,
	facts,
	issues,
}: SpellcastingInput): Spellcasting {
	const systems = [character.system];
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

	const classes = sources.map((p) => {
		// a pact caster's slots are its own pool, off the same table that sets what it can learn
		const slots = slotTable(graph, p.slotKind, systems);
		if (p.caster === 'pact')
			pools.push(
				...slotPools(slotCountsFor(slots, p.level), {
					idPrefix: 'pact',
					recharge: 'short',
					forcedUpcast: true,
				}),
			);
		const counts = castingCounts(graph, p.ownerId, p.level, systems);
		return {
			...casterIdentity(p, slots, access),
			...statsFor(p.ability, p.ownerId),
			cantripCap: (counts.cantrips ?? 0) + p.extraCantrips,
			preparedCap: preparedCapOrReport({
				profile: p,
				tableValue: counts.prepared,
				abilityMod: abilityModifier(scores[p.ability]),
				system: character.system,
				issues,
			}),
			...(counts.book === undefined
				? {}
				: { spellbook: emptySpellbook(graph, p, character.system, slots) }),
		};
	});

	assignSpellbooks(classes, character.build.spells, graph);

	// feat profiles come LAST: `classes[0]` is the character's primary caster everywhere it is read as
	// a fallback, and a feat is never that
	return { classes: [...classes, ...otherProfiles], pools, casterLevel, ritualCasting };
}
