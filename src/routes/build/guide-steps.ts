/*
 * The guided build's steps: the todo list, kept in the order the walk started in, so a step that is
 * done stays on the list as done instead of vanishing from under the player's eye. Pure — the
 * runes live in `guide.svelte.ts`.
 */
import type { BuildTodo } from '#lib/build/build-todos.ts';
import { targetForTodo, targetKey } from './inspector-specs';

/** One todo across re-derivations: what it asks for, and of which row, slot or spell list. */
export function stepId(todo: BuildTodo): string {
	const target = targetForTodo(todo);
	return [
		target ? targetKey(target) : '',
		todo.kind,
		todo.index ?? '',
		todo.slotKey ?? '',
		todo.level ?? '',
		todo.profileId ?? '',
	].join('|');
}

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
	const at = Math.min(current + 1, steps.length);
	return [...steps.slice(0, at), ...fresh, ...steps.slice(at)];
}

export const isStepDone = (step: BuildTodo, todos: readonly BuildTodo[]): boolean => {
	const id = stepId(step);
	return !todos.some((todo) => stepId(todo) === id);
};
