/*
 * The Table view-model: the seat this app holds at a table — a GM's or a player's — and what each
 * does with it. One shared instance (`table`), read by the Table screen and by the request prompt
 * the layout mounts over every screen.
 *
 * A GM's side keeps who is seated, the sheet each one shows, and what was asked of them. A
 * player's side keeps the connection's state, and `asks` (`PlayerRequests`) the requests waiting
 * for an answer — **a request never applies itself**.
 */
import { toast } from '#lib/toast/toast.ts';
import { t } from '#lib/i18n/index.ts';
import { systemShortLabel, SYSTEMS, type System } from '#lib/rules/pipeline.ts';
import { app } from '#lib/stores/app.svelte.ts';
import { getTableLink } from '#lib/table-link/provider.ts';
import {
	CLOSE_REASON,
	CONNECTION,
	DELIVERY,
	LOG_BODY,
	SEATING,
	TABLE_ANSWER,
	TABLE_EVENT,
	TABLE_ROLE,
	UNAVAILABLE,
	type CloseReason,
	type ConnectionState,
	type Audience,
	type GmEvent,
	type GmSeat,
	type ParticipantId,
	type PlayerEvent,
	type PlayerSeat,
	type RecordEvent,
	type RememberedTable,
	type RequestId,
	type TableAnswer,
	type TableId,
	type TableLink,
	type TableRequest,
	type TableRole,
	type VersionGap,
	type UnavailableReason,
	type Unsubscribe,
} from '#lib/table-link/types.ts';
import { tableViewOf } from '#lib/table-link/view.ts';
import type { TableView } from '#lib/table-link/wire-schema.ts';
import { combat } from '../combat/combat-view-model.svelte';
import { PageJoinQuestion } from './page-join-question.svelte';
import { PlayerRequests } from './player-requests.svelte';
import { TableLog } from './table-log.svelte';
import {
	ASKED_MAX,
	ASK_STATUS,
	dropAskedLog,
	keepAskedLog,
	readAskedLog,
	type AskStatus,
	type AskedRow,
} from './asked-log';

export { TABLE_ROLE, type TableRole };

/** There is nobody to sit down as: joining publishes the open character, and none is open. */
export const NO_CHARACTER = 'no_character';
export type TableProblem = UnavailableReason | CloseReason | typeof NO_CHARACTER;

export { ASK_STATUS, type AskStatus, type AskedRow };

/** Somebody the GM let in, and the sheet they show. */
export interface SeatedPlayer {
	id: ParticipantId;
	name: string;
	/** Absent until their app has said what their sheet says. */
	view: TableView | null;
	/** False while their connection is down; their app dials again by itself. */
	present: boolean;
}

/** How long the open character is left to settle before the table is told what it says now. */
const PUBLISH_DEBOUNCE_MS = 150;
export class TableVM {
	constructor(private link: () => TableLink = getTableLink) {}

	/** Does this build have a table? Null until asked (`checkAvailable`). */
	available = $state<boolean | null>(null);
	/** A seat is being asked for: the native question is on screen, or the endpoint is binding. */
	busy = $state(false);
	/** Why the last seat was not given, or ended. Said until the next attempt. */
	problem = $state<TableProblem | null>(null);
	/** For a seat refused for its version: the GM's Charnik, so the problem says whose to update. */
	problemGap = $state<VersionGap | null>(null);
	role = $state<TableRole>(TABLE_ROLE.none);

	// --- a GM's seat ------------------------------------------------------------------------------
	tableName = $state('');
	/** What to hand a player, or null while the door is shut. */
	invite = $state<string | null>(null);
	tableCode = $state('');
	players = $state<SeatedPlayer[]>([]);
	/** Newest first. */
	asked = $state<AskedRow[]>([]);

	// --- a player's seat --------------------------------------------------------------------------
	/** The digits to read to the GM. */
	code = $state('');
	/** The table a player's seat is at, so the seat can be named from the tables remembered. */
	private playerTable = $state<TableId | null>(null);
	connection = $state<ConnectionState>(CONNECTION.connecting);
	/** What the GM asked of this player, waiting for a press. */
	asks = new PlayerRequests(
		(requestId, answer) =>
			this.playerSeat?.respond(requestId, answer) ?? Promise.resolve(undefined),
	);

