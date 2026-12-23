/*
 * The guided build's steps. The walk has eight chapters, the parts of a character, and their number and
 * order never change; what a character owes is a step inside its chapter, so a choice that raises another
 * lengthens a chapter and never the walk. Pure — the runes live in `guide.svelte.ts`.
 */
import type { BuildTodo } from '#lib/build/build-todos.ts';
import { SPECIES_SLOT_KEY } from './draft';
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

export const GUIDE_CHAPTERS = [
	'species',
	'background',
	'class',
	'abilities',
	'skills',
	'spells',
	'equipment',
	'name',
] as const;
export type GuideChapter = (typeof GUIDE_CHAPTERS)[number];

const CHAPTER_OF_KIND: Readonly<Record<BuildTodo['kind'], GuideChapter>> = {
	species: 'species',
	speciesOption: 'species',
	background: 'background',
	originFeat: 'background',
	languages: 'background',
	class: 'class',
	levelUp: 'class',
	subclass: 'class',
	masteries: 'class',
	forms: 'class',
	options: 'class',
	tools: 'class',
	feat: 'class',
	abilities: 'abilities',
	skills: 'skills',
	spells: 'spells',
	startingEquipment: 'equipment',
	name: 'name',
	finish: 'name',
};

export const chapterOf = (todo: BuildTodo): GuideChapter =>
	todo.kind === 'feat' && todo.slotKey === SPECIES_SLOT_KEY
		? 'species'
		: CHAPTER_OF_KIND[todo.kind];

/** The step a chapter stands on while it owes nothing, so it can be opened and looked over. */
const RESTING_STEP: Readonly<Record<GuideChapter, BuildTodo>> = {
	species: { kind: 'species', key: 'species', required: false },
	background: { kind: 'background', key: 'background', required: false },
	class: { kind: 'class', key: 'class', required: false },
	abilities: { kind: 'abilities', key: 'abilityPoints', required: false },
	skills: { kind: 'skills', key: 'skills', required: false },
	spells: { kind: 'spells', key: 'spells', required: false },
	equipment: { kind: 'startingEquipment', key: 'startingEquipment', required: false },
	name: FINISH_STEP,
};

/** Only a todo that opens a choice is a step: the name is typed on the sheet, not walked to. */
export const walkable = (todos: readonly BuildTodo[]): BuildTodo[] =>
	todos.filter((todo) => targetForTodo(todo) !== null);

/**
 * The steps, chapter by chapter, after the todo list moved. A step that is done keeps its place; a todo
 * that is new goes into its own chapter, right after the current step when that is the chapter the
 * player is in, since that is the pick that raised it.
 */
export function mergeSteps(
	steps: readonly BuildTodo[],
	todos: readonly BuildTodo[],
	current: BuildTodo | null = null,
): BuildTodo[] {
	const known = new Set(steps.map(stepId));
	return GUIDE_CHAPTERS.flatMap((chapter) => {
		const inChapter = (step: BuildTodo) => chapterOf(step) === chapter;
		const kept = steps.filter(inChapter);
		const fresh = walkable(todos).filter((todo) => inChapter(todo) && !known.has(stepId(todo)));
		if (!fresh.length) return kept.length ? kept : [RESTING_STEP[chapter]];
		const own = kept.filter((step) => step !== RESTING_STEP[chapter]);
		const at = current ? own.indexOf(current) + 1 : 0;
		return at ? [...own.slice(0, at), ...fresh, ...own.slice(at)] : [...own, ...fresh];
	});
}

/** Every step of a walk over `todos`; none when nothing at all is owed. */
export const walkSteps = (todos: readonly BuildTodo[]): BuildTodo[] =>
	todos.length ? mergeSteps([], todos) : [];

/** The chapter's name in the catalog. The last one asks a new character's name, and for one that has a
 *  name it is where the changes are kept. */
export const chapterNameKey = (chapter: GuideChapter, isEdit: boolean): string =>
	`build.guide.chapter.${chapter === 'name' && isEdit ? 'save' : chapter}`;

export const isStepDone = (step: BuildTodo, todos: readonly BuildTodo[]): boolean => {
	if (step.kind === 'finish') return !todos.some((todo) => todo.required);
	const id = stepId(step);
	return !todos.some((todo) => stepId(todo) === id);
};

/**
 * Where Next goes: the next step still owed, then one behind the player has not skipped — a chapter an
 * answer opened again — and only then the finish, so the walk never ends with a question the player was
 * not asked. -1 from the finish itself.
 */
export function nextStepIndex(
	steps: readonly BuildTodo[],
	todos: readonly BuildTodo[],
	current: number,
	skipped: ReadonlySet<string>,
): number {
	const isOwed = (step: BuildTodo) => step.kind !== 'finish' && !isStepDone(step, todos);
	const ahead = steps.findIndex((step, index) => index > current && isOwed(step));
	if (ahead >= 0) return ahead;
	const behind = steps.findIndex(
		(step, index) => index < current && isOwed(step) && !skipped.has(stepId(step)),
	);
	if (behind >= 0) return behind;
	return steps[current]?.kind === 'finish' ? -1 : steps.length - 1;
}

export const CHAPTER_STATE = {
	now: 'now',
	done: 'done',
	owed: 'owed',
	/** Nothing to choose here for this character: a Fighter's spells. */
	notNeeded: 'notNeeded',
	/** Nothing to choose here until the character has a class. */
	waitsForClass: 'waitsForClass',
} as const;
export type ChapterState = (typeof CHAPTER_STATE)[keyof typeof CHAPTER_STATE];

/** A chapter with nothing in it to open. */
export type ClosedChapter = 'notNeeded' | 'waitsForClass';
export const isClosed = (state: ChapterState): state is ClosedChapter =>
	state === CHAPTER_STATE.notNeeded || state === CHAPTER_STATE.waitsForClass;

export interface ChapterReading {
	chapter: GuideChapter;
	state: ChapterState;
	/** What it still asks, as the todos say it now. */
	owed: BuildTodo[];
}

export function readChapters(
	todos: readonly BuildTodo[],
	current: BuildTodo | null,
	closedState: (chapter: GuideChapter) => ClosedChapter | null,
): ChapterReading[] {
	return GUIDE_CHAPTERS.map((chapter) => {
		const owed = todos.filter((todo) => chapterOf(todo) === chapter);
		const state =
			current && chapterOf(current) === chapter
				? CHAPTER_STATE.now
				: owed.length
					? CHAPTER_STATE.owed
					: (closedState(chapter) ?? CHAPTER_STATE.done);
		return { chapter, state, owed };
	});
}

/**
 * The step a pane opened from the sheet stands for. Several steps open one pane — a caster's cantrips
 * and spells, a second list a feat grants — so a current step already on that pane stays the step;
 * otherwise the first step on it. -1 when no step opens it.
 */
export function stepOnTarget(
	steps: readonly BuildTodo[],
	current: number,
	target: InspectorTarget,
): number {
	const now = steps[current];
	if (now && sameTarget(targetForTodo(now), target)) return current;
	return steps.findIndex((step) => sameTarget(targetForTodo(step), target));
}
