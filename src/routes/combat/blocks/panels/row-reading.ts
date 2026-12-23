/** A row asked to say what it does (`internals/ui.md` ▸ Rows that read and presses that act). */
export interface RowReading {
	title: string;
	/** One line each, as the row's menu says it. */
	text: string;
	/** Why it cannot be done now; empty when it can. */
	refusal: string;
	/** The row's own press, repeated at the foot. Absent where the row has nothing to do. */
	act?: { label: string; run: (event: MouseEvent) => void };
	/** The row's article, where the compendium has one. */
	compendium?: string | undefined;
	anchor: HTMLElement;
}
