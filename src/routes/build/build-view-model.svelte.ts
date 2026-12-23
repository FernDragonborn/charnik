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
import { OwedChoices } from './owed-choices.svelte';
import { EditionSwitch } from './edition-switch.svelte';
import { PortraitPick } from './portrait-pick.svelte';
import { ToolPicks } from './tool-picks.svelte';
import { LanguagePicks } from './language-picks.svelte';
import { OriginPicks } from './origin-picks.svelte';
import { toast } from '#lib/toast/toast.ts';
import { t } from '#lib/i18n/index.ts';
import { content, loadContentStore } from '#lib/content/store.svelte.ts';
import { isRowActive } from '#lib/content/sources.svelte.ts';
import { deriveSheet, type CharacterSheet } from '#lib/character/derive.ts';
import { plugins } from '#lib/effects/plugin-store.svelte.ts';
import type { Character } from '#lib/character/schema.ts';
import { saveBuildToStore, openCharacter } from '#lib/character/store.svelte.ts';
import { uniqueCharacterId } from '#lib/character/repository.ts';

import { getUserStorage } from '#lib/storage/provider.ts';
import type { LoadedRow, LoadedRowByType } from '#lib/content/loader.ts';

import { LevelUpPick } from './level-up-pick.svelte';
import { Inspector } from './inspector.svelte';
import { ClassRows } from './class-rows.svelte';
import { SkillPicks } from './skill-picks.svelte';
import { MasteryPicks } from './mastery-picks.svelte';
import { FormPicks } from './form-picks.svelte';
import { OptionPicks } from './option-picks.svelte';
import { StartingKitPicks } from './starting-kit-picks.svelte';

import { SpellPicks } from './spell-picks.svelte';
import { type ContentType } from '#lib/content/schemas.ts';

import { characterOfDraft, FALLBACK_SLUG } from './draft-character';
import { slugify } from '#lib/util/slug.ts';
import { FeatSlots } from './feat-slots.svelte';
import { AbilityAllocation } from './ability-allocation.svelte';
import { ASI, rowName, rowOfType } from './rows';
import { DraftInventory } from './draft-inventory';

// the blocks reach these through the view-model they already import, so `rows` stays a leaf nobody
// has to know about to print a name
export { ASI, rowName, rowOfType };
import { blankDraft, draftFromCharacter, type DraftState, type EditContext } from './draft';
import { parseDraftState } from './draft-schema';
import { selectedRefs } from './draft-refs';
import type { DraftRecord } from '#lib/character/draft-repository.ts';
import { DraftSession } from './draft-session.svelte';
import { DraftHistory } from './draft-history.svelte';
import { isStrictIn, type RuleSection } from '#lib/character/rule-enforcement.ts';
import { BuildGuide } from './guide.svelte';

import { parseClassPicks, type ClassScopedPicks } from './class-picks-cache';

/** One id for the Create failure, so a disk that stays full replaces its notice rather than stacking
 *  one per press. Same pattern as the draft autosave's. */
const CREATE_FAILED_TOAST = 'build-create-failed';

/**
 * The draft itself, the content lists filtered to it, and what loading, previewing and saving do with
 * all of it. Everything with a narrower job is a class of its own composed here, each reading this one
 * through an accessor; the pure model is in `draft.ts` / `draft-character.ts`.
 *
 * **The `bind:`-ed draft is what makes a further split expensive.** It is one `$state` object whose
 * fields are bound across `build/blocks/*`, so moving any of it moves `bind:` surface across the
 * component↔view-model seam — where a broken binding passes every unit test and only the running UI
 * shows it. A carve that moves DERIVATIONS over the draft is cheap; one that moves a bound field is
 * not, and is verified in a driven browser rather than reasoned about.
 */
export class BuildVM {
	// read the shared reactive content store → a live content refresh re-derives options with no reload
	graph = $derived(content.graph);

