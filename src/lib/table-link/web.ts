/*
 * The web side of `TableLink`: a player's seat held by a worker (`web-seat.worker.ts`) over the
 * seat's wasm (`src-tauri/table-link-web`), as `internals/table-link.md` ▸ A seat in a browser
 * specifies it. A browser only joins — a table is opened on the desktop — and its seat lasts the
 * page's session: nothing is remembered, and a page loading again holds no seat.
 *
 * Every value crosses as the JSON the desktop's commands use, so an event is held to the same
 * schema `tauri.ts` holds it to, and a refusal is the same `Unavailable`.
 */
import { BASE_PATH } from '#lib/config/base-path.ts';
import {
	DELIVERY,
	SEATING,
	TABLE_ROLE,
	UNAVAILABLE,
	type Delivery,
	type JoinQuestion,
	type PlayerEvent,
	type PlayerSeat,
	type Seating,
	type TableLink,
	type UnavailableReason,
	type Unsubscribe,
} from './types';
import { tableViewOf } from './view';
import { tableViewSchema } from './wire-schema';
import { heldToShape, playerEvent } from './table-events';
import type { SeatAsk, SeatTold } from './web-seat-protocol';

/** Where the built site serves the seat's wasm-bindgen output. */
const SEAT_DIR = `${BASE_PATH}/table-seat`;

type AskWithoutId = SeatAsk extends infer A ? (A extends SeatAsk ? Omit<A, 'id'> : never) : never;

const DELIVERIES: readonly string[] = Object.values(DELIVERY);
const REASONS: readonly string[] = Object.values(UNAVAILABLE);

/** A delivery as the seat said it, read as not delivered when it is anything else. */
function deliveryOf(json: string): Delivery {
	const said: unknown = JSON.parse(json || 'null');
	return typeof said === 'string' && DELIVERIES.includes(said)
		? (said as Delivery)
		: DELIVERY.notDelivered;
}

/** Why a seat was not taken: Rust's `Unavailable` as JSON, or the network for anything else. */
function reasonOf(thrown: string): UnavailableReason {
	try {
		const said: unknown = JSON.parse(thrown);
		if (typeof said === 'string' && REASONS.includes(said)) return said as UnavailableReason;
	} catch {
		// not Rust's JSON: the worker or the wasm failed in a way the seat did not name
	}
	return UNAVAILABLE.network;
}

/** One worker, its asks paired with their replies by id, its events kept until somebody listens. */
function seatWorker(worker: Worker) {
	let next = 0;
	const waiting = new Map<number, { ok: (v: string) => void; no: (r: string) => void }>();
	const early: unknown[] = [];
	let hear: ((payload: unknown) => void) | null = null;
	worker.onmessage = (message: MessageEvent<SeatTold>) => {
		const told = message.data;
		if ('event' in told) {
			const payload: unknown = JSON.parse(told.event);
			if (hear) hear(payload);
			else early.push(payload);
			return;
		}
		const asked = waiting.get(told.id);
		waiting.delete(told.id);
		if (told.ok) asked?.ok(told.value);
		else asked?.no(told.reason);
	};
	const ask = (what: AskWithoutId): Promise<string> =>
		new Promise((ok, no) => {
			const id = ++next;
			waiting.set(id, { ok, no });
			worker.postMessage({ ...what, id });
		});
	const listen = (listener: (payload: unknown) => void): Unsubscribe => {
		hear = listener;
		for (const payload of early.splice(0)) listener(payload);
		return () => {
			hear = null;
		};
	};
	return { ask, listen };
}

const playerSeat = (
	table: string,
	code: string,
	seat: ReturnType<typeof seatWorker>,
	worker: Worker,
): PlayerSeat => ({
	table,
	code,
	leave: async () => {
		await seat.ask({ op: 'leave' }).catch(() => '');
		worker.terminate();
	},
	publish: (character, sheet) => {
		// held to the shape the GM's app will hold it to, so what cannot be shown is never sent
		const view = tableViewSchema.safeParse(
			JSON.parse(JSON.stringify(tableViewOf(character, sheet))),
		);
		if (!view.success) return Promise.resolve(DELIVERY.notDelivered);
		return seat
			.ask({ op: 'publish', view: JSON.stringify(view.data) })
			.then(deliveryOf, () => DELIVERY.notDelivered);
	},
	respond: (requestId, answer) =>
		seat
			.ask({ op: 'respond', requestId, answer: JSON.stringify(answer) })
			.then(deliveryOf, () => DELIVERY.notDelivered),
	record: (body) =>
		seat
			.ask({ op: 'record', body: JSON.stringify(body) })
			.then(deliveryOf, () => DELIVERY.notDelivered),
	redial: () => seat.ask({ op: 'redial' }).then(() => undefined),
	subscribe: (listener: (event: PlayerEvent) => void) =>
		Promise.resolve(
			seat.listen((payload) => {
				const held = heldToShape(payload);
				const own = held && held.table === table ? playerEvent(held) : null;
				if (own) listener(own);
			}),
		),
});

/** A `TableLink` whose seats run in the workers `spawn` makes, the wasm fetched from `seatDir`. */
export function createWebTableLink(spawn: () => Worker, seatDir: string): TableLink {
	const glue = new URL(`${seatDir}/table_seat.js`, globalThis.location?.href ?? 'http://localhost/')
		.href;
	return {
		// the wasm ships only in a build that made it (`tooling.md` ▸ the browser seat)
		hosts: false,
		available: () =>
			fetch(`${seatDir}/table_seat_bg.wasm`, { method: 'HEAD' }).then(
				(response) => response.ok,
				() => false,
			),
		// a table is opened on the desktop; a browser only joins one
		host: () => Promise.resolve({ status: SEATING.unavailable, reason: UNAVAILABLE.noTable }),
		join: async ({ invite, name, confirm }): Promise<Seating<PlayerSeat>> => {
			const worker = spawn();
			const seat = seatWorker(worker);
			const table = crypto.randomUUID();
			try {
				// the page asks before anything dials, about what the seat itself read off the invitation
				const question = JSON.parse(
					await seat.ask({ op: 'describe', glue, invite }),
				) as JoinQuestion;
				if (!(await (confirm?.(question) ?? Promise.resolve(false)))) {
					worker.terminate();
					return { status: SEATING.unavailable, reason: UNAVAILABLE.cancelled };
				}
				const code = await seat.ask({ op: 'join', glue, table, invite, name });
				return { status: SEATING.seated, seat: playerSeat(table, code, seat, worker) };
			} catch (thrown) {
				worker.terminate();
				return { status: SEATING.unavailable, reason: reasonOf(String(thrown)) };
			}
		},
		// a web seat lasts the page's session: a page loading again holds none, and none is remembered
		resume: () => Promise.resolve({ role: TABLE_ROLE.none }),
		remembered: () => Promise.resolve([]),
		returnTo: () => Promise.resolve({ status: SEATING.unavailable, reason: UNAVAILABLE.forgotten }),
		forget: () => Promise.resolve(),
	};
}

export const webTableLink: TableLink = createWebTableLink(
	() => new Worker(new URL('./web-seat.worker.ts', import.meta.url), { type: 'module' }),
	SEAT_DIR,
);