	/** The table's log, as this app holds it — the GM's and a player's alike. */
	log = new TableLog(() => ({
		role: this.role,
		write: (body) => (this.gmSeat ?? this.playerSeat)?.record(body),
	}));

	private gmSeat: GmSeat | null = null;
	private playerSeat: PlayerSeat | null = null;
	private stopListening: Unsubscribe | null = null;

	/** This build can open a table, not only sit at one. */
	get hosts(): boolean {
		return this.link().hosts;
	}

	checkAvailable = async (): Promise<boolean> => {
		if (this.available === null) {
			const has = await this.link().available();
			// asked from two places at once, the first answer stands
			this.available ??= has;
		}
		return this.available;
	};

	/** Open a table as its GM. The person is asked natively before anything goes online. */
	host = (name: string): Promise<void> =>
		this.seatBy(async () => {
			const seating = await this.link().host({
				name,
				relay: app.tableRelay,
				locale: app.activeLocale,
			});
			if (seating.status !== SEATING.seated) {
				this.problem = seating.reason;
				return;
			}
			await this.sitAsGm(seating.seat, name.trim());
		});

	private async sitAsGm(seat: GmSeat, name: string): Promise<void> {
		this.gmSeat = seat;
		this.tableName = name;
		this.invite = seat.invite;
		this.tableCode = seat.tableCode;
		this.players = [];
		// a table just opened has no log; one picked up again has the log its last page kept, and
		// the answers that page missed are among what its first listener hears
		this.asked = readAskedLog(seat.table);
		this.log.clear();
		this.role = TABLE_ROLE.gm;
		this.stopListening = await seat.subscribe(this.onGmEvent);
	}

	private async sitAsPlayer(seat: PlayerSeat): Promise<void> {
		this.playerSeat = seat;
		this.playerTable = seat.table;
		this.code = seat.code;
		this.connection = CONNECTION.connecting;
		this.asks.clear();
		this.log.clear();
		this.role = TABLE_ROLE.player;
		this.stopListening = await seat.subscribe(this.onPlayerEvent);
	}

	/**
	 * Pick up the seat the app still holds. A page that loads again has forgotten its table, and
	 * the table has not ended: the players are still at it. What comes back is who is seated and
	 * their sheets with the log of asks the last page kept, or the player's connection and the
	 * requests they had not answered.
	 */
	resume = async (): Promise<void> => {
		if (this.busy || this.role !== TABLE_ROLE.none) return;
		this.busy = true;
		try {
			const held = await this.link().resume();
			if (held.role === TABLE_ROLE.gm) await this.sitAsGm(held.seat, held.name);
			if (held.role === TABLE_ROLE.player) {
				// the sheet the table is told again is the open character's
				if (!combat.character) await combat.load();
				await this.sitAsPlayer(held.seat);
			}
		} finally {
			this.busy = false;
		}
	};

	/** The join question the page itself is asking (the web seat), and how it is answered; null when
	 *  none is open. The desktop asks natively and never sets it. */
	readonly joinQuestion = new PageJoinQuestion();

	/** Sit at a table as the open character. */
	join = (invite: string): Promise<void> =>
		this.seatBy(async () => {
			if (!combat.character) await combat.load();
			const character = combat.character;
			if (!character) {
				this.problem = NO_CHARACTER;
				return;
			}
			const name = character.build.name;
			const seating = await this.link().join({
				invite,
				name,
				locale: app.activeLocale,
				confirm: (question) => this.joinQuestion.ask(question, name),
			});
			if (seating.status !== SEATING.seated) {
				this.problem = seating.reason;
				return;
			}
			await this.sitAsPlayer(seating.seat);
		});

	// --- tables this app sat at --------------------------------------------------------------------

	/** The tables this app can return to: sat at, and not left. */
	remembered = $state<RememberedTable[]>([]);

	/** The name of the table a player's seat is at, as remembered; empty until the list is loaded. */
	seatTableName = $derived(
		this.remembered.find(
			(known) => known.table === this.playerTable && known.role === TABLE_ROLE.player,
		)?.name ?? '',
	);

	loadRemembered = async (): Promise<void> => {
		this.remembered = await this.link().remembered();
	};

