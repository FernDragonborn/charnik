/*
 * The Build (character creation) view-model: one typed, reactive class like CombatVM. Holds the
 * draft choices ($state), derives the assembled Character + its live sheet ($derived via
 * deriveSheet), and saves through the character store. A single shared instance (`build`) is
 * imported by +page.svelte.
 *
 * Rules are applied LENIENTLY (see the "Free" vs "Strict" toggle): point-buy caps only bind in
 * point-buy mode; nothing hard-blocks creation except an empty name. We render what we can and
 * let the player fix the rest — matching the app's "everything doable, nothing enforced to a
 * dead end" stance.
 */
import { toast } from '#lib/toast/toast.ts';
import { FALLBACK_LOCALE, t } from '#lib/i18n/index.ts';
import { content, loadContentStore } from '#lib/content/store.svelte.ts';
import { isRowActive } from '#lib/content/sources.svelte.ts';
import { deriveSheet, type CharacterSheet } from '#lib/character/derive.ts';
import { plugins } from '#lib/effects/plugin-store.svelte.ts';
import type { Character } from '#lib/character/schema.ts';
import { assembleCharacter } from '#lib/character/assemble.ts';
import { saveBuildToStore, openCharacter } from '#lib/character/store.svelte.ts';
import { uniqueCharacterId } from '#lib/character/repository.ts';
import { removeCharacterPhotos, writeCharacterPhoto } from '#lib/character/portrait-files.ts';
import {
	downscalePhoto,
	type PickedPhoto,
	type PortraitSource,
} from '#lib/character/photo.ts';
import { getUserStorage } from '#lib/storage/provider.ts';
import type { LoadedRow, LoadedRowByType } from '#lib/content/loader.ts';
import { openSubclassChoices } from '#lib/build/derive.ts';
import { buildTodos, type BuildTodo } from '#lib/build/build-todos.ts';
import { LevelUpPick } from './level-up-pick.svelte';
import { Inspector, targetForTodo } from './inspector.svelte';
import { ClassRows } from './class-rows.svelte';
import { SkillPicks } from './skill-picks.svelte';
import { MasteryPicks } from './mastery-picks.svelte';
import { FormPicks } from './form-picks.svelte';
import { OptionPicks } from './option-picks.svelte';
import { StartingKitPicks } from './starting-kit-picks.svelte';
import {
	languagesStillToChoose,
	NO_FEATURE_LANGUAGES,
	spokenLanguages,
} from '#lib/character/features.ts';
import { originCantripOptions } from '#lib/character/species-spells.ts';
import { multiclassToolGrants } from '#lib/character/granted-proficiency.ts';
import { parseItemTags } from '#lib/content/item-tags.ts';
import { SpellPicks } from './spell-picks.svelte';
import { splitList, TOOL_ITEM_CATEGORY, type ContentType } from '#lib/content/schemas.ts';
import { app, type SystemId } from '#lib/stores/app.svelte.ts';
import { slugify } from '#lib/util/slug.ts';
import { FeatSlots } from './feat-slots.svelte';
import { AbilityAllocation } from './ability-allocation.svelte';
import { ASI, rowName, rowOfType } from './rows';
import { DraftInventory } from './draft-inventory';
import { setBackground } from './starting-kit';
// the blocks reach these through the view-model they already import, so `rows` stays a leaf nobody
// has to know about to print a name
export { ASI, rowName, rowOfType };
import {
	blankDraft,
	draftFromCharacter,
	selectedRefs,
	allSelectedRefs,
	remapRefs,
	parseDraftState,
	type DraftState,
	type EditContext,
	copyPicks,
} from './draft';
import type { DraftRecord } from '#lib/character/draft-repository.ts';
import { DraftSession } from './draft-session.svelte';
import { DraftHistory } from './draft-history.svelte';
import { isStrictIn, type RuleSection } from '#lib/character/rule-enforcement.ts';
import { BuildGuide } from './guide.svelte';
import { CHAPTER_STATE, readChapters, type ClosedChapter, type GuideChapter } from './guide-steps';
import { parseClassPicks, switchClass, type ClassScopedPicks } from './class-picks-cache';

/** The id a character with no usable name gets. Not copy — an id, and one the user never reads. */
const FALLBACK_SLUG = 'hero';


/**
 * What is left here is the draft itself and the derivations that read all of it. Everything with a
 * narrower job lives beside it: `ClassRows`, `SkillPicks`, `SpellPicks`, `AbilityAllocation`,
 * `FeatSlots`, `DraftInventory`, `DraftSession`, `DraftHistory`, `Inspector`, and the pure model in
 * `draft.ts` / `derive.ts`.
 *
 * **The `bind:`-ed draft is what makes a further split expensive.** It is one `$state` object whose
 * fields are bound across `build/blocks/*`, so moving any of it moves `bind:` surface across the
 * component↔view-model seam — where a broken binding passes every unit test and only the running UI
 * shows it. A carve that moves DERIVATIONS over the draft is cheap; one that moves a bound field is
 * not, and is verified in a driven browser rather than reasoned about.
 */
/** One id for the Create failure, so a disk that stays full replaces its notice rather than stacking
 *  one per press. Same pattern as the draft autosave's. */
const CREATE_FAILED_TOAST = 'build-create-failed';

export class BuildVM {
	// read the shared reactive content store → a live content refresh re-derives options with no reload
	graph = $derived(content.graph);

