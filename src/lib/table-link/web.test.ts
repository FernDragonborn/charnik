/* The web seat's TableLink over a worker that answers the way `web-seat.worker.ts` does. */
import { describe, expect, it } from 'vitest';
import { deriveSheet } from '#lib/character/derive.ts';
import { demoCharacter } from '#lib/demo/sheet.ts';
import { loadPacks } from '../../test-support/real-content';
import {
	CONNECTION,
	DELIVERY,
	RELAY_MODE,
	SEATING,
	TABLE_EVENT,
	TABLE_ROLE,
	UNAVAILABLE,
	type PlayerEvent,
} from './types';
import { createWebTableLink } from './web';
import type { SeatAsk, SeatTold } from './web-seat-protocol';

/** A worker that answers each ask with `answer`, and can say an event the way the seat does. */
class FakeSeatWorker {
	onmessage: ((message: MessageEvent<SeatTold>) => void) | null = null;
	asked: SeatAsk[] = [];
	terminated = false;
	constructor(private readonly answer: (ask: SeatAsk) => SeatTold) {}
	postMessage(ask: SeatAsk): void {
		this.asked.push(ask);
		queueMicrotask(() => this.say(this.answer(ask)));
	}
	say(told: SeatTold): void {
		this.onmessage?.({ data: told } as MessageEvent<SeatTold>);
	}
	terminate(): void {
		this.terminated = true;
	}
}

const QUESTION = { table: 'Thursday', code: '482-913', relay: 'euw1-1.relay.n0.iroh.network' };
const JOIN = {
	invite: 'an invitation',
	name: 'Lira',
	locale: 'en',
	confirm: () => Promise.resolve(true),
};

function linkOver(answer: (ask: SeatAsk) => SeatTold) {
	const workers: FakeSeatWorker[] = [];
	const link = createWebTableLink(() => {
		const worker = new FakeSeatWorker(answer);
		workers.push(worker);
		return worker as unknown as Worker;
	}, '/table-seat');
	return { link, workers };
}

const seated = (ask: SeatAsk): SeatTold =>
	ask.op === 'describe'
		? { id: ask.id, ok: true, value: JSON.stringify(QUESTION) }
		: ask.op === 'join'
			? { id: ask.id, ok: true, value: '123-456' }
			: { id: ask.id, ok: true, value: JSON.stringify(DELIVERY.delivered) };

describe('the web seat', () => {
	it('joins, reads its code, and hears the events said before anybody listened', async () => {
		const { link, workers } = linkOver(seated);
		const seating = await link.join(JOIN);
		if (seating.status !== SEATING.seated) throw new Error('not seated');
		expect(seating.seat.code).toBe('123-456');
		const worker = workers[0]!;
		const table = seating.seat.table;
		worker.say({
			event: JSON.stringify({ kind: TABLE_EVENT.connection, table, state: CONNECTION.connected }),
		});
		// another table's event, and one that is not an event, are not this seat's to hear
		worker.say({
			event: JSON.stringify({
				kind: TABLE_EVENT.connection,
				table: 'other',
				state: CONNECTION.connected,
			}),
		});
		worker.say({ event: JSON.stringify({ kind: 'nonsense' }) });
		const heard: PlayerEvent[] = [];
		await seating.seat.subscribe((event) => heard.push(event));
		expect(heard).toEqual([{ kind: TABLE_EVENT.connection, table, state: CONNECTION.connected }]);
	});

	it('publishes the view the GM will hold it to, and says it was delivered', async () => {
		const { link, workers } = linkOver(seated);
		const seating = await link.join(JOIN);
		if (seating.status !== SEATING.seated) throw new Error('not seated');
		const graph = await loadPacks('srd-2024');
		const character = demoCharacter();
		const delivery = await seating.seat.publish(character, deriveSheet(character, graph));
		expect(delivery).toBe(DELIVERY.delivered);
		const ask = workers[0]!.asked.find((a) => a.op === 'publish');
		expect(ask && 'view' in ask && JSON.parse(ask.view)).toMatchObject({
			name: character.build.name,
		});
	});

	it("is refused with Rust's own reason, and with the network for anything else", async () => {
		const relayless = linkOver((ask) => ({
			id: ask.id,
			ok: false,
			reason: JSON.stringify(UNAVAILABLE.badRelay),
		}));
		expect(await relayless.link.join(JOIN)).toEqual({
			status: SEATING.unavailable,
			reason: UNAVAILABLE.badRelay,
		});
		expect(relayless.workers[0]!.terminated).toBe(true);
		const broken = linkOver((ask) => ({
			id: ask.id,
			ok: false,
			reason: 'TypeError: failed to fetch',
		}));
		expect(await broken.link.join(JOIN)).toEqual({
			status: SEATING.unavailable,
			reason: UNAVAILABLE.network,
		});
	});

	it('asks the page about what the seat read off the invitation, and dials nothing on a no', async () => {
		const { link, workers } = linkOver(seated);
		const asked: unknown[] = [];
		const seating = await link.join({
			...JOIN,
			confirm: (question) => {
				asked.push(question);
				return Promise.resolve(false);
			},
		});
		expect(asked).toEqual([QUESTION]);
		expect(seating).toEqual({ status: SEATING.unavailable, reason: UNAVAILABLE.cancelled });
		expect(workers[0]!.asked.map((a) => a.op)).toEqual(['describe']);
		expect(workers[0]!.terminated).toBe(true);
		// with nobody to ask, nothing is joined either
		const unasked = linkOver(seated);
		const { confirm: _unused, ...withoutConfirm } = JOIN;
		expect(await unasked.link.join(withoutConfirm)).toEqual({
			status: SEATING.unavailable,
			reason: UNAVAILABLE.cancelled,
		});
	});

	it('opens no table, holds no seat across a reload, and remembers nothing', async () => {
		const { link } = linkOver(seated);
		expect(link.hosts).toBe(false);
		expect(await link.host({ name: 'T', relay: { mode: RELAY_MODE.n0 }, locale: 'en' })).toEqual({
			status: SEATING.unavailable,
			reason: UNAVAILABLE.noTable,
		});
		expect(await link.resume()).toEqual({ role: TABLE_ROLE.none });
		expect(await link.remembered()).toEqual([]);
	});
});
