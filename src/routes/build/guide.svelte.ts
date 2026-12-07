/*
 * "Walk me through it": a second way into the same builder. It walks the inspector through the
 * draft's todos one target at a time; every step is the ordinary picker, with its article and its
 * diff, so nothing in the walk is picked blind and nothing in it is a second builder.
 */
import type { BuildTodo } from '#lib/build/build-todos.ts';
import { isStepDone, mergeSteps, walkable } from './guide-steps';

export class BuildGuide {
	/** Empty = the walk is not on. */
	steps = $state<BuildTodo[]>([]);
	current = $state(0);
	active = $derived(this.steps.length > 0);

	start = (todos: readonly BuildTodo[]): BuildTodo | null => {
		this.steps = walkable(todos);
		this.current = 0;
		return this.steps[0] ?? null;
	};
	stop = () => {
		this.steps = [];
		this.current = 0;
	};
	/** Called as the todos re-derive, so a choice that raises another lands as the next step. */
	sync = (todos: readonly BuildTodo[]) => {
		const merged = mergeSteps(this.steps, todos, this.current);
		if (merged.length !== this.steps.length) this.steps = merged;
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