	// --- draft choices: ONE reactive object (field set defined in DraftState / blankDraft) --------
	draft = $state<DraftState>(blankDraft());

	/** Free takes off a language the rules give; Strict offers no more than the rules leave to choose. */
	toggleLanguage = (ref: string) => {
		const { selectedLanguages, droppedLanguages } = this.draft;
		const strict = isStrictIn(this.draft, 'languages');
		const flipped = (list: string[]) =>
			list.includes(ref) ? list.filter((x) => x !== ref) : [...list, ref];
		if (this.languagesGranted.granted.some((g) => g.row.effectiveId === ref)) {
			if (!strict) this.draft.droppedLanguages = flipped(droppedLanguages);
			return;
		}
		if (this.languagesFull && !selectedLanguages.includes(ref)) {
			toast(
				t('build.notice.strictCapFull', {
					who: '',
					what: t('build.notice.capLanguages'),
					cap: this.languagesGranted.choices,
				}),
			);
			return;
		}
		this.draft.selectedLanguages = flipped(selectedLanguages);
	};
	toggleTool = (id: string) => {
		// granted by the background or by a feat's choice: locked on, and un-picked where it was picked
		if (this.classTools.includes(id) || this.backgroundTools.includes(id) || this.feats.featToolPicks.includes(id)) return;
		this.draft.selectedTools = this.draft.selectedTools.includes(id)
			? this.draft.selectedTools.filter((x) => x !== id)
			: [...this.draft.selectedTools, id];
	};
	/** Carrying, equipping and resolving items — see `draft-inventory`. */
	inventory = new DraftInventory(() => this);

	saving = $state(false);

	load = async () => {
		await loadContentStore(); // populate the shared graph; `this.graph` derives from it
	};

	// --- edit / level-up: hydrate the draft from an existing character --------------------------
	/** Set when editing an existing character (level-up). Save overwrites this id + keeps its play
	 *  state, instead of creating a new character. */
	/** Level-up / edit context, or null when creating a new character. Groups the loaded character's
	 *  identity + play/ui to preserve, and the boosts/feats/spells/skills carried over verbatim (new
	 *  picks at the new level add on top; carried spells/skills lock in Strict edit). */
	edit = $state<EditContext | null>(null);

	/** Reset the draft to a blank new-character state (the BuildVM is a shared singleton, so opening
	 *  "New character" after a level-up must clear the prior edit/hydrated state). Keeps the graph. */
	reset = () => {
		this.editResumed = false;
		this.spellPicks.preparing = false;
		this.edit = null;
		this.levelUp.end();
		this.pickedPhoto = null; // bytes belong to the build they were picked for, not to the next one
		this.draft = blankDraft();
		this.classPicks.clear();
		this.drafts.renew();
		this.history.reset();
		this.inspector.close(); // a pane open on a slot the blank draft does not have
		this.guide.stop();
	};

	/** The unfinished build on disk — autosave, resume, discard. See `draft-session`. */
	drafts = new DraftSession(() => ({
		draft: this.draft,
		classPicks: this.classPicks,
		editing: this.edit?.id ?? null,
		edited: this.edit !== null && (this.history.canUndo || this.editResumed),
	}));

	/** The edit came back from a draft, so it differs from the saved character even before a change. */
	private editResumed = false;

	/** Carry on with an edit left half done: the character is hydrated first, then this draft over it. */
	resumeEdit = (record: DraftRecord): void => {
		this.draft = parseDraftState(record.draft);
		this.classPicks = parseClassPicks(record.classPicks);
		this.drafts.adopt(record);
		this.history.reset();
		this.editResumed = true;
	};

	/** Undo / redo over the draft — see `draft-history`. The page records a step on the autosave's
	 *  debounce, so one settled change is one step. */
	history = new DraftHistory({
		read: () => ({ draft: this.draft, classPicks: [...this.classPicks] }),
		write: (step) => {
			this.draft = step.draft;
			this.classPicks = new Map(step.classPicks);
		}
	});

	/** Resume an unfinished build, cache and all. */
	hydrateDraft = (record: DraftRecord): void => {
		this.editResumed = false;
		this.spellPicks.preparing = false;
		this.edit = null;
		this.levelUp.end();
		this.pickedPhoto = null; // see `reset`
		// parsed, not cast: the record is a file the user can edit and an older Charnik may have written
		this.draft = parseDraftState(record.draft);
		this.classPicks = parseClassPicks(record.classPicks);
		this.drafts.adopt(record);
		this.history.reset();
		this.inspector.close();
		this.guide.stop();
	};

