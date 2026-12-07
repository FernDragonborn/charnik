/*
 * Which arrangement a screen reads and writes (`internals/ui.md` ▸ A narrow window, the
 * maintainer's call): the wide and the narrow desktop share the character's row order and pins, and
 * the phone keeps its own, because a player does not carry one sheet from a phone to a desktop. The
 * phone's starts as a copy of the desktop's at its first change, so arranging on a phone never begins
 * from nothing.
 */
import type { CharacterUi } from './schema.ts';

export const ARRANGEMENT_SCREEN = { desktop: 'desktop', phone: 'phone' } as const;
export type ArrangementScreen = (typeof ARRANGEMENT_SCREEN)[keyof typeof ARRANGEMENT_SCREEN];

export type Arrangement = Pick<
	CharacterUi,
	'rowOrder' | 'spellsPinned' | 'featuresPinned' | 'rowsPinned'
>;

/** What this screen shows. */
export const arrangementOf = (ui: CharacterUi, screen: ArrangementScreen): Arrangement =>
	screen === ARRANGEMENT_SCREEN.phone ? (ui.phoneArrangement ?? ui) : ui;

/** What this screen changes — on a phone, its own copy, made from the desktop's on first use. */
export function editableArrangementOf(ui: CharacterUi, screen: ArrangementScreen): Arrangement {
	if (screen === ARRANGEMENT_SCREEN.desktop) return ui;
	ui.phoneArrangement ??= {
		rowOrder: Object.fromEntries(
			Object.entries(ui.rowOrder).map(([panel, ids]) => [panel, [...ids]]),
		),
		spellsPinned: [...ui.spellsPinned],
		featuresPinned: [...ui.featuresPinned],
		rowsPinned: [...ui.rowsPinned],
	};
	return ui.phoneArrangement;
}
