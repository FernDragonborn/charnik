/*
 * What the page and the web seat's worker say to each other. The page asks, each ask carrying an id
 * its reply repeats; the seat's table events come unasked, as the JSON the Rust side serialised.
 */

/** An ask the page sends the worker. */
export type SeatAsk =
	| { op: 'describe'; id: number; glue: string; invite: string }
	| { op: 'join'; id: number; glue: string; table: string; invite: string; name: string }
	| { op: 'publish'; id: number; view: string }
	| { op: 'respond'; id: number; requestId: string; answer: string }
	| { op: 'record'; id: number; body: string }
	| { op: 'redial'; id: number }
	| { op: 'leave'; id: number };

/** What the worker sends back: the reply to an ask, or a table event nobody asked for. */
export type SeatTold =
	| { id: number; ok: true; value: string }
	| { id: number; ok: false; reason: string }
	| { event: string };
