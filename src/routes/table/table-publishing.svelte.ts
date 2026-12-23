/*
 * Keeping the table told: the open character's sheet whenever what the table sees of it changes, and
 * every roll the sheet makes, to whom the person chose.
 */
import { app } from '#lib/stores/app.svelte.ts';
import { CONNECTION, TABLE_ROLE, type Audience } from '#lib/table-link/types.ts';
import { tableViewOf } from '#lib/table-link/view.ts';
import { combat } from '../combat/combat-view-model.svelte';
import type { TableVM } from './table-view-model.svelte';

/** What this needs of the view-model around it, picked off the class so the two cannot drift apart. */
export type TablePublishingHost = Pick<TableVM, 'connection' | 'log' | 'playerSeat' | 'role'>;

/** How long the open character is left to settle before the table is told what it says now. */
const PUBLISH_DEBOUNCE_MS = 150;

export class TablePublishing {
	constructor(private host: () => TablePublishingHost) {}

	/** Tell the table what the open character says now. */
	publish = async (): Promise<void> => {
		const { character, sheet } = combat;
		const { playerSeat } = this.host();
		if (playerSeat && character && sheet) await playerSeat.publish(character, sheet);
	};

	/** Who this app's rolls go to: each seat has its own setting, since a GM's rolls are kept and
	 *  a player's shown unless the person says otherwise. */
	get rollsTo(): Audience {
		return this.host().role === TABLE_ROLE.gm ? app.tableGmRollsTo : app.tablePlayerRollsTo;
	}
	set rollsTo(to: Audience) {
		if (this.host().role === TABLE_ROLE.gm) app.tableGmRollsTo = to;
		else app.tablePlayerRollsTo = to;
	}

	/**
	 * Keep the table told for as long as this app is seated: whenever what the table sees of the
	 * open character changes, say so, and write every roll the sheet makes into the table's log.
	 * Started once by the layout; answers the way to stop.
	 */
	keepPublishing = (): (() => void) => {
		combat.journal.onRecorded = (entries) => {
			if (this.host().role !== TABLE_ROLE.none) this.host().log.share(entries, this.rollsTo);
		};
		let settling: ReturnType<typeof setTimeout> | undefined;
		const stop = $effect.root(() => {
			$effect(() => {
				if (
					this.host().role !== TABLE_ROLE.player ||
					this.host().connection !== CONNECTION.connected
				)
					return;
				const { character, sheet } = combat;
				if (!character || !sheet) return;
				// read what the table sees, so a change to any of it runs this again
				tableViewOf(character, sheet);
				clearTimeout(settling);
				settling = setTimeout(() => void this.publish(), PUBLISH_DEBOUNCE_MS);
			});
		});
		return () => {
			combat.journal.onRecorded = undefined;
			clearTimeout(settling);
			stop();
		};
	};
}