	/** Load an existing character into the draft (for level-up / editing). Straightforward fields map
	 *  directly (via `draftFromCharacter`); abilities become manual (base scores) with boosts carried
	 *  in `hydratedBoosts`, and the existing feats/skills/spells carried for Strict-edit locking. */
	hydrate = (char: Character) => {
		this.editResumed = false;
		this.spellPicks.preparing = false;
		const loaded = draftFromCharacter(char); // restores the per-slot picks (UBUG-13)
		// copied BEFORE the draft takes it: `draftFromCharacter` mints a row id for a save made before
		// rows had one, so reading the character twice would produce two sets of keys
		const settled = structuredClone(loaded);
		this.draft = loaded;
		// This view-model is a singleton, so everything the PREVIOUS build left behind is still here.
		// The portrait is the sharpest of those: `portraitSource` prefers a pick over the stored file,
		// so an abandoned build's face would show on this character AND be written over their own.
		this.pickedPhoto = null;
		// The stash is keyed by class ref alone: left in place, taking a class this character never had
		// hands it the level and the skills another character stashed under that same ref.
		this.classPicks.clear();
		// A new identity for the same reason: the guid in the session belongs to the unfinished build
		// this edit navigated away from, and saving discards whatever guid it is holding.
		this.drafts.renew();
		this.inspector.close();
		this.guide.stop();
		this.levelUp.end();
		this.edit = {
			id: char.id,
			play: char.play,
			ui: char.ui,
			// verbatim: the restored slots re-derive their own share of this, and `abilityBoosts` is
			// where the two are reconciled — see the note there for why it cannot happen at this line
			boosts: { ...char.build.abilityBoosts },
			// slot feats re-derive from the restored slots; carry only NON-slot feats (origin/auto) so
			// they aren't lost. (Feats dedup via Set, so this is belt-and-braces vs the boost double.)
			feats: char.build.feats.filter((f) => !Object.values(char.build.slotPicks.feats).includes(f)),
			featSkills: [...(char.build.featSkills ?? [])],
			skills: new Set(char.build.skills),
			spells: new Set(this.draft.selectedSpells),
			spellFlags: new Map(
				char.build.spells.map((s) => [
					s.spell,
					{ prepared: s.prepared, alwaysPrepared: s.alwaysPrepared },
				]),
			),
			loaded: settled
		};
		this.history.reset();
	};

	// --- content option lists (filtered by the draft's system) -----------------
	// B5: every builder picker (species/class/feat/spell/item/language/subclass/species_option)
	// flows through here, so the two-dimensional source filter (disabled file OR disabled `source`
	// tag, plus the losing side of a resolved collision) is applied at this one choke point — a
	// disabled row must not be offerable for a NEW build, same as it's hidden from the compendium.
	// Reactive: isRowActive reads the reactive source config, so a live toggle re-derives the lists.
	private list<T extends ContentType>(type: T): LoadedRowByType<T>[] {
		if (!this.graph) return [];
		const keep = selectedRefs(this.draft, type); // RV3: never drop a currently-picked ref
		return [...this.graph.list(type, { system: this.draft.system })]
			.filter((r) => isRowActive(r) || keep.has(r.effectiveId))
			.sort((a, b) => rowName(a).localeCompare(rowName(b)));
	}
	speciesList = $derived(this.list('species'));
	backgroundList = $derived(this.list('background'));
	classList = $derived(this.list('class'));
	featList = $derived(this.list('feat'));
	languageList = $derived(this.list('language'));
	itemList = $derived(this.list('item'));
	/** The tools a proficiency can be taken in — items, filtered to the one category that has a
	 *  check behind it, so the pane lists trades and not the whole equipment table. */
	toolList = $derived(this.itemList.filter((r) => r.data.category === TOOL_ITEM_CATEGORY));
	/** Read by the spell picker, which needs the whole pool before it sections it per caster class. */
	spellList = $derived(this.list('spell'));

	row(id: string | null): LoadedRow | undefined {
		return id && this.graph ? this.graph.get(id) : undefined;
	}
	/** Subclasses available for a given class ref (per multiclass row). */
	subclassesFor = (classId: string | null): LoadedRow[] => {
		const cls = this.row(classId);
		if (!cls) return [];
		return this.list('subclass').filter((r) => String(r.data.class_id) === String(cls.id));
	};

	speciesRow = $derived(rowOfType(this.row(this.draft.speciesId), 'species'));
	backgroundRow = $derived(rowOfType(this.row(this.draft.backgroundId), 'background'));

	/** Sub-options (subrace / lineage) for the chosen species, in the draft's edition. */
	speciesOptions = $derived.by(() => {
		const sp = this.speciesRow;
		if (!sp) return [];
		return this.list('species_option').filter((r) => String(r.data.species_id) === String(sp.id));
	});
	speciesOptionRow = $derived(rowOfType(this.row(this.draft.speciesOptionId), 'species_option'));
	speciesSpellAbilities = $derived(
		this.speciesOptionRow?.data.spell_abilities ?? this.speciesRow?.data.spell_abilities ?? [],
	);
	/** The cantrips the origin lets the player choose from (2014 High Elf), by display name. */
	speciesCantripOptions = $derived.by(() => {
		const graph = content.graph;
		const rows = [this.speciesRow, this.speciesOptionRow].filter((row) => row !== undefined);
		return graph
			? originCantripOptions(rows, this.draft.system, graph).sort((a, b) =>
					rowName(a).localeCompare(rowName(b)),
				)
			: [];
	});
	/** The CONTENT's own word for this choice ("Subrace" 2014, "Elven Lineage" 2024), in the reader's
	 *  language: its own `option_label_<locale>` cell, the English cell for an English reader, else
	 *  the catalog's word for the option's kind, so a Ukrainian page does not head a pick in English. */
	speciesOptionLabel = $derived.by(() => {
		const data = this.speciesOptions[0]?.data;
		if (!data) return t('build.spec.lineageFallback');
		const locale = app.activeLocale;
		const cells: Record<string, unknown> = data;
		const own = cells[`option_label_${locale}`];
		if (typeof own === 'string' && own) return own;
		if (data.option_label && locale === FALLBACK_LOCALE) return data.option_label;
		return t(`speciesOptionKind.${data.kind}`);
	});
	/** Pick a species; clears the now-stale sub-option + free-boost choices. */
	pickSpecies = (id: string | null) => {
		this.draft.speciesId = id;
		this.draft.speciesOptionId = null;
		this.draft.speciesSpellAbility = null;
		this.draft.speciesCantrip = null;
		this.draft.speciesBoostPicks = [];
	};
	pickBackground = (id: string | null) => setBackground(this.draft, id);

