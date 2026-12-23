/*
 * Feat and ASI SLOTS: which levels grant one, what may fill it, and the choices a filled slot then
 * asks for (a half-feat's ability, a feat's skill grants, an ASI's shape). The build view-model
 * reads back the few results the assembled character needs.
 *
 * The slot KEY (`<rowId>:<level>`) is the identity everything here hangs off — the per-slot mapping
 * is what a flattened boost list could not express (UBUG-13: a restored slot re-derived its own
 * boost a second time), and the row half of it is the row's own id, never its place in the list.
 */

import { FeatSpellChoices } from './feat-spell-choices.svelte';
import { FeatProficiencyChoices } from './feat-proficiency-choices.svelte';
import type { LoadedRow } from '#lib/content/loader.ts';
import type { BuildVM } from './build-view-model.svelte';
import type { Ability } from '#lib/rules/core.ts';
import { asiBoost, halfFeatAbilities } from '#lib/build/derive.ts';

import { asiFeatLevels, EPIC_BOON_MIN_LEVEL } from '#lib/build/rules.ts';
import { ANY_OPTION, FEAT_CATEGORY, splitList } from '#lib/content/schemas.ts';

import { OPTION_ANSWER, optionsOf, writePick } from '#lib/content/options.ts';
import {
	activeClassFeatures,
	heldOptions,
	type ActiveClassFeature,
	type ClassEntryLike,
} from '#lib/character/features.ts';
import { optionFeatSlotKey } from './option-picks.svelte';
import type { ContentGraph } from '#lib/content/loader.ts';
import { isRowActive } from '#lib/content/sources.svelte.ts';
import { asiPickCount, toggleCapped, ORIGIN_SLOT_KEY, SPECIES_SLOT_KEY } from './draft';
import { ASI, ASI_FEAT_ID, rowName, rowOfType } from './rows';
import type { AsiShape } from './draft';

/** What the slot machinery needs from the build view-model around it — picked off the class rather
 *  than re-described, so the two cannot drift apart. `import type` is erased, so no runtime cycle. */
export type FeatsHost = Pick<
	BuildVM,
	'draft' | 'graph' | 'featList' | 'origin' | 'row' | 'sheet'
> & {
	/** Named structurally, not picked: `SkillPicksHost` names `feats` and two Picks that name each
	 *  other off the same class are a circular mapped type. This is the one member asked for here. */
	skillPicks: { isProficientBeforeFeats(skill: string): boolean };
	/** Structural for the same reason: `ToolPicksHost` picks `feats`. */
	tools: { ownedTools: string[] };
};

/** A feat slot a CLASS FEATURE opens, and the feats it may hold (its `feat_choice`). */
export interface FeatureFeatSlot {
	key: string;
	level: number;
	className: string;
	/** The feature's own name — the slot says whose grant it is, as the species' slot does. */
	feature: string;
	choice: string[];
	/** What the slot may hold INSTEAD of a feat: the feature's own options — SRD 5.2.1 ▸ Paladin ▸
	 *  Fighting Style, "Instead of choosing one of those feats, you can choose the option below". */
	instead: LoadedRow[];
	/** The feature's id, which an option answer is stored under in `build.options`. */
	featureId: string;
}

/** The slots a feature's feat-answered picks open (Lessons of the First Ones), each holding the feat
 *  its pick named — filled when the pick is taken (`OptionPicks.toggleAnswer`). */
function optionFeatSlots(
	active: ActiveClassFeature<ClassEntryLike & { rowId: string }>,
	graph: ContentGraph,
	picks: Record<string, string[]>,
): FeatureFeatSlot[] {
	return heldOptions(graph, active.row, picks).flatMap(({ row, answer }) =>
		answer && row.data.answer === OPTION_ANSWER.originFeat
			? [
					{
						key: optionFeatSlotKey(
							{ entryRowId: active.entry.rowId, feature: active.row },
							writePick({ id: row.id, answer }),
						),
						level: active.level,
						className: rowName(active.classRow),
						feature: rowName(row),
						choice: [answer],
						instead: [],
						featureId: active.row.id,
					},
				]
			: [],
	);
}

/** The feats a `feat_choice` names, out of `feats`: `any`, feat ids, or feat CATEGORIES — a list
 *  naming nothing that exists offers nothing rather than silently falling back to everything. */