	// --- draft choices: ONE reactive object (field set defined in DraftState / blankDraft) --------
	draft = $state<DraftState>(blankDraft());

	/** What the character speaks — see language-picks.svelte.ts. */
	languages: LanguagePicks = new LanguagePicks(() => this);

	/** Tool proficiencies — see tool-picks.svelte.ts. */
	tools: ToolPicks = new ToolPicks(() => this);
	/** Carrying, equipping and resolving items — see `draft-inventory`. */
	inventory = new DraftInventory(() => this);

	saving = $state(false);

	load = async () => {
		await loadContentStore(); // populate the shared graph; `this.graph` derives from it
	};

	// --- edit / level-up: hydrate the draft from an existing character --------------------------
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
		this.portrait.pickedPhoto = null; // bytes belong to the build they were picked for, not to the next one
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
		},
	});

	/** Resume an unfinished build, cache and all. */
	hydrateDraft = (record: DraftRecord): void => {
		this.editResumed = false;
		this.spellPicks.preparing = false;
		this.edit = null;
		this.levelUp.end();
		this.portrait.pickedPhoto = null; // see `reset`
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
		const loaded = draftFromCharacter(char); // restores the per-slot picks
		// copied BEFORE the draft takes it: `draftFromCharacter` mints a row id for a save made before
		// rows had one, so reading the character twice would produce two sets of keys
		const settled = structuredClone(loaded);
		this.draft = loaded;
		// This view-model is a singleton, so everything the PREVIOUS build left behind is still here.
		// The portrait is the sharpest of those: `portraitSource` prefers a pick over the stored file,
		// so an abandoned build's face would show on this character AND be written over their own.
		this.portrait.pickedPhoto = null;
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
			loaded: settled,
		};
		this.history.reset();
	};

	// --- content option lists (filtered by the draft's system) -----------------
	// B5: every builder picker (species/class/feat/spell/item/language/subclass/species_option)
	// flows through here, so the two-dimensional source filter (disabled file OR disabled `source`
	// tag, plus the losing side of a resolved collision) is applied at this one choke point — a
	// disabled row must not be offerable for a NEW build, same as it's hidden from the compendium.
	// Reactive: isRowActive reads the reactive source config, so a live toggle re-derives the lists.
	list<T extends ContentType>(type: T): LoadedRowByType<T>[] {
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

	/** Species, its sub-option and background — see origin-picks.svelte.ts. */
	origin: OriginPicks = new OriginPicks(() => this);

	/** Changing the edition under a draft — see edition-switch.svelte.ts. */
	edition: EditionSwitch = new EditionSwitch(() => this);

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
	assembled = $derived.by<Character>(() => characterOfDraft(this));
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

	/** What is still unfinished, and the guided walk through it — see owed-choices.svelte.ts. */
	owed: OwedChoices = new OwedChoices(() => this);

	/** The walk through the character's chapters, one inspector target at a time (`guide.svelte.ts`). */
	guide = new BuildGuide();

	/** The portrait picked and not saved yet — see portrait-pick.svelte.ts. */
	portrait: PortraitPick = new PortraitPick(() => this);

	save = async (): Promise<string | null> => {
		if (!this.owed.canCreate) return null;
		this.saving = true;
		try {
			const character = this.assembled;
			// new character: start play HP at max so it's playable immediately, AND stamp a
			// collision-free id (slug + suffix) so two same-named builds don't overwrite (D14).
			// Editing/level-up: keep the existing id + play state (HP, effects, spent slots…).
			if (!this.edit) {
				character.id = await uniqueCharacterId(
					getUserStorage(),
					slugify(this.draft.name) || FALLBACK_SLUG,
				);
				character.play.hp.current = this.sheet?.maxHp.value ?? 0;
			}
			await this.portrait.persistPhoto(character);
			if (!(await saveBuildToStore(character))) return null;
			await this.portrait.dropUnnamedPhotos(character);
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