	// --- the edition this character is built in --------------------------------
	/**
	 * The row a pick becomes in `system`: itself when it is there, else the row of the same type and
	 * id the other edition ships (a 5e Rogue is the 5.5e Rogue's counterpart), else
	 * nothing. A ref that resolves to nothing at all stays as it is — that pick is already broken,
	 * and switching is not what broke it.
	 */
	private counterpartIn(system: SystemId, ref: string): { row: LoadedRow | null; ref: string } {
		const row = this.graph?.get(ref);
		if (!row || row.systems.includes(system)) return { row: row ?? null, ref };
		const there = this.graph
			?.list(row.type)
			.find((r) => r.id === row.id && r.systems.includes(system));
		return { row: there ?? null, ref: there?.effectiveId ?? ref };
	}

	/** What switching to `system` would drop: every pick with no counterpart in that edition. */
	picksLostBySwitching = (system: SystemId): { type: ContentType; ref: string; name: string }[] => {
		const graph = this.graph;
		if (!graph) return [];
		return allSelectedRefs(this.draft).flatMap(({ type, ref }) => {
			const row = graph.get(ref);
			return row && !this.counterpartIn(system, ref).row
				? [{ type, ref, name: rowName(row) }]
				: [];
		});
	};

	/**
	 * Change the edition, taking the picks the new one has no row for with it.
	 *
	 * Leaving them in place is what made a 5e Half-Elf keep applying its +1/+1 after a flip to 5.5e:
	 * the species still RESOLVED by id, so the boost was still allocated, while the chips that let
	 * you see or clear it were gone with the edition that offered them. A pick the current edition
	 * cannot show is a pick nobody can undo.
	 */
	switchSystem = (system: SystemId) => {
		const dropped = new Set(this.picksLostBySwitching(system).map((p) => p.ref));
		this.draft.system = system;
		remapRefs(this.draft, (_type, ref) => this.counterpartIn(system, ref).ref);
		if (!dropped.size) return;
		if (this.draft.speciesId && dropped.has(this.draft.speciesId)) this.pickSpecies(null);
		if (this.draft.speciesOptionId && dropped.has(this.draft.speciesOptionId))
			this.draft.speciesOptionId = null;
		if (this.draft.backgroundId && dropped.has(this.draft.backgroundId)) this.pickBackground(null);
		this.draft.classes.forEach((row, i) => {
			if (row.subclassId && dropped.has(row.subclassId)) this.classRows.setSubclass(i, null);
			// through `switchClass`, so the row's slot picks and its stash are handled the one way
			if (row.classId && dropped.has(row.classId)) switchClass(this.draft, i, null, this.classPicks);
		});
		for (const [key, ref] of Object.entries(this.draft.slotFeats))
			if (dropped.has(ref)) this.feats.setSlotFeat(key, '');
		this.draft.selectedLanguages = this.draft.selectedLanguages.filter((r) => !dropped.has(r));
		this.draft.selectedSpells = this.draft.selectedSpells.filter((r) => !dropped.has(r));
		this.draft.inventory = this.draft.inventory.filter((i) => !dropped.has(i.item));
	};

	// --- what a played character has already settled ---------------------------------------------
	/**
	 * The draft as the level-up loaded it, when Strict says those decisions are made — `null` while
	 * creating a character, and `null` in Free, which lifts every lock here.
	 *
	 * A level-up ADDS levels to a character that has been played. Re-picking its species or unmaking
	 * the class it reached level 5 in is not levelling up, it is rewriting history — which is exactly
	 * what Free is for, on the section or on the whole character.
	 */
	settledIn = (section: RuleSection): DraftState | null =>
		this.edit && isStrictIn(this.draft, section) ? this.edit.loaded : null;

	// --- multiclass rows -------------------------------------------------------
	/** Which class each row holds, at what level, and the guards over changing that — see
	 *  class-rows.svelte.ts. */
	// annotated, unlike its siblings: `classRow` below reads back out of it, so leaving the type to be
	// inferred asks TypeScript for a member of BuildVM while it is still working out what BuildVM is
	classRows: ClassRows = new ClassRows(() => this);
	/** Class-scoped picks by class ref, for as long as this draft lives. */
	classPicks = new Map<string, ClassScopedPicks>();
	classRow = $derived(rowOfType(this.row(this.classRows.primaryClassId), 'class'));
	/** Which class gains the level a level-up places — see level-up-pick.svelte.ts. */
	levelUp: LevelUpPick = new LevelUpPick(() => this);

	/** Which spells are chosen, and the Strict caps over them — see spell-picks.svelte.ts. */
	spellPicks = new SpellPicks(() => this);

