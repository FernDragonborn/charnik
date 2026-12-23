import { describe, expect, it } from 'vitest';
import type { BuildTodo } from '#lib/build/build-todos.ts';
import { BuildGuide } from './guide.svelte';
import {
	CHAPTER_STATE,
	FINISH_STEP,
	GUIDE_CHAPTERS,
	chapterOf,
	isStepDone,
	mergeSteps,
	readChapters,
	stepId,
	stepOnTarget,
	walkSteps,
	walkable,
} from './guide-steps';
import { targetForTodo } from './inspector-specs';

const todo = (kind: BuildTodo['kind'], key: string = kind): BuildTodo => ({
	kind,
	key,
	required: true,
});
const kinds = (steps: readonly BuildTodo[]) => steps.map((step) => step.kind);
const ALL_OPEN = () => null;

const name = todo('name');
const species = todo('species');
const lineage = todo('speciesOption');
const background = todo('background');
const classPick = todo('class');
const skills = todo('skills');
const equipment = todo('startingEquipment');

describe('guided build steps', () => {
	it('walks only the todos that open a choice', () => {
		expect(kinds(walkable([name, species]))).toEqual(['species']);
	});

	it('has the same eight chapters whatever is owed, and ends on the name', () => {
		expect(walkSteps([])).toEqual([]);
		for (const owed of [
			[name, species],
			[skills],
			[classPick, todo('subclass'), todo('spells', 'cantrips')],
		]) {
			const steps = walkSteps(owed);
			expect([...new Set(steps.map(chapterOf))]).toEqual([...GUIDE_CHAPTERS]);
			expect(steps.at(-1)).toBe(FINISH_STEP);
		}
		expect(isStepDone(FINISH_STEP, [name])).toBe(false);
		expect(isStepDone(FINISH_STEP, [{ ...todo('languages'), required: false }])).toBe(true);
	});

	it('puts what a pick raised into its own chapter, right after the pick', () => {
		const steps = walkSteps([species, background]);
		const merged = mergeSteps(steps, [lineage, background], species);
		expect(kinds(merged).slice(0, 3)).toEqual(['species', 'speciesOption', 'background']);
		expect(readChapters([lineage, background], species, ALL_OPEN)).toHaveLength(8);
	});

	it('puts a feat the species grants with the species, and a level’s with the class', () => {
		expect(chapterOf({ ...todo('feat'), slotKey: 'species' })).toBe('species');
		expect(chapterOf({ ...todo('feat'), slotKey: 'wizard:4' })).toBe('class');
	});

	it('says of each chapter whether it is done, owed or not needed', () => {
		const states = readChapters([name, skills], skills, (chapter) =>
			chapter === 'spells' ? CHAPTER_STATE.notNeeded : null,
		);
		expect(states.map(({ state }) => state)).toEqual([
			CHAPTER_STATE.done,
			CHAPTER_STATE.done,
			CHAPTER_STATE.done,
			CHAPTER_STATE.done,
			CHAPTER_STATE.now,
			CHAPTER_STATE.notNeeded,
			CHAPTER_STATE.done,
			CHAPTER_STATE.owed,
		]);
	});

	it("tells one spell list's cantrips from its spells, and the background's boosts from the points", () => {
		const cantrips: BuildTodo = {
			...todo('spells', 'cantripsFor'),
			profileId: 'feat:magic_initiate',
		};
		const spells: BuildTodo = { ...todo('spells', 'spellsFor'), profileId: 'feat:magic_initiate' };
		expect(isStepDone(cantrips, [spells])).toBe(true);
		const points = todo('abilities', 'abilityPoints');
		const boosts = todo('abilities', 'backgroundBoosts');
		expect(
			mergeSteps(walkSteps([points]), [points, boosts], points)
				.filter((step) => chapterOf(step) === 'abilities')
				.map((step) => step.key),
		).toEqual(['abilityPoints', 'backgroundBoosts']);
		// the wording that names the list is the same ask: a second list arriving keeps the step
		expect(stepId({ ...cantrips, key: 'cantrips' })).toBe(stepId(cantrips));
	});

	it('stays on a step whose pane opens again, so Next walks past a list with cantrips and spells', () => {
		const cantrips: BuildTodo = { ...todo('spells', 'cantrips'), profileId: 'class:bard' };
		const spells: BuildTodo = { ...todo('spells', 'spells'), profileId: 'class:bard' };
		const initiate: BuildTodo = {
			...todo('spells', 'cantripsFor'),
			profileId: 'feat:magic_initiate',
		};
		const steps = [species, cantrips, spells, initiate];
		const pane = targetForTodo(spells);
		if (!pane) throw new Error('a spells todo opens the spells pane');
		expect(stepOnTarget(steps, 2, pane)).toBe(2);
		expect(stepOnTarget(steps, 3, pane)).toBe(3);
		// opened from the sheet while elsewhere: the first step on that pane
		expect(stepOnTarget(steps, 0, pane)).toBe(1);
	});

	it('keeps the scores one step when the point buy becomes the standard array', () => {
		const points = todo('abilities', 'abilityPoints');
		expect(isStepDone(points, [todo('abilities', 'arrayValues')])).toBe(false);
	});
});

describe('the walk', () => {
	it('starts on the first thing owed, and Next passes what is done', () => {
		const guide = new BuildGuide();
		expect(guide.start([name, background, skills])).toEqual(background);
		expect(guide.goNext([name, skills])).toEqual(skills);
		expect(guide.goNext([name])).toBe(FINISH_STEP);
		expect(guide.next([name])).toBeNull();
	});

	it('comes back for a chapter an answer opened again, and says so, before the finish', () => {
		const guide = new BuildGuide();
		guide.start([species, background, skills]);
		guide.sync([species, background, skills]);
		guide.goNext([background, skills]);
		guide.sync([background, skills]);
		guide.goNext([skills]);
		guide.sync([skills]);
		// the background is cleared from the sheet while the skills are on screen
		expect(guide.sync([background, skills])).toEqual([background]);
		expect(guide.goNext([background])).toEqual(background);
		expect(guide.goNext([])).toBe(FINISH_STEP);
	});

	it('does not come back for a step the player skipped', () => {
		const guide = new BuildGuide();
		guide.start([species, skills]);
		expect(guide.goNext([species, skills])).toEqual(skills);
		expect(guide.goNext([species])).toBe(FINISH_STEP);
	});

	it('gives a chapter that asked nothing the place of what it asks now', () => {
		const guide = new BuildGuide();
		guide.start([classPick]);
		guide.openChapter('spells', [classPick]);
		const cantrips: BuildTodo = { ...todo('spells', 'cantrips'), profileId: 'class:bard' };
		guide.sync([cantrips]);
		expect(guide.step).toEqual(cantrips);
		expect(guide.steps.filter((step) => chapterOf(step) === 'spells')).toHaveLength(1);
	});

	it('goes back past a chapter this character does not need', () => {
		const guide = new BuildGuide();
		guide.start([skills, equipment]);
		guide.goNext([equipment]);
		expect(guide.goBack((chapter) => chapter === 'spells')).toEqual(skills);
	});
});