const featsChosenFrom = (choice: readonly string[], feats: LoadedRow[]): LoadedRow[] =>
	choice.some((word) => word.toLowerCase() === ANY_OPTION)
		? feats
		: feats.filter(
				(f) =>
					choice.includes(f.id) ||
					choice.includes(String(rowOfType(f, 'feat')?.data.category ?? '')),
			);

export class FeatSlots {
	/* The host arrives as an ACCESSOR, not an object: a $derived field initialiser runs before a
	   constructor parameter property is assigned, so a direct reference reads it before it exists.
	   Same shape as TurnEconomy/ResourceTracker next door. */
	constructor(private host: () => FeatsHost) {}

	/** One ASI/feat slot per qualifying level, PER CLASS — RAW-correct for multiclass: each class
	 *  grants its ASIs at its OWN class levels (Fighter +6/14, Rogue +10). */
	featSlots = $derived.by<{ key: string; level: number; className: string }[]>(() => {
		const out: { key: string; level: number; className: string }[] = [];
		for (const c of this.host().draft.classes) {
			if (!c.classId) continue;
			const row = this.host().row(c.classId);
			const className = rowName(row);
			const asiLevels = rowOfType(row, 'class')?.data.asi_levels;
			for (const level of asiFeatLevels(c.level, asiLevels))
				out.push({ key: `${c.rowId}:${level}`, level, className });
		}
		return out;
	});
	/**
	 * The feat ids the SPECIES offers to choose between, off its `feat_choice` column: `any` for every
	 * feat the slot would otherwise offer, or a comma list to choose within. Empty = this species
	 * grants no feat, which is every species the SRD ships.
	 *
	 * A choice and not a grant, on purpose: a species whose feat is FIXED says so on `effects` like
	 * any other trait, and the shape this column exists for is the one where more than one is legal.
	 */
	speciesFeatChoice = $derived.by<string[]>(() => {
		const raw = String(
			this.host().origin.speciesOptionRow?.data.feat_choice ||
				this.host().origin.speciesRow?.data.feat_choice ||
				'',
		);
		return splitList(raw);
	});
	/** Does the species ask for a feat at all? */
	speciesGrantsFeat = $derived(this.speciesFeatChoice.length > 0);
	/** What the species slot may be filled with. `any` means every feat an ordinary slot offers at
	 *  level 1; a list names its own ids, and one naming nothing that exists offers nothing rather
	 *  than silently falling back to everything. */
	speciesFeatOptions = $derived.by<LoadedRow[]>(() =>
		featsChosenFrom(this.speciesFeatChoice, this.featOptionsFor(1)),
	);

	/**
	 * The feat slots a CLASS FEATURE opens, off its `feat_choice` — a 2024 Fighter's Fighting Style
	 * at 1st level, the Champion's second at 7th. Keyed by the class row and the feature, so the slot
	 * travels with its class the way a level's does (`class-picks-cache` reads the suffix as opaque).
	 */
	featureSlots = $derived.by<FeatureFeatSlot[]>(() => {
		const { graph, draft } = this.host();
		if (!graph) return [];
		const out: FeatureFeatSlot[] = [];
		for (const active of activeClassFeatures(draft.classes, graph, draft.system)) {
			out.push(...optionFeatSlots(active, graph, draft.options));
			const choice = splitList(active.row.data.feat_choice);
			if (!choice.length) continue;
			out.push({
				key: `${active.entry.rowId}:${active.row.id}`,
				level: active.level,
				className: rowName(active.classRow),
				feature: rowName(active.row),
				choice,
				instead: optionsOf(graph, active.row).filter((row) => isRowActive(row)),
				featureId: active.row.id,
			});
		}
		return out;
	});

	/** What a slot may be filled with: the species' feats, a feature's, or a level's. */
	optionsForSlot = (key: string, level: number): LoadedRow[] => {
		if (this.slotIsSpecies(key)) return this.speciesFeatOptions;
		const feature = this.featureSlots.find((slot) => slot.key === key);
		return feature
			? [...featsChosenFrom(feature.choice, this.featOptionsFor(level)), ...feature.instead]
			: this.featOptionsFor(level);
	};

