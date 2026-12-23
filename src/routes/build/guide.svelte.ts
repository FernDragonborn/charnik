/*
 * "Walk me through it": a second way into the same builder. It walks the inspector through the
 * draft's todos one target at a time; every step is the ordinary picker, with its article and its
 * diff, so nothing in the walk is picked blind and nothing in it is a second builder.
 */
import type { BuildTodo } from '#lib/build/build-todos.ts';
import { bringReopenedAhead, isStepDone, mergeSteps, stepId, walkSteps } from './guide-steps';

export class BuildGuide {
	/** Empty = the walk is not on. */
	steps = $state<BuildTodo[]>([]);
	current = $state(0);
	active = $derived(this.steps.length > 0);
	/** The steps done at the last sync, which is how a step owed again is told from one skipped. */
	#doneBefore = new Set<string>();

	start = (todos: readonly BuildTodo[]): BuildTodo | null => {
		this.steps = walkSteps(todos);
		this.current = 0;
		this.#doneBefore = new Set();
		return this.steps[0] ?? null;
	};
	stop = () => {
		this.steps = [];
		this.current = 0;
		this.#doneBefore = new Set();
	};
	/** Called as the todos re-derive, so a choice that raises another lands as the next step. Returns
	 *  the steps that were done and are owed again, for the page to say so. */
	sync = (todos: readonly BuildTodo[]): BuildTodo[] => {
		const merged = mergeSteps(this.steps, todos, this.current);
		const onFinish = this.steps[this.current]?.kind === 'finish';
		const current = onFinish ? merged.length - 1 : this.current;
		const ahead = bringReopenedAhead(merged, todos, current, this.#doneBefore);
		if (ahead.current !== this.current || merged.length !== this.steps.length) {
			this.steps = ahead.steps;
			this.current = ahead.current;
		}
		this.#doneBefore = new Set(
			ahead.steps.filter((step) => isStepDone(step, todos)).map((step) => stepId(step)),
		);
		return ahead.reopened;
	};
	/** The step `step` steps away, or null past either end — the last Next finishes the walk. */
	go = (by: 1 | -1): BuildTodo | null => {
		const to = this.current + by;
		if (to < 0 || to >= this.steps.length) return null;
		this.current = to;
		return this.steps[to] ?? null;
	};
	jump = (index: number): BuildTodo | null => {
		this.current = index;
		return this.steps[index] ?? null;
	};
	doneCount = (todos: readonly BuildTodo[]): number =>
		this.steps.filter((step) => isStepDone(step, todos)).length;
}