	/** What the character speaks without picking it — the edition's rule, the species, the classes'
	 *  features (Druidic, Thieves' Cant) — and how many more are theirs to choose. */
	languagesGranted = $derived(
		this.graph
			? spokenLanguages(this.graph, this.draft, {
					species: this.speciesRow,
					speciesOption: this.speciesOptionRow,
					background: this.backgroundRow,
				})
			: NO_FEATURE_LANGUAGES,
	);
	languagesOwed = $derived(languagesStillToChoose(this.languagesGranted, this.draft.selectedLanguages));
	/** Strict has no choice of a language left to give. */
	languagesFull = $derived(isStrictIn(this.draft, 'languages') && this.languagesOwed === 0);
	/** Is this granted language taken off? Strict gives back what the rules give. */
	isLanguageDropped = (ref: string): boolean =>
		!isStrictIn(this.draft, 'languages') && this.draft.droppedLanguages.includes(ref);
	/** Tools the background grants outright — always proficient, never a pick, exactly like the
	 *  skills beside them in the same row. */
	backgroundTools = $derived(splitList(this.backgroundRow?.data.tools));
	classGrantedTools = $derived(multiclassToolGrants(this.draft.classes.map((entry) => entry.classId), this.graph));
	activeClassToolPicks = $derived(Object.fromEntries(
		this.draft.classes.slice(1).flatMap(({ classId }) => {
			const picks = classId ? this.draft.classToolPicks[classId] : undefined;
			return classId && picks?.some(Boolean) ? [[classId, picks]] : [];
		})
	));
	classTools = $derived([...this.classGrantedTools, ...Object.values(this.activeClassToolPicks).flat().filter(Boolean)]);
	classToolSlots = $derived(this.draft.classes.slice(1).flatMap(({ classId }) => {
		const row = rowOfType(this.row(classId), 'class');
		if (!row) return [];
		return splitList(row.data.multiclass_tool_choices).map((tag, index) => {
			const picked = this.activeClassToolPicks[row.effectiveId]?.[index] ?? '';
			const options = this.toolList.filter((tool) =>
				tool.id !== tag && parseItemTags(tool.data.tags).has(tag) &&
				(tool.id === picked || (!this.ownedTools.includes(tool.id) && !this.feats.featToolPicks.includes(tool.id)))
			);
			return { row, index, picked, options };
		});
	}));
	setClassTool = (ref: string, index: number, id: string) => {
		const slot = this.classToolSlots.find((slot) => slot.row.effectiveId === ref && slot.index === index);
		if (!slot || (id && !slot.options.some((tool) => tool.id === id))) return;
		const picks = [...(this.draft.classToolPicks[ref] ?? [])];
		while (picks.length <= index) picks.push('');
		picks[index] = id;
		this.draft.classToolPicks[ref] = picks;
	};
	/** The tools this character holds apart from any feat's choice — what such a choice must not
	 *  spend a pick on again. */
	ownedTools = $derived([...new Set([
		...this.backgroundTools, ...this.draft.selectedTools, ...this.classTools,
	])]);

	/** Skill proficiencies and expertise — the class list, the background's grants, and the two capped
	 *  pickers over them. See skill-picks.svelte.ts. */
	skillPicks: SkillPicks = new SkillPicks(() => this);

	/** Weapon mastery: the kinds of weapon this character has drilled, capped by the class's own
	 *  ladder — see mastery-picks.svelte.ts. 2024 only. */
	masteryPicks: MasteryPicks = new MasteryPicks(() => this);

	/** Forms chosen ahead of time (2024 Wild Shape's Known Forms) — see form-picks.svelte.ts. */
	formPicks: FormPicks = new FormPicks(() => this);

	/** What a class feature has the character choose (a Pact Boon) — see option-picks.svelte.ts. */
	optionPicks: OptionPicks = new OptionPicks(() => this);
	kit: StartingKitPicks = new StartingKitPicks(() => this);

	/** Feat / ASI slots (which levels grant one, what fills it, the choices it then asks for) — see
	 *  feats.svelte.ts. */
	feats: FeatSlots = new FeatSlots(() => this);
	/** Ability scores + every boost layered on them — see ability-allocation.svelte.ts. Read as
	 *  `b.abilities.*`: unlike the combat subsystems this one has a single consumer component, so it
	 *  is addressed directly instead of behind a dozen forwarding accessors. */
	abilities = new AbilityAllocation(() => this);

	// --- assembled character + live sheet --------------------------------------
	/** Carried over from a loaded character (level-up), else the auto origin feat. */
	private get carriedFeats(): string[] {
		if (this.edit) return this.edit.feats;
		return this.feats.originFeatRef ? [this.feats.originFeatRef] : [];
	}

	/** The species' casting answers, each kept only while the origin still asks it: a cantrip from
	 *  its list, and an ability from its own (the first when none was picked). */
	private speciesCastingAnswers = $derived.by(() => {
		const { speciesCantrip, speciesSpellAbility } = this.draft;
		const cantripAsked = this.speciesCantripOptions.some((s) => s.effectiveId === speciesCantrip);
		return {
			speciesCantrip: cantripAsked ? (speciesCantrip ?? undefined) : undefined,
			speciesSpellAbility:
				speciesSpellAbility && this.speciesSpellAbilities.includes(speciesSpellAbility)
					? speciesSpellAbility
					: this.speciesSpellAbilities[0],
		};
	});

