/*
 * "Walk me through it": a second way into the same builder. It walks the inspector through the
 * character's chapters one target at a time; every step is the ordinary picker, with its article and its
 * diff, so nothing in the walk is picked blind and nothing in it is a second builder.
 */
import type { BuildTodo } from '#lib/build/build-todos.ts';
import {
	chapterOf,
	isStepDone,
	mergeSteps,
	nextStepIndex,
	stepId,
	walkSteps,
	type GuideChapter,
} from './guide-steps';

export class BuildGuide {
	/** Empty = the walk is not on. Raw: a step is a value, told from another by identity. */
	steps = $state.raw<BuildTodo[]>([]);
	current = $state(0);
	active = $derived(this.steps.length > 0);
	step = $derived<BuildTodo | null>(this.steps[this.current] ?? null);
	/** The steps done at the last sync, which is how a step owed again is told from one skipped. */
	#doneBefore = new Set<string>();
	#skipped = $state.raw<ReadonlySet<string>>(new Set());

	start = (todos: readonly BuildTodo[]): BuildTodo | null => {
		this.stop();
		this.steps = walkSteps(todos);
		this.current = Math.max(
			this.steps.findIndex((step) => !isStepDone(step, todos)),
			0,
		);
		return this.step;
	};
	stop = () => {
		this.steps = [];
		this.current = 0;
		this.#doneBefore = new Set();
		this.#skipped = new Set();
	};
	/** Called as the todos re-derive, so a choice that raises another lands in its chapter. Returns the
	 *  steps behind that were done and are owed again, for the page to say so. */
	sync = (todos: readonly BuildTodo[]): BuildTodo[] => {
		const now = this.step;
		const merged = mergeSteps(this.steps, todos, now);
		if (now && merged.some((step, index) => step !== this.steps[index])) {
			const at = merged.indexOf(now);
			// a chapter that owed nothing gave its place to what it owes now
			this.current = at >= 0 ? at : merged.findIndex((step) => chapterOf(step) === chapterOf(now));
			this.steps = merged;
		}
		const reopened = this.steps.filter(
			(step, index) =>
				index < this.current && this.#doneBefore.has(stepId(step)) && !isStepDone(step, todos),
		);
		this.#doneBefore = new Set(
			this.steps.filter((step) => isStepDone(step, todos)).map((step) => stepId(step)),
		);
		return reopened;
	};
	/** The step Next leads to, or null on the finish. */
	next = (todos: readonly BuildTodo[]): BuildTodo | null =>
		this.steps[nextStepIndex(this.steps, todos, this.current, this.#skipped)] ?? null;
	/** On to it. An open step left this way is one the player chose to leave. */
	goNext = (todos: readonly BuildTodo[]): BuildTodo | null => {
		const step = this.step;
		if (step && !isStepDone(step, todos)) this.#skipped = new Set([...this.#skipped, stepId(step)]);
		const to = nextStepIndex(this.steps, todos, this.current, this.#skipped);
		return to < 0 ? null : this.jump(to);
	};
	/** Back one step, past a chapter with nothing in it. */
	goBack = (isClosed: (chapter: GuideChapter) => boolean): BuildTodo | null => {
		const to = this.steps.findLastIndex(
			(step, index) => index < this.current && !isClosed(chapterOf(step)),
		);
		return to < 0 ? null : this.jump(to);
	};
	jump = (index: number): BuildTodo | null => {
		this.current = index;
		return this.step;
	};
	/** Open a chapter on what it still asks, or on its first step when it asks nothing. */
	openChapter = (chapter: GuideChapter, todos: readonly BuildTodo[]): BuildTodo | null => {
		const inChapter = (step: BuildTodo) => chapterOf(step) === chapter;
		const owed = this.steps.findIndex((step) => inChapter(step) && !isStepDone(step, todos));
		return this.jump(owed >= 0 ? owed : this.steps.findIndex(inChapter));
	};
}