	/** Sit at a remembered table again. The person is asked natively before anything goes online. */
	returnTo = (remembered: RememberedTable): Promise<void> =>
		this.seatBy(async () => {
			const returned = await this.link().returnTo(remembered, app.activeLocale);
			if (returned.status !== SEATING.seated) {
				this.problem = returned.reason;
				if (returned.reason === UNAVAILABLE.forgotten) await this.loadRemembered();
				return;
			}
			const { held } = returned;
			if (returned.withoutIpv6) toast.warning(t('table.notice.withoutIpv6'));
			if (held.role === TABLE_ROLE.gm) await this.sitAsGm(held.seat, held.name);
			else {
				if (!combat.character) await combat.load();
				await this.sitAsPlayer(held.seat);
			}
		});

	forget = async (remembered: RememberedTable): Promise<void> => {
		await this.link().forget(remembered.table);
		await this.loadRemembered();
	};

	/** One way to a seat at a time, and only from none; however it ends, the app is free again. */
	private async seatBy(run: () => Promise<void>): Promise<void> {
		if (this.busy || this.role !== TABLE_ROLE.none) return;
		this.busy = true;
		this.problem = null;
		try {
			await run();
		} finally {
			this.joinQuestion.ended();
			this.busy = false;
		}
	}

	/** Give the seat up. A GM's leaving closes the table for everyone at it. */
	leave = (): Promise<void> => this.endSeat(null);

	private async endSeat(
		problem: TableProblem | null,
		gap: VersionGap | null = null,
	): Promise<void> {
		const seat = this.gmSeat ?? this.playerSeat;
		this.stopListening?.();
		this.stopListening = null;
		this.gmSeat = null;
		this.playerSeat = null;
		this.playerTable = null;
		this.role = TABLE_ROLE.none;
		this.players = [];
		this.asked = [];
		this.asks.clear();
		this.log.clear();
		this.invite = null;
		this.tableCode = '';
		this.problem = problem;
		this.problemGap = gap;
		dropAskedLog();
		// best-effort: the seat is already given up here, and Rust drops its half with the app
		await seat?.leave().catch(() => {});
		// a table left is a table forgotten
		await this.loadRemembered();
	}

	/** The rules editions the seated characters are built in, each with who plays it: two are two sets of
	 *  conditions and spells at one table, which is the GM's to know before a ruling. */
	get editionsAtTable(): { system: System; names: string[] }[] {
		return SYSTEMS.map((system) => ({
			system,
			names: this.players.filter(({ view }) => view?.system === system).map(({ name }) => name),
		})).filter(({ names }) => names.length > 0);
	}
	get whoPlaysWhat(): string {
		return this.editionsAtTable
			.map(({ system, names }) => `${systemShortLabel(system)}: ${names.join(', ')}`)
			.join(' · ');
	}

	// --- the GM's side ----------------------------------------------------------------------------

	private onGmEvent = (event: GmEvent): void => {
		switch (event.kind) {
			case TABLE_EVENT.participantJoined: {
				const { id, name } = event.participant;
				const seated = this.players.find((player) => player.id === id);
				if (seated) Object.assign(seated, { name, present: true });
				else this.players = [...this.players, { id, name, view: null, present: true }];
				break;
			}
			case TABLE_EVENT.participantLeft: {
				const seated = this.players.find((player) => player.id === event.participant);
				if (seated) seated.present = false;
				break;
			}
			case TABLE_EVENT.view: {
				const seated = this.players.find((player) => player.id === event.participant);
				if (!seated) break;
				const wasMixed = this.editionsAtTable.length > 1;
				seated.view = event.view;
				if (!wasMixed && this.editionsAtTable.length > 1)
					toast.warning(t('table.gm.mixedEditions'), { description: this.whoPlaysWhat });
				break;
			}
			case TABLE_EVENT.record:
				this.takeGmRecord(event);
				break;
			case TABLE_EVENT.answer:
				this.takeAnswer(event.participant, event.requestId, event.answer);
				break;
			case TABLE_EVENT.versionRefused:
				toast.warning(
					t(
						event.playerNewer
							? 'table.notice.versionRefusedGmOlder'
							: 'table.notice.versionRefusedPlayerOlder',
						{ name: event.name, version: event.version },
					),
				);
				break;
		}
	};