	assembled = $derived.by<Character>(() => {
		const build = {
			name: this.draft.name || t('build.unnamed'),
			// the file, not the bytes: a portrait picked this session is written when the character gets
			// a folder, and `save` puts its name here (and on the draft) once it has one
			photo: this.draft.photo ?? undefined,
			species: this.draft.speciesId ?? undefined,
			// only persist the sub-option if it's valid for the chosen species (guards a stale pick)
			speciesOption: this.speciesOptions.some((o) => o.effectiveId === this.draft.speciesOptionId)
				? (this.draft.speciesOptionId ?? undefined)
				: undefined,
			background: this.draft.backgroundId ?? undefined,
			...this.speciesCastingAnswers,
			classes: this.draft.classes
				.flatMap((c) =>
					c.classId
						? [{
								// the row id travels with the row: `slotPicks` is keyed by it, so a level-up
								// that minted fresh ids would restore every slot under a key nothing looks up
								rowId: c.rowId,
								class: c.classId,
								level: c.level,
								subclass: c.subclassId ?? undefined
							}]
						: [],
				),
			abilities: { ...this.draft.abilities },
			// dropped rather than cast: a `Partial` asserted to be total is a lie about the six keys,
			// and only the abilities that were actually boosted belong in the saved record
			abilityBoosts: Object.fromEntries(
				Object.entries(this.abilities.abilityBoosts).flatMap(([ab, n]) => (n ? [[ab, n]] : []))
			),
			skills: [...new Set([...this.skillPicks.autoSkills, ...this.skillPicks.activeSkills])],
			// §C feat-granted skills (Skilled) kept in their OWN field so the class-skill cap counter isn't
			// inflated on edit; carried verbatim on edit (like abilityBoosts) + new slot picks on top
			featSkills: [...new Set([...(this.edit?.featSkills ?? []), ...this.feats.featSkillPicks])],
			// the species' own skill grant, in its own field for the same reason featSkills is in one
			speciesSkills: [...this.skillPicks.speciesSkillPicks],
			// §D: the list + casting ability each spell-teaching feat was answered with. Derived from the
			// slots alone (not carried from the edit like featSkills): a slot that still holds the feat
			// still holds its answer, and one that no longer does has no question to answer.
			featSpells: this.feats.featSpellPicks.map((p) => ({ ...p })),
			expertise: this.draft.expertise.filter((s) => this.skillPicks.isProficient(s)),
			masteries: [...this.masteryPicks.picks],
			// the draft's own picks, untrimmed: what is ELIGIBLE is read off the sheet this character
			// assembles into, and a question about the sheet must not depend on its own answer. The
			// play sheet offers only the picks a level still allows.
			forms: copyPicks(this.draft.forms),
			// a feature's choice, and the option a feat slot took INSTEAD of a feat (Blessed Warrior)
			options: { ...this.optionPicks.picks, ...this.feats.slotOptionPicks },
			saves: this.classRow?.data.saves ?? [],
			// origin feat (auto) + each filled slot that holds a real feat (ASI is not a feat — its
			// ability boost flows through abilityBoosts instead, and an option taken instead of a feat
			// is an option). Every slot, not the class levels': a granted feat is as taken as one bought.
			feats: [...new Set([...this.carriedFeats, ...this.feats.slotFeatRefs])],
			// persist the per-slot picks so a later level-up restores filled slots (UBUG-13)
			slotPicks: {
				feats: { ...this.draft.slotFeats },
				asi: { ...this.draft.slotAsi },
				featAbility: { ...this.draft.slotFeatAbility },
				featSkills: { ...this.draft.slotFeatSkills },
				featSpells: { ...this.draft.slotFeatSpells }
			},
			languages: [...this.draft.selectedLanguages],
			droppedLanguages: [...this.draft.droppedLanguages],
			tools: [...new Set([...this.backgroundTools, ...this.draft.selectedTools, ...this.feats.featToolPicks])],
			classToolPicks: Object.keys(this.activeClassToolPicks).length ? this.activeClassToolPicks : undefined,
			customLanguages: [...this.draft.customLanguages],
			customTools: [...this.draft.customTools],
			inventory: this.draft.inventory.map((i) => ({ ...i })),
			// A spell the character ALREADY had keeps the flags it had: unpreparing one is the player's
			// decision and an always-prepared domain spell is the class's, and recomputing both from the
			// level re-prepared what they put away and demoted what they never chose — which also moved
			// the prepared tally against `preparedCap`. The default is for a NEWLY picked spell only:
			// cantrips are always-prepared, leveled spells start prepared (tweak in the Spellbook).
			spells: this.draft.selectedSpells.flatMap<Character['build']['spells'][number]>((ref) => {
				const had = this.edit?.spellFlags.get(ref);
				const book = this.draft.spellbook[ref];
				if (book) {
					const held = this.draft.classes.some(({ classId, subclassId }) => classId === book.caster || subclassId === book.caster);
					if (!held) return [];
					const { prepared, ...spellbook } = book;
					return [{ spell: ref, prepared, alwaysPrepared: had?.alwaysPrepared ?? false, spellbook }];
				}
				if (had) return [{ spell: ref, ...had }];
				const lvl = Number(rowOfType(this.graph?.get(ref), 'spell')?.data.level ?? 0);
				return [{ spell: ref, prepared: lvl > 0, alwaysPrepared: lvl === 0 }];
			}),
			notes: this.draft.notes
		};
		// editing keeps the original id + play/ui; creating derives a fresh id from the name
		return assembleCharacter(build, {
			id: this.edit?.id ?? (slugify(this.draft.name) || FALLBACK_SLUG),
			system: this.draft.system,
			strict: this.draft.strict,
			ruleOverrides: this.draft.ruleOverrides,
			shortRestMode: this.draft.shortRestMode,
			play: this.edit?.play ?? null,
			startingCoins: this.kit.coins,
			ui: this.edit?.ui ?? null
		});
	});
	sheet = $derived.by<CharacterSheet | null>(() => {
		void plugins.version; // a plugin enable/disable re-derives the preview live
		return this.graph ? deriveSheet(this.assembled, this.graph, isRowActive) : null;
	});