	/** The feats the slots hold — not an ASI, and not a feature's option taken INSTEAD of a feat. */
	slotFeatRefs = $derived.by<string[]>(() =>
		this.choiceKeys.flatMap((key) => {
			const ref = this.host().draft.slotFeats[key];
			return ref && ref !== ASI && this.host().row(ref)?.type === 'feat' ? [ref] : [];
		}),
	);
	/** A feature slot answered with one of the feature's options, as `build.options` holds it. */
	slotOptionPicks = $derived.by<Record<string, string[]>>(() =>
		Object.fromEntries(
			this.featureSlots.flatMap((slot) => {
				const ref = this.host().draft.slotFeats[slot.key];
				const option = slot.instead.find((row) => row.effectiveId === ref);
				return option ? [[slot.featureId, [option.id]]] : [];
			}),
		),
	);
	/** Does a slot offer the Ability Score Improvement? Only a LEVEL's: a species' or a feature's grant
	 *  is a feat, and spending it on an improvement would spend it on something never granted. */
	slotOffersAsi = (key: string): boolean =>
		!this.slotIsSpecies(key) && !this.featureSlots.some((slot) => slot.key === key);
	/** The feat taken in the species slot, or null while the question is open. */
	speciesFeatRef = $derived.by<string | null>(
		() => this.host().draft.slotFeats[SPECIES_SLOT_KEY] ?? null,
	);
	/** Is this slot the species' one? Its answer is a feat and nothing else — an ability improvement
	 *  is what a LEVEL offers, and offering it here would let a species grant be spent on something
	 *  the species never granted. */
	slotIsSpecies = (key: string): boolean => key === SPECIES_SLOT_KEY;

	/** The background's granted origin feat (5.5e), resolved to a ref — auto, not a slot. */
	originFeatRef = $derived.by<string | null>(() => {
		const id = this.host().origin.backgroundRow?.data.origin_feat;
		if (!id) return null;
		return this.host().featList.find((f) => f.id === String(id))?.effectiveId ?? null;
	});
	/** The feat a choice-key holds: a slot's pick, or the granted origin feat under its own key. One
	 *  lookup, because everything a filled slot then asks for is asked of the origin feat too. */
	featRefFor = (key: string): string | null =>
		key === ORIGIN_SLOT_KEY ? this.originFeatRef : (this.host().draft.slotFeats[key] ?? null);
	/** The slots still waiting for a feat — the class levels' and, where a species grants one, its
	 *  own. Lives here rather than in the view-model's todo call because which slots EXIST is this
	 *  subsystem's fact; the todo list only words it. */
	openFeatSlots = $derived.by<
		{ key: string; level: number; className: string; species?: string; feature?: string }[]
	>(() =>
		[
			...this.featSlots,
			...this.featureSlots.map(({ key, level, className, feature }) => ({
				key,
				level,
				className,
				feature,
			})),
			// the species' slot joins only when a species actually grants a feat, so every SRD
			// species (none does) adds no line
			...(this.speciesGrantsFeat
				? [
						{
							key: SPECIES_SLOT_KEY,
							level: 1,
							className: '',
							species: rowName(
								this.host().origin.speciesOptionRow ?? this.host().origin.speciesRow,
							),
						},
					]
				: []),
		].filter((slot) => !this.host().draft.slotFeats[slot.key]),
	);

