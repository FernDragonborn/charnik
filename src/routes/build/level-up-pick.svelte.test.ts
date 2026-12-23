import { describe, expect, it, vi } from 'vitest';
import type { BuildTodo } from '#lib/build/build-todos.ts';
import { LevelUpPick, type LevelUpHost } from './level-up-pick.svelte';

/** A Warlock 5 / Barbarian 3 saved at level 8, with the one fact the pick reads off each level:
 *  Barbarian 4 owes a feat slot. */
function setup() {
	const saved = [
		{ classId: 'warlock', subclassId: null, level: 5, rowId: 'a' },
		{ classId: 'barbarian', subclassId: null, level: 3, rowId: 'b' },
	];
	const draft: {
		classes: { classId: string | null; subclassId: null; level: number; rowId: string }[];
	} = {
		classes: saved.map((c) => ({ ...c })),
	};
	const total = () => draft.classes.reduce((n, c) => n + (c.classId ? c.level : 0), 0);
	const opened: unknown[] = [];
	const openTodo = vi.fn();
	const startGuide = vi.fn();
	const host = {
		draft,
		edit: { loaded: { classes: saved } },
		classRows: {
			get totalLevel() {
				return total();
			},
			canRaiseLevel: true,
			bumpClassLevel: (i: number, dir: 1 | -1) => {
				const row = draft.classes[i];
				if (row) row.level += dir;
			},
			addClass: () => draft.classes.push({ classId: null, subclassId: null, level: 1, rowId: 'c' }),
		},
		owed: {
			get todos(): BuildTodo[] {
				const barbarian = draft.classes[1];
				return barbarian && barbarian.level >= 4
					? [{ kind: 'feat', key: 'featSlot', slotKey: 'barbarian:4', level: 4, required: true }]
					: [];
			},
			openTodo,
			startGuide,
		},
		inspector: { open: (t: unknown) => opened.push(t) },
	} as unknown as LevelUpHost;
	const pick = new LevelUpPick(() => host);
	return { pick, draft, opened, openTodo, startGuide };
}

describe('the level a level-up places', () => {
	it('is owed on entry, and the page opens as the walk', () => {
		const { pick, startGuide } = setup();
		pick.begin();
		expect(pick.from).toBe(8);
		expect(pick.to).toBe(9);
		expect(pick.owed).toBe(true);
		expect(startGuide).toHaveBeenCalledOnce();
	});

	it('goes to the class pressed, and moves when another is pressed', () => {
		const { pick, draft } = setup();
		pick.begin();
		pick.give(0);
		expect(draft.classes.map((c) => c.level)).toEqual([6, 3]);
		expect(pick.owed).toBe(false);
		expect(pick.raisedIndex).toBe(0);
		pick.give(1);
		expect(draft.classes.map((c) => c.level)).toEqual([5, 4]);
		expect(pick.raisedIndex).toBe(1);
	});

	it('opens the feat slot a level owes, and nothing for a level that owes none', () => {
		const { pick, openTodo } = setup();
		pick.begin();
		pick.give(0);
		expect(openTodo).not.toHaveBeenCalled();
		pick.give(1);
		expect(openTodo).toHaveBeenCalledWith(
			expect.objectContaining({ kind: 'feat', slotKey: 'barbarian:4' }),
		);
	});

	it('a new class takes the level back from the class that had it, and opens its picker', () => {
		const { pick, draft, opened } = setup();
		pick.begin();
		pick.give(0);
		pick.giveToNewClass();
		expect(draft.classes.map((c) => c.level)).toEqual([5, 3, 1]);
		expect(opened.at(-1)).toEqual({ id: 'class', index: 2 });
	});

	it('is not a level-up once ended', () => {
		const { pick } = setup();
		pick.begin();
		pick.end();
		expect(pick.owed).toBe(false);
		expect(pick.to).toBe(null);
	});
});