	// --- the inspector (right pane) -------------------------------------------------------------
	/** The choice currently open in the right pane, and the flow that commits it. */
	inspector = new Inspector(() => this);

	/**
	 * The sheet `mutate` would produce — the real pipeline, run on a view-model of its own.
	 *
	 * Running the REAL pipeline is the point: a hand-written "what a background gives you" summary
	 * would drift from what the engine actually applies, and the drift would be invisible.
	 *
	 * It is a SEPARATE view-model rather than this one trial-mutated and put back. Mutating this one
	 * meant writing `$state` from inside a `$derived` (`Inspector.changes`), which `ui.md` forbids
	 * and Svelte guards against — and it meant the restore had to be perfect, which it was not: a
	 * snapshot that is not a copy made every preview permanent outside the browser. A draft nobody
	 * else holds cannot be restored wrongly, because it is never put back.
	 *
	 * The clone is explicit for the reason `draft-history` states: `$state.snapshot` copies a PROXY,
	 * and outside the browser there is none, so it hands back the object itself.
	 *
	 * Deliberately expensive (a full `deriveSheet` over a copied draft) — call it for the ONE option a
	 * player is reading, never per row of a list.
	 */
	previewSheet = (mutate: (trial: BuildVM) => void): CharacterSheet | null => {
		// ONE throwaway view-model, reused. A fresh one per call mints a GUID, a history and a
		// storage-capable draft session, none of which a trial has any use for — and this runs again
		// on every keystroke anywhere in the draft while an option is being read.
		const trial = (this.trialVM ??= new BuildVM());
		// the graph is taken, never re-derived: a preview must read the same content this view-model
		// does, including a graph handed in directly rather than loaded from the shared store
		trial.graph = this.graph;
		trial.draft = structuredClone($state.snapshot(this.draft));
		trial.edit = this.edit;
		// the cache too: taking a class hands back what that class owned, so a preview that ignored it
		// would show a swap costing picks the real one keeps. Deep, because `restoreClassPicks` writes
		// the stashed slot maps into the trial draft — a shallow copy hands it the real ones.
		trial.classPicks = new Map(
			[...this.classPicks].map(([ref, picks]) => [ref, structuredClone(picks)]),
		);
		mutate(trial);
		return trial.sheet;
	};
	private trialVM: BuildVM | null = null;

	// --- what is still unfinished ----------------------------------------------------------------
	/** Every empty required field, in fix-it order — the "still to do" bar, each line a link into the
	 *  inspector. Built at ANY starting level: each level's subclass and feat slot is its own line. */
	todos = $derived.by<BuildTodo[]>(() =>
		buildTodos({
			name: this.draft.name,
			method: this.draft.method,
			strict: isStrictIn(this.draft, 'spells'), // its one Strict-only line is a spell list over its cap
			hasSpecies: !!this.draft.speciesId,
			needsSpeciesOption: this.speciesOptions.length > 0 && !this.draft.speciesOptionId,
			hasBackground: !!this.draft.backgroundId,
			levelOwed: this.levelUp.owed ? this.levelUp.to : null,
			hasClass: !!this.classRows.primaryClassId,
			openSubclasses: this.openSubclasses,
			pointsLeft: this.abilities.pointsLeft,
			languagesOwed: { count: this.languagesOwed, required: !this.edit && isStrictIn(this.draft, 'languages') },
			classToolsOwed: this.classToolSlots.filter((slot) => !slot.picked && slot.options.length).length,
			arrayUnassigned: this.abilities.arrayUnassigned,
			backgroundBoostsOwed: this.abilities.backgroundBoostsOwed,
			asiPicksOwed: this.abilities.asiPicksOwed,
			classSkillCount: this.skillPicks.classSkillCount,
			skillChosenCount: this.skillPicks.chosenCount,
			openFeatSlots: this.feats.openFeatSlots,
			speciesSkillsOwed: this.skillPicks.speciesSkillsOwed,
			masteriesOwed: Math.max(this.masteryPicks.cap - this.masteryPicks.picks.length, 0),
			formsOwed: this.formPicks.owed,
			optionsOwed: this.optionPicks.owed,
			originFeat: {
				name: rowName(this.row(this.feats.originFeatRef)),
				owed: this.feats.originChoicesOwed,
			},
			kitsOwed: this.kit.kitsOwed,
			kitPicksOwed: this.kit.picksOwed,
			spellPicker: this.spellPicks.picker
		})
	);

	openSubclasses = $derived(
		this.graph
			? openSubclassChoices(
					this.draft.classes,
					this.graph,
					(r) => rowName(r),
					(classId) => this.subclassesFor(classId).length > 0
				)
			: []
	);

	/** The inspector target that fixes a todo — so clicking the line opens the control, not a page. */
	todoTarget = targetForTodo;
	/** Follow a todo's link: its pane, on the very list it is about. */
	openTodo = (todo: BuildTodo, inspector: Inspector = this.inspector) => {
		const target = targetForTodo(todo);
		if (!target) return;
		if (todo.profileId) {
			this.spellPicks.profileId = todo.profileId;
			this.spellPicks.preparing = todo.prepareSpells ?? false;
		}
		inspector.open(target);
	};

