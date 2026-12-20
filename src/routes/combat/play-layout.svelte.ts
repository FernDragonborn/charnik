/*
 * Which layout the play screen takes (`internals/ui.md` ▸ A narrow window): a finger gets the phone
 * layout, a mouse in a window below the columns threshold gets the panels dealt into columns of tabs,
 * and anything wider keeps the panel columns it has. Read live, so dragging the window re-lays it.
 */
import { inputModality } from '#lib/stores/input-modality.svelte.ts';
import { MediaQuery } from 'svelte/reactivity';
import { ARRANGEMENT_SCREEN, type ArrangementScreen } from '#lib/character/arrangement.ts';
import { CHARACTER_PANEL } from './character-panel';
import {
	COLUMNS_WINDOW_QUERY,
	FINGER_QUERY,
	NARROW_WINDOW_QUERY,
	THREE_COLUMNS_QUERY,
} from '#lib/config/narrow-window.ts';

export const PLAY_LAYOUT = { wide: 'wide', columns: 'columns', phone: 'phone' } as const;
export type PlayLayout = (typeof PLAY_LAYOUT)[keyof typeof PLAY_LAYOUT];

/** The panels each column holds, as the mock deals them (`narrow-desktop-variants.html`). */
export const COLUMN_GROUPS = {
	two: [
		['mine', 'actions', 'spells', 'inventory'],
		['skills', 'effects', CHARACTER_PANEL],
	],
	three: [
		['mine', 'actions', 'inventory'],
		['spells', 'effects'],
		['skills', CHARACTER_PANEL],
	],
} as const;

class PlayLayoutWatch {
	private finger = new MediaQuery(FINGER_QUERY);
	private narrow = new MediaQuery(NARROW_WINDOW_QUERY);
	private columns = new MediaQuery(COLUMNS_WINDOW_QUERY);
	private three = new MediaQuery(THREE_COLUMNS_QUERY);

	get current(): PlayLayout {
		if (this.finger.current && this.narrow.current) return PLAY_LAYOUT.phone;
		if (this.columns.current) return PLAY_LAYOUT.columns;
		return PLAY_LAYOUT.wide;
	}

	/** Whose row order and pins the sheet shows: the phone's own, or the one the desktops share. */
	get screen(): ArrangementScreen {
		return this.current === PLAY_LAYOUT.phone
			? ARRANGEMENT_SCREEN.phone
			: ARRANGEMENT_SCREEN.desktop;
	}

	/** A finger's screen, whatever the width: what swaps a row of pips for a stepper. The DEVICE,
	 *  not the last press — a press's size cannot change under the hand that reaches for it. */
	get fingerScreen(): boolean {
		return this.finger.current;
	}

	/** The empty log's hint: tap to whoever last pressed with a finger, click to a mouse. */
	get noRollsKey(): string {
		return inputModality.byFinger ? 'combat.log.noRolls' : 'combat.log.noRollsClick';
	}

	get groups(): readonly (readonly string[])[] {
		return this.three.current ? COLUMN_GROUPS.three : COLUMN_GROUPS.two;
	}
}

export const playLayout = new PlayLayoutWatch();
