/*
 * The web seat's worker: it loads the seat's wasm and holds the one seat a page sits in, so the key
 * search, the endpoint and its tasks never run on the page's thread (`internals/table-link.md` ▸
 * A seat in a browser). The wasm is fetched at the address the page names, from the built site's
 * `table-seat/`, and is not part of the bundle.
 */
import type { SeatAsk, SeatTold } from './web-seat-protocol';

/** The seat's exports, as `src-tauri/table-link-web` gives them through wasm-bindgen. */
interface SeatModule {
	default(): Promise<unknown>;
	describe(invite: string): string;
	join(table: string, invite: string, name: string, onEvent: (json: string) => void): Promise<Seat>;
}
interface Seat {
	code(): string;
	publish(view: string): string;
	respond(requestId: string, answer: string): string;
	record(body: string): string;
	redial(): void;
	leave(): Promise<void>;
}

const tell = (told: SeatTold): void => postMessage(told);
let seat: Seat | null = null;
let loaded: SeatModule | null = null;

async function load(url: string): Promise<SeatModule> {
	if (!loaded) {
		const glue = (await import(/* @vite-ignore */ url)) as SeatModule;
		await glue.default();
		loaded = glue;
	}
	return loaded;
}

async function answer(ask: SeatAsk): Promise<string> {
	if (ask.op === 'describe') return (await load(ask.glue)).describe(ask.invite);
	if (ask.op === 'join') {
		const glue = await load(ask.glue);
		seat = await glue.join(ask.table, ask.invite, ask.name, (event) => tell({ event }));
		return seat.code();
	}
	if (!seat) throw new Error('no seat');
	switch (ask.op) {
		case 'publish':
			return seat.publish(ask.view);
		case 'respond':
			return seat.respond(ask.requestId, ask.answer);
		case 'record':
			return seat.record(ask.body);
		case 'redial':
			seat.redial();
			return '';
		case 'leave':
			await seat.leave();
			seat = null;
			return '';
	}
}

onmessage = (message: MessageEvent<SeatAsk>) => {
	const ask = message.data;
	answer(ask).then(
		(value) => tell({ id: ask.id, ok: true, value }),
		// a refusal from Rust is its `Unavailable` as JSON; anything else is said as it was thrown
		(e: unknown) => tell({ id: ask.id, ok: false, reason: String(e) }),
	);
};