	/** Every slot key that can hold a feat right now — the levels', the features' and the species'.
	 *  What `usedFeatRefs` and the §C fold walk, so a granted feat counts as taken exactly like a
	 *  level's: a Fighting Style taken at 1st level is not offered again at 4th. */
	choiceKeys = $derived.by<string[]>(() => [
		...this.featSlots.map((s) => s.key),
		...this.featureSlots.map((s) => s.key),
		...(this.speciesGrantsFeat ? [SPECIES_SLOT_KEY] : []),
	]);
	/** Feat options that make sense for a slot at `level`. Every category is on the menu — SRD 5.2.1 ▸
	 *  Feats: "If you're instructed to choose a feat and no category is specified, you can choose from
	 *  any category", and a level's slot is "another feat of your choice for which you qualify" — so an
	 *  origin feat a background did not grant is still takeable. Epic boons only unlock at level 19+,
	 *  and a Fighting Style feat with a Fighting Style feature ("Prerequisite: Fighting Style
	 *  Feature"), which is each one's own prerequisite. (Not a hard block — just the right menu.) */
	featOptionsFor = (level: number): LoadedRow[] =>
		this.host().featList.filter((f) => {
			// the plain ASI is offered as its own dedicated slot option, not as a feat row
			if (f.id === ASI_FEAT_ID) return false;
			const cat = String(f.data.category ?? FEAT_CATEGORY.general);
			if (cat === FEAT_CATEGORY.epicBoon) return level >= EPIC_BOON_MIN_LEVEL;
			if (cat === FEAT_CATEGORY.fightingStyle) return this.hasFightingStyleFeature;
			return true;
		});
	/** Does a feature the character has grant Fighting Style feats — the prerequisite every one of
	 *  those feats prints? Read off the data (`feat_choice` naming the category), never a class list. */
	private hasFightingStyleFeature = $derived(
		this.featureSlots.some((slot) => slot.choice.includes(FEAT_CATEGORY.fightingStyle)),
	);
	// ASI may be taken in every slot; a feat is repeatable iff its row says so.
	isRepeatable = (ref: string): boolean =>
		ref === ASI || Boolean(rowOfType(this.host().graph?.get(ref), 'feat')?.data.repeatable);
	/**
	 * Feat refs already spent on slots that the character currently HAS (repeatable ones may recur).
	 *
	 * Read off `featSlots` rather than off the raw map, because lowering a class level takes a slot
	 * off the sheet without taking its pick out of the draft — deliberately, so raising the level
	 * again brings the feat back. Counting the orphan as spent removed it from every other slot's
	 * menu, silently, with no way to find out where it had gone.
	 */
	// `.by` rather than plain `$derived(…)`: the bare form's argument is evaluated at field-init
	// time, which is before the constructor has assigned `host`.
	usedFeatRefs = $derived.by<string[]>(() =>
		this.choiceKeys.flatMap((key) => {
			const ref = this.host().draft.slotFeats[key];
			return ref ? [ref] : [];
		}),
	);
	/** A feat option is blocked for a slot if it's non-repeatable and already taken elsewhere. */
	featOptionBlocked = (ref: string, slotKey: string): boolean =>
		!this.isRepeatable(ref) &&
		this.host().draft.slotFeats[slotKey] !== ref &&
		this.usedFeatRefs.includes(ref);
	setSlotFeat = (key: string, ref: string) => {
		const next = { ...this.host().draft.slotFeats };
		if (ref) next[key] = ref;
		else delete next[key];
		this.host().draft.slotFeats = next;
		// initialise / clear this slot's ASI allocation as needed
		if (ref === ASI && !this.host().draft.slotAsi[key])
			this.host().draft.slotAsi = {
				...this.host().draft.slotAsi,
				[key]: { shape: '2', picks: [] },
			};
		if (ref !== ASI && this.host().draft.slotAsi[key]) {
			const asi = { ...this.host().draft.slotAsi };
			delete asi[key];
			this.host().draft.slotAsi = asi;
		}
		// a half-feat defaults its +1 to the first offered ability; a non-half-feat clears any choice.
		// A swap KEEPS a choice the new feat still offers and drops one it does not — the same kind of
		// staleness §C clears below, and a kept ability the new feat never offered is silently ignored
		// by every reader of it.
		const options = this.halfFeatOptionsFor(key);
		const first = options[0];
		const featAb = { ...this.host().draft.slotFeatAbility };
		const kept = featAb[key];
		if (first) featAb[key] = kept && options.includes(kept) ? kept : first;
		else delete featAb[key];
		this.host().draft.slotFeatAbility = featAb;
		// §C: a feat swap clears the slot's skill choice-grant picks (stale for the new feat)
		const featSk = { ...this.host().draft.slotFeatSkills };
		delete featSk[key];
		this.host().draft.slotFeatSkills = featSk;
		// §D likewise: the list, ability and spells belong to this instance of the old feat.
		const featSp = { ...this.host().draft.slotFeatSpells };
		delete featSp[key];
		this.host().draft.slotFeatSpells = featSp;
	};
	/** The abilities a FEAT lets you raise by +1 (a half-feat like Grappler / an Epic Boon), or `[]` if
	 *  it is not one. Reads the feat row's `ability_choice`. Keyed by ref as well as by slot, because
	 *  the edit residue asks what the feat the SAVE held offered, not the one the slot holds now. */
	halfFeatOptionsOf = (ref: string | null): Ability[] => {
		if (!ref || ref === ASI) return [];
		return halfFeatAbilities(rowOfType(this.host().graph?.get(ref), 'feat')?.data.ability_choice);
	};
	halfFeatOptionsFor = (key: string): Ability[] => this.halfFeatOptionsOf(this.featRefFor(key));
	setSlotFeatAbility = (key: string, ab: Ability) => {
		this.host().draft.slotFeatAbility = { ...this.host().draft.slotFeatAbility, [key]: ab };
	};
	/** How many of the improvements this character owes are answered — the level slots plus the
	 *  species' one, so the card's counter says the same total the list below it shows. */
	filledSlots = $derived(this.choiceKeys.filter((key) => this.host().draft.slotFeats[key]).length);

