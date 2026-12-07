import { describe, expect, it } from 'vitest';
import type { BuildTodo } from '#lib/build/build-todos.ts';
import { bringReopenedAhead, isStepDone, mergeSteps, stepId, walkable } from './guide-steps';

const todo = (kind: BuildTodo['kind'], key = kind): BuildTodo => ({ kind, key, required: true });

describe('guided build steps', () => {
	const species = todo('species');
	const background = todo('background');
	const lineage = todo('speciesOption');

	it('walks only the todos that open a choice', () => {
		expect(walkable([todo('name'), species]).map((t) => t.kind)).toEqual(['species']);
	});

	it('keeps a done step in its place, and puts a todo the pick raised right after it', () => {
		const steps = [species, background];
		expect(isStepDone(species, [background])).toBe(true);
		const merged = mergeSteps(steps, [lineage, background], 0);
		expect(merged.map((t) => t.kind)).toEqual(['species', 'speciesOption', 'background']);
	});

	it('brings a passed step that is owed again to right after the current one, and leaves a skipped one', () => {
		const equipment = todo('startingEquipment');
		const languages = todo('languages');
		const abilities = todo('abilities');
		const steps = [species, equipment, background, languages, abilities];
		const todos = [species, equipment, abilities];
		const done = new Set([equipment, background, languages].map(stepId));
		const ahead = bringReopenedAhead(steps, todos, 4, done);
		// species was skipped, never done: it stays; equipment was done and is owed again: it moves
		expect(ahead.steps.map((t) => t.kind)).toEqual(['species', 'background', 'languages', 'abilities', 'startingEquipment']);
		expect(ahead.current).toBe(3);
		expect(bringReopenedAhead(steps, todos, 4, new Set()).steps).toEqual(steps);
	});
});