	/** Blocking todos — what stands between the draft and a playable character, and the ONLY gate on
	 *  creating one. Each carries the inspector target that resolves it (`todoTarget`). */
	blocking = $derived(this.todos.filter((t) => t.required));
	/** The rest — worth doing, never in the way of creating the character. */
	nudges = $derived(this.todos.filter((t) => !t.required));
	canCreate = $derived(this.blocking.length === 0);

	/** The walk through the character's chapters, one inspector target at a time (`guide.svelte.ts`). */
	guide = new BuildGuide();
	/** Why a chapter has nothing to open: the class it follows from is not chosen, the class has no spell
	 *  list, the character has started already and takes no starting kit. */
	closedChapter = (chapter: GuideChapter): ClosedChapter | null => {
		if (chapter !== 'skills' && chapter !== 'spells' && chapter !== 'equipment') return null;
		if (!this.classRows.primaryClassId) return CHAPTER_STATE.waitsForClass;
		const isEmpty = {
			skills: false,
			spells: !this.spellPicks.picker.length,
			equipment: !!this.edit || !this.kit.kits.length,
		}[chapter];
		return isEmpty ? CHAPTER_STATE.notNeeded : null;
	};
	guideChapters = $derived(readChapters(this.todos, this.guide.step, this.closedChapter));
	startGuide = () => this.#openStep(this.guide.start(this.todos));
	guideNext = () => this.#openStep(this.guide.goNext(this.todos));
	guideBack = () => this.#openStep(this.guide.goBack((chapter) => this.closedChapter(chapter) !== null));
	guideChapter = (chapter: GuideChapter) =>
		this.#openStep(this.guide.openChapter(chapter, this.todos));
	#openStep(step: BuildTodo | null): void {
		if (step) this.openTodo(step);
	}

	/** A portrait the player picked but has not saved: downscaled bytes with nowhere to land yet,
	 *  because a character has no folder until it is created. Cleared once written. */
	pickedPhoto = $state<PickedPhoto | null>(null);

	/** What the sheet's portrait shows: the unsaved pick if there is one, else the file an EDITED
	 *  character already has. A new build has neither until it is saved. */
	portraitSource = $derived.by<PortraitSource | null>(() => {
		if (this.pickedPhoto) return { kind: 'picked', photo: this.pickedPhoto };
		const name = this.draft.photo;
		return this.edit && name ? { kind: 'stored', id: this.edit.id, name } : null;
	});

	/** Take the file the picker handed over: downscale it now (a phone photo is megabytes, and the
	 *  sheet shows a thumbnail), then hold the bytes until the character has somewhere to keep them.
	 *  Returns false when the file is not an image this webview can decode — the caller says so. */
	setPhoto = async (file: Blob): Promise<boolean> => {
		try {
			this.pickedPhoto = await downscalePhoto(file);
			return true;
		} catch {
			return false;
		}
	};

	/** The way out of having a portrait. The file (if any) goes at the next save, so removing one and
	 *  then abandoning the edit leaves the saved character untouched. */
	clearPhoto = () => {
		this.pickedPhoto = null;
		this.draft.photo = null;
	};

	/** Write a picked portrait beside the character being saved, and put its NAME in the save. The
	 *  portrait it replaces, or a cleared one, goes only once that save has landed
	 *  (`dropUnnamedPhotos`): until then it is the file the character on disk still names. */
	private async persistPhoto(character: Character): Promise<void> {
		if (!this.pickedPhoto) return;
		const name = await writeCharacterPhoto(getUserStorage(), character.id, this.pickedPhoto);
		character.build.photo = name;
		this.draft.photo = name;
		this.pickedPhoto = null;
	}

	/** The folder never keeps a portrait nothing references. */
	private dropUnnamedPhotos = (character: Character): Promise<void> =>
		removeCharacterPhotos(getUserStorage(), character.id, character.build.photo ?? null);

	save = async (): Promise<string | null> => {
		if (!this.canCreate) return null;
		this.saving = true;
		try {
			const character = this.assembled;
			// new character: start play HP at max so it's playable immediately, AND stamp a
			// collision-free id (slug + suffix) so two same-named builds don't overwrite (D14).
			// Editing/level-up: keep the existing id + play state (HP, effects, spent slots…).
			if (!this.edit) {
				character.id = await uniqueCharacterId(getUserStorage(), slugify(this.draft.name) || FALLBACK_SLUG);
				character.play.hp.current = this.sheet?.maxHp.value ?? 0;
			}
			await this.persistPhoto(character);
			if (!(await saveBuildToStore(character))) return null;
			await this.dropUnnamedPhotos(character);
			// the draft became a character, so the unfinished copy has nothing left to be — and the
			// session retires it, or the autosave landing after Create (the photo write above is itself
			// a draft mutation, which arms one) writes it back and resurrects it in the roster
			await this.drafts.discard();
			// make the freshly-created character the active one so Combat opens IT, not the demo
			await openCharacter(character.id);
			return character.id;
		} catch (e) {
			// a full disk, a renamed data folder, a permission error — the one button that creates a
			// character used to answer a rejected promise into an `onclick`: no toast, no error, and
			// "Saving…" back to "Create" as if nothing had been asked of it
			toast(t('build.notice.createFailed'), {
				id: CREATE_FAILED_TOAST,
				description: e instanceof Error ? e.message : String(e),
			});
			return null;
		} finally {
			this.saving = false;
		}
	};

}

/** The single shared Build view-model instance. */
export const build = new BuildVM();