	/** The skills and tools a feat lets the player choose — see feat-proficiency-choices.svelte.ts. */
	proficiencies: FeatProficiencyChoices = new FeatProficiencyChoices(() => this.host(), this);
	/**
	 * How many choices the granted origin feat still owes — its unpicked skills, plus its +1 if the
	 * background handed over a half-feat and nothing has been assigned.
	 *
	 * A granted feat asks its questions exactly like a chosen one does, and a question nobody is told
	 * about is a grant silently thrown away: Skilled's three skills never reached the character.
	 */
	originChoicesOwed = $derived.by<number>(() => {
		const ref = this.originFeatRef;
		if (!ref) return 0;
		const skillsOwed = Math.max(
			this.proficiencies.featSkillCountOf(ref) -
				this.proficiencies.slotFeatSkillsFor(ORIGIN_SLOT_KEY).length,
			0,
		);
		const abilityOwed =
			this.halfFeatOptionsFor(ORIGIN_SLOT_KEY).length &&
			!this.host().draft.slotFeatAbility[ORIGIN_SLOT_KEY]
				? 1
				: 0;
		// §D asks two questions of a granted feat as well, and an unanswered one grants no spells at all
		const spellOwed =
			this.spells.featSpellGrantsOf(ref).length && !this.spells.featSpellChoiceFor(ORIGIN_SLOT_KEY)
				? 1
				: 0;
		return skillsOwed + abilityOwed + spellOwed;
	});

	/** The spell list and ability a feat asks for — see feat-spell-choices.svelte.ts. */
	spells: FeatSpellChoices = new FeatSpellChoices(() => this.host(), this);

	// --- per-slot ASI allocation (+2 to one ability, or +1 to two) --------------
	asiBoostFor = (key: string): Partial<Record<Ability, number>> =>
		asiBoost(this.host().draft.slotAsi[key]);
	setAsiShape = (key: string, shape: AsiShape) => {
		const cur = this.host().draft.slotAsi[key] ?? { shape, picks: [] };
		// trim picks to the new shape's cap (switching 1-1 → 2 drops the extra target)
		const picks = cur.picks.slice(0, asiPickCount(shape));
		this.host().draft.slotAsi = { ...this.host().draft.slotAsi, [key]: { shape, picks } };
	};
	toggleAsiPick = (key: string, ab: Ability) => {
		const cur = this.host().draft.slotAsi[key] ?? { shape: '2' as const, picks: [] as Ability[] };
		const picks = toggleCapped(cur.picks, ab, asiPickCount(cur.shape));
		this.host().draft.slotAsi = { ...this.host().draft.slotAsi, [key]: { ...cur, picks } };
	};

	// --- the ability cap an improvement stops at ------------------------------------
	/** RAW, both editions: an ASI or a feat's +1 cannot raise a score above 20 — an Epic Boon's, 30. */
	abilityCapOf = (key: string): number =>
		rowOfType(this.host().graph?.get(this.featRefFor(key) ?? ''), 'feat')?.data.category ===
		FEAT_CATEGORY.epicBoon
			? 30
			: 20;
	/**
	 * Would `amount` of `ab` from this slot pass its cap? Read off the sheet less what the slot already
	 * gives `ab`, so a slot's own pick never blocks itself. The player's to override: Strict blocks,
	 * Free lets it through, like every other cap in the builder.
	 *
	 * shortcut: the sheet's score includes items, so a Belt of Giant Strength blocks an ASI it should
	 * not; upgrade by reading the score before item contributions once the trace marks them.
	 */
	passesAbilityCap = (key: string, ab: Ability, amount: number): boolean => {
		const score = this.host().sheet?.abilities[ab]?.score.value;
		if (score === undefined) return false;
		const given =
			(this.asiBoostFor(key)[ab] ?? 0) + (this.host().draft.slotFeatAbility[key] === ab ? 1 : 0);
		return score - given + amount > this.abilityCapOf(key);
	};
}
