/*
 * The guided build's steps: the todo list, kept in the order the walk started in, so a step that is
 * done stays on the list as done instead of vanishing from under the player's eye. Pure — the
 * runes live in `guide.svelte.ts`.
 */
import type { BuildTodo } from '#lib/build/build-todos.ts';
import { sameTarget, targetForTodo, targetKey, type InspectorTarget } from './inspector-specs';

/** Todos that are one ask worded per method: switching point buy to the standard array is still
 *  the scores step, not that step done and a new one owed. */
const SAME_ASK: Readonly<Record<string, string>> = { arrayValues: 'abilityPoints' };

/** One todo across re-derivations: what it asks for, and of which row, slot or spell list. */
export function stepId(todo: BuildTodo): string {
	const target = targetForTodo(todo);
	return [
		target ? targetKey(target) : '',
		todo.kind,
		// what it asks: a profile's cantrips and its spells share kind, target and profile, and so do
		// a point buy and the background's boosts. `cantripsFor` is only `cantrips` worded for a
		// character with two spell lists — the same ask, so the same step when a second list arrives.
		SAME_ASK[todo.key] ?? todo.key.replace(/For$/, ''),
		todo.index ?? '',
		todo.slotKey ?? '',
		todo.level ?? '',
		todo.profileId ?? '',
	].join('|');
}

/** The walk ends on the name and the Create button, whatever else it asks: neither opens a choice, so
 *  neither is a todo's own step, and a walk without them ends on a character that is not made. */
export const FINISH_STEP: BuildTodo = { kind: 'finish', key: 'finish', required: false };

/** Every step of a walk over `todos`, the finish last; none when nothing at all is owed. */
export const walkSteps = (todos: readonly BuildTodo[]): BuildTodo[] =>
	todos.length ? [...walkable(todos), FINISH_STEP] : [];

/** Only a todo that opens a choice is a step: the name is typed on the sheet, not walked to. */
export const walkable = (todos: readonly BuildTodo[]): BuildTodo[] =>
	todos.filter((todo) => targetForTodo(todo) !== null);

/**
 * The steps after the todo list moved. A todo that is gone is a step done and keeps its place; a todo
 * that is new (a species with lineages now owes one) goes right after the current step, since that
 * is the pick that raised it. A todo that comes back (a choice cleared) is a step owed again.
 */
export function mergeSteps(
	steps: readonly BuildTodo[],
	todos: readonly BuildTodo[],
	current: number,
): BuildTodo[] {
	const known = new Set(steps.map(stepId));
	const fresh = walkable(todos).filter((todo) => !known.has(stepId(todo)));
	if (!fresh.length) return [...steps];
	// never past the finish: whatever is raised while the name is typed is asked before it
	const finish = steps.findIndex((step) => step.kind === 'finish');
	const at = Math.min(current + 1, finish < 0 ? steps.length : finish);
	return [...steps.slice(0, at), ...fresh, ...steps.slice(at)];
}

export const isStepDone = (step: BuildTodo, todos: readonly BuildTodo[]): boolean => {
	if (step.kind === 'finish') return !todos.some((todo) => todo.required);
	const id = stepId(step);
	return !todos.some((todo) => stepId(todo) === id);
};

/**
 * A step the walk has passed, that was done and is owed again — a background whose kit is a second
 * line of starting equipment — moves to right after the current step. Left behind, the walk would
 * finish with it open, and an optional todo is not on the review bar to say so. A step the player
 * skipped stays where it is: that was a choice.
 */
export function bringReopenedAhead(
	steps: readonly BuildTodo[],
	todos: readonly BuildTodo[],
	current: number,
	doneBefore: ReadonlySet<string>,
): { steps: BuildTodo[]; current: number; reopened: BuildTodo[] } {
	const reopened = steps.filter(
		(step, index) => index < current && doneBefore.has(stepId(step)) && !isStepDone(step, todos),
	);
	if (!reopened.length) return { steps: [...steps], current, reopened };
	const kept = steps.filter((step) => !reopened.includes(step));
	const at = current - reopened.length;
	return { steps: [...kept.slice(0, at + 1), ...reopened, ...kept.slice(at + 1)], current: at, reopened };
}

/**
 * The step a pane opened from the sheet stands for. Several steps open one pane — a caster's cantrips
 * and spells, a second list a feat grants — so a current step already on that pane stays the step;
 * otherwise the first step on it. -1 when no step opens it.
 */
export function stepOnTarget(steps: readonly BuildTodo[], current: number, target: InspectorTarget): number {
	const now = steps[current];
	if (now && sameTarget(targetForTodo(now), target)) return current;
	return steps.findIndex((step) => sameTarget(targetForTodo(step), target));
}
