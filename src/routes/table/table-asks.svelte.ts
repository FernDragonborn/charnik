/*
 * The GM's asks: the log of what was asked of whom, the answers that settle each, and sending one. An
 * answer comes from the player's app; nothing here applies it.
 */
import { toast } from '#lib/toast/toast.ts';
import { t } from '#lib/i18n/index.ts';
import {
	DELIVERY,
	TABLE_ANSWER,
	type ParticipantId,
	type RequestId,
	type TableAnswer,
	type TableRequest,
} from '#lib/table-link/types.ts';
import { ASKED_MAX, ASK_STATUS, keepAskedLog, type AskedRow } from './asked-log';
import type { TableVM } from './table-view-model.svelte';

/** What this needs of the view-model around it, picked off the class so the two cannot drift apart. */
export type TableAsksHost = Pick<TableVM, 'gmSeat' | 'players'>;

export class TableAsks {
	constructor(private host: () => TableAsksHost) {}

	/** Newest first. */
	asked = $state<AskedRow[]>([]);

	takeAnswer(participant: ParticipantId, requestId: RequestId, answer: TableAnswer): void {
		const row = this.asked.find(
			(asked) => asked.requestId === requestId && asked.participant === participant,
		);
		if (row?.status !== ASK_STATUS.pending) return;
		row.status =
			answer.outcome === TABLE_ANSWER.accepted ? ASK_STATUS.accepted : ASK_STATUS.declined;
		if (answer.roll) row.roll = answer.roll;
		this.keepAsked();
	}

	addAsk(row: AskedRow): void {
		const existing = this.asked.find(
			(asked) => asked.requestId === row.requestId && asked.participant === row.participant,
		);
		if (existing && row.dc !== undefined) existing.dc = row.dc;
		if (existing && row.at !== undefined) existing.at = row.at;
		this.asked = (existing ? [...this.asked] : [row, ...this.asked])
			.sort((left, right) => (right.at ?? 0) - (left.at ?? 0))
			.slice(0, ASKED_MAX);
		this.keepAsked();
	}

	/**
	 * Ask the same thing of several players. `heldTo` is the DC a roll is judged against on the GM's
	 * side whether or not the request announces it — the request carries a DC only when the GM chose
	 * to say it.
	 */
	ask = async (
		participants: readonly ParticipantId[],
		request: TableRequest,
		heldTo?: number,
	): Promise<void> => {
		const seat = this.host().gmSeat;
		if (!seat) return;
		const unheard: string[] = [];
		for (const participant of participants) {
			const name =
				this.host().players.find((player) => player.id === participant)?.name ?? participant;
			const sent = await seat.request(participant, request);
			if (this.host().gmSeat !== seat) return;
			if (sent.delivery !== DELIVERY.delivered) {
				unheard.push(name);
				continue;
			}
			this.addAsk({
				requestId: sent.requestId,
				participant,
				name,
				request,
				at: Date.now(),
				...(heldTo === undefined ? {} : { dc: heldTo }),
				status: ASK_STATUS.pending,
			});
		}
		if (unheard.length)
			toast.warning(t('table.notice.notDelivered', { names: unheard.join(', ') }));
	};

	/** Keep the log for the page that loads next (`asked-log.ts`). */
	private keepAsked(): void {
		const { gmSeat } = this.host();
		if (gmSeat) keepAskedLog(gmSeat.table, $state.snapshot(this.asked));
	}
}
