/*
 * What stands between the draft and a finished character: every choice still to make, in the order to
 * make it, what each one opens, and the guided walk over the chapters they belong to.
 */
import { openSubclassChoices } from '#lib/build/derive.ts';
import { buildTodos, type BuildTodo } from '#lib/build/build-todos.ts';
import { Inspector, targetForTodo } from './inspector.svelte';
import { rowName } from './rows';
import { isStrictIn } from '#lib/character/rule-enforcement.ts';
import { CHAPTER_STATE, readChapters, type ClosedChapter, type GuideChapter } from './guide-steps';
import type { BuildVM } from './build-view-model.svelte';

/** What this needs of the view-model around it, picked off the class so the two cannot drift apart. */
export type OwedChoicesHost = Pick<
	BuildVM,
	| 'abilities'
	| 'classRows'
	| 'draft'
	| 'edit'
	| 'feats'
	| 'formPicks'
	| 'graph'
	| 'guide'
	| 'inspector'
	| 'kit'
	| 'languages'
	| 'levelUp'
	| 'masteryPicks'
	| 'optionPicks'
	| 'origin'
	| 'row'
	| 'skillPicks'
	| 'spellPicks'
	| 'subclassesFor'
	| 'tools'
>;

export class OwedChoices {
	constructor(private host: () => OwedChoicesHost) {}

	// --- what is still unfinished ----------------------------------------------------------------
	/** Every empty required field, in fix-it order — the "still to do" bar, each line a link into the
	 *  inspector. Built at ANY starting level: each level's subclass and feat slot is its own line. */
	todos = $derived.by<BuildTodo[]>(() =>
		buildTodos({
			name: this.host().draft.name,
			method: this.host().draft.method,
			strict: isStrictIn(this.host().draft, 'spells'), // its one Strict-only line is a spell list over its cap
			hasSpecies: !!this.host().draft.speciesId,
			needsSpeciesOption:
				this.host().origin.speciesOptions.length > 0 && !this.host().draft.speciesOptionId,
			hasBackground: !!this.host().draft.backgroundId,
			levelOwed: this.host().levelUp.owed ? this.host().levelUp.to : null,
			hasClass: !!this.host().classRows.primaryClassId,
			openSubclasses: this.openSubclasses,
			pointsLeft: this.host().abilities.pointsLeft,
			languagesOwed: {
				count: this.host().languages.languagesOwed,
				required: !this.host().edit && isStrictIn(this.host().draft, 'languages'),
			},
			classToolsOwed: this.host().tools.classToolSlots.filter(
				(slot) => !slot.picked && slot.options.length,
			).length,
			arrayUnassigned: this.host().abilities.arrayUnassigned,
			backgroundBoostsOwed: this.host().abilities.backgroundBoostsOwed,
			asiPicksOwed: this.host().abilities.asiPicksOwed,
			classSkillCount: this.host().skillPicks.classSkillCount,
			skillChosenCount: this.host().skillPicks.chosenCount,
			openFeatSlots: this.host().feats.openFeatSlots,
			speciesSkillsOwed: this.host().skillPicks.speciesSkillsOwed,
			masteriesOwed: Math.max(
				this.host().masteryPicks.cap - this.host().masteryPicks.picks.length,
				0,
			),
			formsOwed: this.host().formPicks.owed,
			optionsOwed: this.host().optionPicks.owed,
			originFeat: {
				name: rowName(this.host().row(this.host().feats.originFeatRef)),
				owed: this.host().feats.originChoicesOwed,
			},
			kitsOwed: this.host().kit.kitsOwed,
			kitPicksOwed: this.host().kit.picksOwed,
			spellPicker: this.host().spellPicks.picker,
		}),
	);

	openSubclasses = $derived.by(() => {
		const { graph, draft } = this.host();
		if (!graph) return [];
		const hasSubclasses = (classId: string | null) => this.host().subclassesFor(classId).length > 0;
		return openSubclassChoices(draft.classes, graph, (r) => rowName(r), hasSubclasses);
	});

	/** The inspector target that fixes a todo — so clicking the line opens the control, not a page. */
	todoTarget = targetForTodo;
	/** Follow a todo's link: its pane, on the very list it is about. */
	openTodo = (todo: BuildTodo, inspector: Inspector = this.host().inspector) => {
		const target = targetForTodo(todo);
		if (!target) return;
		if (todo.profileId) {
			this.host().spellPicks.profileId = todo.profileId;
			this.host().spellPicks.preparing = todo.prepareSpells ?? false;
		}
		inspector.open(target);
	};

	/** Blocking todos — what stands between the draft and a playable character, and the ONLY gate on
	 *  creating one. Each carries the inspector target that resolves it (`todoTarget`). */
	blocking = $derived(this.todos.filter((t) => t.required));
	/** The rest — worth doing, never in the way of creating the character. */
	nudges = $derived(this.todos.filter((t) => !t.required));
	canCreate = $derived(this.blocking.length === 0);
	/** Why a chapter has nothing to open: the class it follows from is not chosen, the class has no spell
	 *  list, the character has started already and takes no starting kit. */
	closedChapter = (chapter: GuideChapter): ClosedChapter | null => {
		if (chapter !== 'skills' && chapter !== 'spells' && chapter !== 'equipment') return null;
		if (!this.host().classRows.primaryClassId) return CHAPTER_STATE.waitsForClass;
		const isEmpty = {
			skills: false,
			spells: !this.host().spellPicks.picker.length,
			equipment: !!this.host().edit || !this.host().kit.kits.length,
		}[chapter];
		return isEmpty ? CHAPTER_STATE.notNeeded : null;
	};
	guideChapters = $derived.by(() =>
		readChapters(this.todos, this.host().guide.step, this.closedChapter),
	);
	startGuide = () => this.#openStep(this.host().guide.start(this.todos));
	guideNext = () => this.#openStep(this.host().guide.goNext(this.todos));
	guideBack = () =>
		this.#openStep(this.host().guide.goBack((chapter) => this.closedChapter(chapter) !== null));
	guideChapter = (chapter: GuideChapter) =>
		this.#openStep(this.host().guide.openChapter(chapter, this.todos));
	#openStep(step: BuildTodo | null): void {
		if (step) this.openTodo(step);
	}
}