	private takeGmRecord(event: RecordEvent): void {
		const { record } = event;
		const { body } = record;
		if (body.kind === LOG_BODY.ask) {
			if (record.author !== record.table) return;
			this.addAsk({
				requestId: body.requestId,
				participant: body.participant,
				name: body.name,
				request: body.request,
				at: record.at,
				status: ASK_STATUS.pending,
			});
		} else if (body.kind === LOG_BODY.answer) {
			if (record.author !== record.table)
				this.takeAnswer(record.author, body.requestId, body.answer);
		} else {
			this.log.take(event);
		}
	}

	private takeAnswer(participant: ParticipantId, requestId: RequestId, answer: TableAnswer): void {
		const row = this.asked.find(
			(asked) => asked.requestId === requestId && asked.participant === participant,
		);
		if (row?.status !== ASK_STATUS.pending) return;
		row.status =
			answer.outcome === TABLE_ANSWER.accepted ? ASK_STATUS.accepted : ASK_STATUS.declined;
		if (answer.roll) row.roll = answer.roll;
		this.keepAsked();
	}

	private addAsk(row: AskedRow): void {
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
		const seat = this.gmSeat;
		if (!seat) return;
		const unheard: string[] = [];
		for (const participant of participants) {
			const name = this.players.find((player) => player.id === participant)?.name ?? participant;
			const sent = await seat.request(participant, request);
			if (this.gmSeat !== seat) return;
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
		if (this.gmSeat) keepAskedLog(this.gmSeat.table, $state.snapshot(this.asked));
	}

	/** Take a player's seat away, and their way back in — when the GM says yes in the native
	 *  question the app raises for it. */
	dismiss = async (participant: ParticipantId): Promise<void> => {
		if (!(await this.gmSeat?.dismiss(participant, app.activeLocale))) return;
		this.players = this.players.filter((player) => player.id !== participant);
	};

	/** Open the door under a new invitation, or shut it. */
	setDoor = async (open: boolean): Promise<void> => {
		if (this.gmSeat) this.invite = await this.gmSeat.setDoor(open, app.activeLocale);
	};

	// --- the player's side ------------------------------------------------------------------------

	private onPlayerEvent = (event: PlayerEvent): void => {
		if (event.kind === TABLE_EVENT.request) {
			this.asks.queue({ requestId: event.requestId, request: event.request });
			return;
		}
		if (event.kind === TABLE_EVENT.record) {
			this.log.take(event);
			return;
		}
		this.connection = event.state;
		if (event.state === CONNECTION.connected) void this.publish();
		if (event.state === CONNECTION.closed)
			void this.endSeat(event.reason ?? CLOSE_REASON.lost, event.gmVersion ?? null);
	};

	/** Dial the table now instead of waiting for the next try the seat makes by itself. */
	redial = async (): Promise<void> => {
		await this.playerSeat?.redial();
	};

	/** Tell the table what the open character says now. */
	publish = async (): Promise<void> => {
		const { character, sheet } = combat;
		if (this.playerSeat && character && sheet) await this.playerSeat.publish(character, sheet);
	};

	/** Who this app's rolls go to: each seat has its own setting, since a GM's rolls are kept and
	 *  a player's shown unless the person says otherwise. */
	get rollsTo(): Audience {
		return this.role === TABLE_ROLE.gm ? app.tableGmRollsTo : app.tablePlayerRollsTo;
	}
	set rollsTo(to: Audience) {
		if (this.role === TABLE_ROLE.gm) app.tableGmRollsTo = to;
		else app.tablePlayerRollsTo = to;
	}

	/**
	 * Keep the table told for as long as this app is seated: whenever what the table sees of the
	 * open character changes, say so, and write every roll the sheet makes into the table's log.
	 * Started once by the layout; answers the way to stop.
	 */
	keepPublishing = (): (() => void) => {
		combat.journal.onRecorded = (entries) => {
			if (this.role !== TABLE_ROLE.none) this.log.share(entries, this.rollsTo);
		};
		let settling: ReturnType<typeof setTimeout> | undefined;
		const stop = $effect.root(() => {
			$effect(() => {
				if (this.role !== TABLE_ROLE.player || this.connection !== CONNECTION.connected) return;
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

export const table = new TableVM();
