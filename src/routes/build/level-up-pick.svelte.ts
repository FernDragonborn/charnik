/*
 * The one question a level-up asks first: which class gains the level.
 *
 * A level-up opens on the saved character at its saved level, so until a class is raised the page
 * has nothing to show for the act it was opened for. This makes that act a todo — blocking, so Save
 * waits on it — and the first step of the walk the page opens as. Nothing is chosen for the player: the pane
 * lists every class with its next level, and a press gives the level to that class, moving it from
 * another if one already has it. A level that owes a pick of its own (a feat slot, a subclass) opens
 * that pick next, since it is the question the player now has.
 */
import type { BuildTodo } from '#lib/build/build-todos.ts';
import type { BuildVM } from './build-view-model.svelte';

export type LevelUpHost = Pick<BuildVM, 'draft' | 'edit' | 'classRows' | 'inspector'> & {
	/** Structural, not picked: `OwedChoicesHost` picks `levelUp`, and two Picks naming each other are a
	 *  circular mapped type. */
	owed: { todos: BuildTodo[]; openTodo(todo: BuildTodo): void; startGuide(): void };
};

/** The picks a new level can owe that are worth opening straight away: each is one question. */
const OPENS_NEXT: ReadonlySet<BuildTodo['kind']> = new Set(['feat', 'subclass']);
const todoIdentity = (t: BuildTodo): string =>
	[t.kind, t.key, t.slotKey ?? '', t.index ?? '', t.level ?? ''].join(':');

export class LevelUpPick {
	constructor(private host: () => LevelUpHost) {}

	/** The character's level when the level-up opened; `null` when this is not a level-up. */
	from = $state<number | null>(null);
	/** The level being placed. */
	to = $derived(this.from === null ? null : this.from + 1);
	/** No class has been raised past the saved level yet. */
	owed = $derived.by(() => this.from !== null && this.host().classRows.totalLevel <= this.from);

	/** A class's level as the character was saved, 0 for a class it does not have. */
	savedLevelOf = (classId: string | null): number =>
		this.host().edit?.loaded.classes.find((c) => c.classId === classId)?.level ?? 0;

	/** The one row that holds the new level, or `null` while none does or several were raised. */
	raisedIndex = $derived.by<number | null>(() => {
		const raised = this.host().draft.classes.flatMap((c, i) =>
			c.classId && c.level > this.savedLevelOf(c.classId) ? [i] : [],
		);
		return raised.length === 1 ? (raised[0] ?? null) : null;
	});

	/** Start a level-up: the saved level is what the edit loaded. It opens as the walk, whose first owed
	 *  step is this question, and the sheet scrolls to what each pick the level brings is about. */
	begin = () => {
		const loaded = this.host().edit?.loaded.classes ?? [];
		this.from = loaded.reduce((n, c) => n + (c.classId ? c.level : 0), 0);
		if (this.owed) this.host().owed.startGuide();
	};
	end = () => {
		this.from = null;
	};

	/**
	 * Give the level to row `i`, taking it back from the row that has it. With more than the one level
	 * placed (the sheet's steppers went further), the pane leaves the rows to those steppers.
	 */
	give = (i: number) => {
		const h = this.host();
		if (this.from === null) return;
		const before = new Set(h.owed.todos.map(todoIdentity));
		if (this.owed) h.classRows.bumpClassLevel(i, 1);
		else {
			const raised = this.raisedIndex;
			if (raised === null || raised === i || h.classRows.totalLevel !== this.from + 1) return;
			h.classRows.bumpClassLevel(raised, -1);
			h.classRows.bumpClassLevel(i, 1);
		}
		const next = h.owed.todos.find((t) => OPENS_NEXT.has(t.kind) && !before.has(todoIdentity(t)));
		if (next) h.owed.openTodo(next);
	};

	/** The level goes to a class the character does not have yet: a new row, and its class picker. */
	giveToNewClass = () => {
		const h = this.host();
		const raised = this.raisedIndex;
		if (!this.owed && raised !== null) h.classRows.bumpClassLevel(raised, -1);
		h.classRows.addClass();
		h.inspector.open({ id: 'class', index: h.draft.classes.length - 1 });
	};
}
