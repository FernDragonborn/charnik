import { describe, expect, it } from 'vitest';
import type { BuildTodo } from '#lib/build/build-todos.ts';
import { isStepDone, mergeSteps, walkable } from './guide-steps';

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
});
