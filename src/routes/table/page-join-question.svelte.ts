/*
 * The join question the page asks itself — the web seat's, where the desktop asks in a native
 * window (`internals/table-link.md` ▸ A seat in a browser). It holds what is asked while it is open,
 * and remembers a yes until the join it belongs to ends, so the screen can say the seat is dialing
 * rather than point at a window that is not there.
 */
import type { JoinQuestion } from '#lib/table-link/types.ts';

export interface OpenJoinQuestion {
	question: JoinQuestion;
	/** The character the person joins as. */
	name: string;
}

export class PageJoinQuestion {
	open = $state<OpenJoinQuestion | null>(null);
	/** Answered yes, and the join it was asked for has not ended. */
	joining = $state(false);
	private resolve: ((yes: boolean) => void) | null = null;

	ask = (question: JoinQuestion, name: string): Promise<boolean> =>
		new Promise<boolean>((resolve) => {
			this.resolve = resolve;
			this.open = { question, name };
		});

	answer = (yes: boolean): void => {
		this.open = null;
		this.joining = yes;
		this.resolve?.(yes);
		this.resolve = null;
	};

	/** The join it was asked for has ended, either way. */
	ended = (): void => {
		this.joining = false;
	};
}
