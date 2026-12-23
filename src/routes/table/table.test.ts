/*
 * The Table view-model against a table link that reaches nobody: what a GM's seat keeps of the
 * players at it, and what a player's seat does with what the GM asks — on the real sheet, through
 * the sheet's own actions.
 */
import 'fake-indexeddb/auto'; // accepting a request saves the character
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { registerDiceTray } from '#lib/dice/tray.svelte.ts';
import { ADVANTAGE_MODE, rollPool } from '#lib/rules/dice.ts';
import { loadPacks } from '../../test-support/real-content';
import type { ContentGraph } from '#lib/content/loader.ts';
import type { Character } from '#lib/character/schema.ts';
import { demoCharacter } from '#lib/demo/sheet.ts';
import { startI18n, locale, waitLocale } from '#lib/i18n/index.ts';
import {
	AUDIENCE,
	CLOSE_REASON,
	CONNECTION,
	LOG_BODY,
	DELIVERY,
	REQUESTED_ROLL,
	SEATING,
	TABLE_ANSWER,
	TABLE_EVENT,
	TABLE_REQUEST,
	UNAVAILABLE,
	type GmEvent,
	type GmSeat,
	type HeldSeat,
	type LogBody,
	type RememberedTable,
	type Returned,
	type Audience,
	type LogRecord,
	type PlayerEvent,
	type PlayerSeat,
	type TableAnswer,
	type TableLink,
	type TableRequest,
	type TableRole,
} from '#lib/table-link/types.ts';
import { tableViewOf } from '#lib/table-link/view.ts';
import { LINES_PER_RECORD, type TableView } from '#lib/table-link/wire-schema.ts';
import { combat } from '../combat/combat-view-model.svelte';
import { ASK_STATUS, NO_CHARACTER, TABLE_ROLE, TableVM } from './table-view-model.svelte';
import type { PendingRequest } from './player-requests.svelte';
import { rollPassed } from './requested-roll';
import { plainRollName } from './table-log.svelte';

const NO_SEAT_HELD = () => Promise.resolve({ role: TABLE_ROLE.none });
const REMEMBERS_NOTHING = {
	remembered: () => Promise.resolve([]),
	returnTo: () => Promise.resolve({ status: SEATING.unavailable, reason: UNAVAILABLE.forgotten }),
	forget: () => Promise.resolve(),
} satisfies Pick<TableLink, 'remembered' | 'returnTo' | 'forget'>;

/** A table link whose other side is this test. `held` is the seat the app kept from a page that
 *  was here before. */
function tableOfOne(held: TableRole = TABLE_ROLE.none) {
	const heard = {
		views: [] as TableView[],
		answers: [] as { requestId: string; answer: TableAnswer }[],
		requests: [] as { participant: string; request: TableRequest }[],
		dismissed: [] as string[],
		/** What the GM answers the native question a dismissal raises. */
		dismissAnswer: true,
		records: [] as LogBody[],
		left: 0,
		redials: 0,
		forgotten: [] as string[],
		shelf: [] as RememberedTable[],
	};
	let toPlayer: (event: PlayerEvent) => void = () => {};
	let toGm: (event: GmEvent) => void = () => {};
	const playerSeat: PlayerSeat = {
		table: 'table-1',
		code: '123-456',
		leave: () => Promise.resolve(void heard.left++),
		subscribe: (listener) => {
			toPlayer = listener;
			return Promise.resolve(() => {});
		},
		publish: (character, sheet) => {
			heard.views.push(tableViewOf(character, sheet));
			return Promise.resolve(DELIVERY.delivered);
		},
		respond: (requestId, answer) => {
			heard.answers.push({ requestId, answer });
			return Promise.resolve(DELIVERY.delivered);
		},
		redial: () => Promise.resolve(void heard.redials++),
		record: (body) => Promise.resolve(void heard.records.push(body)).then(() => DELIVERY.delivered),
	};
	const gmSeat: GmSeat = {
		table: 'table-1',
		invite: 'charnik-table:first',
		tableCode: '123-456',
		leave: () => Promise.resolve(void heard.left++),
		subscribe: (listener) => {
			toGm = listener;
			return Promise.resolve(() => {});
		},
		request: (participant, request) => {
			heard.requests.push({ participant, request });
			return Promise.resolve(
				participant === 'gone'
					? { delivery: DELIVERY.notDelivered }
					: { delivery: DELIVERY.delivered, requestId: `r-${heard.requests.length}` },
			);
		},
		dismiss: (participant) => {
			heard.dismissed.push(participant);
			return Promise.resolve(heard.dismissAnswer);
		},
		setDoor: (open) => Promise.resolve(open ? 'charnik-table:second' : null),
		record: (body) => Promise.resolve(void heard.records.push(body)).then(() => DELIVERY.delivered),
	};
	const link: TableLink = {
		available: () => Promise.resolve(true),
		hosts: true,
		host: () => Promise.resolve({ status: SEATING.seated, seat: gmSeat }),
		join: () => Promise.resolve({ status: SEATING.seated, seat: playerSeat }),
		resume: (): Promise<HeldSeat> => {
			if (held === TABLE_ROLE.gm)
				return Promise.resolve({ role: held, seat: gmSeat, name: 'Thursday' });
			if (held === TABLE_ROLE.player) return Promise.resolve({ role: held, seat: playerSeat });
			return NO_SEAT_HELD();
		},
		remembered: () => Promise.resolve([...heard.shelf]),
		returnTo: (remembered): Promise<Returned> => {
			if (!heard.shelf.includes(remembered))
				return Promise.resolve({ status: SEATING.unavailable, reason: UNAVAILABLE.forgotten });
			return Promise.resolve({
				status: SEATING.seated,
				held:
					remembered.role === TABLE_ROLE.gm
						? { role: remembered.role, seat: gmSeat, name: remembered.name }
						: { role: remembered.role, seat: playerSeat },
			});
		},
		forget: (table) => {
			heard.forgotten.push(table);
			heard.shelf = heard.shelf.filter((kept) => kept.table !== table);
			return Promise.resolve();
		},
	};
	return {
		table: new TableVM(() => link),
		heard,
		tellPlayer: (event: PlayerEvent) => toPlayer(event),
		tellGm: (event: GmEvent) => toGm(event),
	};
}

let graph: ContentGraph;
let character: Character;

beforeAll(async () => {
	await startI18n('en');
	void locale.set('en');
	await waitLocale();
	graph = await loadPacks('srd-2024');
});

beforeEach(() => {
	character = demoCharacter();
	combat.graph = graph;
	combat.character = character;
	combat.journal.log = [];
});

/** Seat the open character and have the GM ask one thing of it. */
async function askedOf(request: TableRequest, requestId = 'r-1') {
	const seated = tableOfOne();
	await seated.table.join('an invite');
	seated.tellPlayer({ kind: TABLE_EVENT.connection, state: CONNECTION.connected });
	seated.tellPlayer({ kind: TABLE_EVENT.request, requestId, request });
	const pending = seated.table.asks.requests[0] as PendingRequest;
	return { ...seated, pending };
}

describe("a player's seat", () => {
	it('sits as the open character and says what its sheet says once it is let in', async () => {
		const { table, heard, tellPlayer } = tableOfOne();
		await table.join('an invite');
		expect(table.role).toBe(TABLE_ROLE.player);
		expect(table.code).toBe('123-456');
		expect(heard.views).toHaveLength(0);

		tellPlayer({ kind: TABLE_EVENT.connection, state: CONNECTION.waiting });
		expect(table.connection).toBe(CONNECTION.waiting);
		tellPlayer({ kind: TABLE_EVENT.connection, state: CONNECTION.connected });
		await Promise.resolve();
		expect(heard.views.at(-1)?.name).toBe(character.build.name);
	});

	it('has nobody to sit down as without a character', async () => {
		combat.character = null;
		combat.load = () => Promise.resolve();
		const { table } = tableOfOne();
		await table.join('an invite');
		expect(table.role).toBe(TABLE_ROLE.none);
		expect(table.problem).toBe(NO_CHARACTER);
	});

	it('takes a hit the GM sends through its own defenses, and only on a press', async () => {
		const { table, heard, pending } = await askedOf({
			kind: TABLE_REQUEST.damage,
			amount: 10,
			type: 'fire',
		});
		const before = character.play.hp.current + character.play.hp.temp;
		expect(character.play.hp.current + character.play.hp.temp).toBe(before);

		await table.asks.accept(pending);
		// the demo character resists fire: ten becomes five
		expect(character.play.hp.current + character.play.hp.temp).toBe(before - 5);
		expect(heard.answers).toEqual([
			{ requestId: 'r-1', answer: { outcome: TABLE_ANSWER.accepted } },
		]);
		expect(table.asks.requests).toEqual([]);
	});

	it('is healed by what the GM sends', async () => {
		const { table, pending } = await askedOf({ kind: TABLE_REQUEST.heal, amount: 4 });
		const before = character.play.hp.current;
		await table.asks.accept(pending);
		expect(character.play.hp.current).toBe(before + 4);
	});

	it('takes a state by its catalog id, once', async () => {
		const { table, pending } = await askedOf({ kind: TABLE_REQUEST.effect, id: 'prone' });
		expect(combat.sheet?.facts.conditions).not.toContain('prone');
		await table.asks.accept(pending);
		expect(combat.sheet?.facts.conditions).toContain('prone');

		const again = await askedOf({ kind: TABLE_REQUEST.effect, id: 'prone' }, 'r-2');
		const count = character.play.effects.length;
		await again.table.asks.accept(again.pending);
		expect(character.play.effects).toHaveLength(count);
	});

	it('makes the roll it was asked for the way the sheet makes it, and sends it back', async () => {
		const { table, heard, pending } = await askedOf({
			kind: TABLE_REQUEST.roll,
			roll: REQUESTED_ROLL.savingThrow,
			id: 'wis',
			dc: 12,
		});
		await table.asks.accept(pending);

		const made = combat.journal.log.find((entry) => entry.labelKey === 'combat.roll.save.wis');
		expect(made).toBeDefined();
		const roll = heard.answers[0]?.answer.roll;
		expect(roll?.total).toBe(made?.total);
		expect(roll?.natural).toBeGreaterThanOrEqual(1);
		// the sheet's own bonus, not a number the GM sent
		expect(roll?.mod).toBe(combat.sheet?.abilities.wis.save.value);
		// an announced DC is answered on the player's side too
		const verdict = rollPassed(roll!, 12) ? 'table.notice.passed' : 'table.notice.failed';
		expect(combat.journal.log.some((entry) => entry.labelKey === verdict)).toBe(true);
	});

	describe('a roll built in the dice tray', () => {
		let unregister: () => void = () => {};
		const saveOfWisdom: TableRequest = {
			kind: TABLE_REQUEST.roll,
			roll: REQUESTED_ROLL.savingThrow,
			id: 'wis',
		};
		/** What the tray's Roll press hands the sheet: a throw the player may have added to. */
		const trayThrows = (extra: number) =>
			combat.recordTrayRolls([
				combat.journal.entryFor(
					{ text: 'Wisdom save', key: 'combat.roll.save.wis' },
					rollPool({ 20: 1 }, { mod: (combat.sheet?.abilities.wis.save.value ?? 0) + extra }),
				),
			]);
		beforeEach(() => {
			unregister = registerDiceTray(() => {});
		});
		afterEach(() => unregister());

		it('is offered only where a tray is mounted', async () => {
			const { table, pending } = await askedOf(saveOfWisdom);
			expect(table.asks.canBuildInTray(pending.request)).toBe(true);
			unregister();
			expect(table.asks.canBuildInTray(pending.request)).toBe(false);
			const hit = await askedOf({ kind: TABLE_REQUEST.heal, amount: 1 });
			expect(hit.table.asks.canBuildInTray(hit.pending.request)).toBe(false);
		});

		it('answers with what the tray rolled, the player’s additions included', async () => {
			const { table, heard, pending } = await askedOf(saveOfWisdom);
			await table.asks.buildInTray(pending);
			expect(table.asks.requests).toEqual([]);
			expect(table.asks.inTray).toBe(pending);
			expect(heard.answers).toEqual([]);

			trayThrows(4);
			await vi.waitFor(() => expect(heard.answers).toHaveLength(1));
			const made = combat.journal.log[0];
			expect(heard.answers[0]?.answer.roll?.total).toBe(made?.total);
			expect(heard.answers[0]?.answer.roll?.mod).toBe(
				(combat.sheet?.abilities.wis.save.value ?? 0) + 4,
			);
			expect(table.asks.inTray).toBeNull();

			// the next roll the tray makes is the player's own
			trayThrows(0);
			await Promise.resolve();
			expect(heard.answers).toHaveLength(1);
		});

		it('is asked again when another roll was built over it in the tray', async () => {
			const { table, heard, pending } = await askedOf(saveOfWisdom);
			await table.asks.buildInTray(pending);
			combat.rolls.recordTrayRolls([
				combat.journal.entryFor(
					{ text: 'STR check', key: 'combat.roll.check.str' },
					rollPool({ 20: 1 }, { mod: 0 }),
				),
			]);
			await Promise.resolve();
			expect(heard.answers).toEqual([]);
			expect(table.asks.requests).toEqual([pending]);
		});

		it('is asked again when the tray is put away unrolled', async () => {
			const { table, heard, pending } = await askedOf(saveOfWisdom);
			await table.asks.buildInTray(pending);
			combat.rolls.trayPutAway();
			expect(table.asks.requests).toEqual([pending]);
			expect(table.asks.inTray).toBeNull();

			trayThrows(0);
			await Promise.resolve();
			expect(heard.answers).toEqual([]);
		});
	});

	it('can only decline what names nothing its sheet has', async () => {
		const unknownSkill = await askedOf({
			kind: TABLE_REQUEST.roll,
			roll: REQUESTED_ROLL.skill,
			id: 'basket_weaving',
		});
		expect(unknownSkill.table.asks.canAccept(unknownSkill.pending.request)).toBe(false);
		await unknownSkill.table.asks.accept(unknownSkill.pending);
		expect(unknownSkill.heard.answers).toEqual([]);
		await unknownSkill.table.asks.decline(unknownSkill.pending);
		expect(unknownSkill.heard.answers).toEqual([
			{ requestId: 'r-1', answer: { outcome: TABLE_ANSWER.declined } },
		]);

		const unknownState = await askedOf({ kind: TABLE_REQUEST.effect, id: 'no_such_state' });
		expect(unknownState.table.asks.canAccept(unknownState.pending.request)).toBe(false);
	});

	it('keeps one of a repeated request, and declines unseen what it has no room for', async () => {
		const { table, heard, tellPlayer } = await askedOf({ kind: TABLE_REQUEST.heal, amount: 1 });
		tellPlayer({
			kind: TABLE_EVENT.request,
			requestId: 'r-1',
			request: { kind: TABLE_REQUEST.heal, amount: 999 },
		});
		expect(table.asks.requests).toHaveLength(1);

		for (let n = 2; n <= 40; n++)
			tellPlayer({
				kind: TABLE_EVENT.request,
				requestId: `r-${n}`,
				request: { kind: TABLE_REQUEST.heal, amount: 1 },
			});
		expect(table.asks.requests.length).toBeLessThan(40);
		const declined = heard.answers.filter(({ answer }) => answer.outcome === TABLE_ANSWER.declined);
		expect(table.asks.requests.length + declined.length).toBe(40);
	});

	it('keeps its seat while the connection is down, and dials at once when asked', async () => {
		const { table, heard, tellPlayer } = tableOfOne();
		await table.join('an invite');
		tellPlayer({ kind: TABLE_EVENT.connection, state: CONNECTION.connected });
		tellPlayer({ kind: TABLE_EVENT.connection, state: CONNECTION.reconnecting });
		expect(table.role).toBe(TABLE_ROLE.player);
		expect(table.connection).toBe(CONNECTION.reconnecting);
		await table.redial();
		expect(heard.redials).toBe(1);
		// back at the table, it says its sheet again
		const told = heard.views.length;
		tellPlayer({ kind: TABLE_EVENT.connection, state: CONNECTION.connected });
		await Promise.resolve();
		expect(heard.views.length).toBe(told + 1);
	});

	it('a seat refused for its version says whose Charnik is the older', async () => {
		const { table, tellPlayer } = await askedOf({ kind: TABLE_REQUEST.heal, amount: 1 });
		tellPlayer({
			kind: TABLE_EVENT.connection,
			state: CONNECTION.closed,
			reason: CLOSE_REASON.version,
			gmVersion: { version: '0.9.2', newer: true },
		});
		await Promise.resolve();
		expect(table.problem).toBe(CLOSE_REASON.version);
		expect(table.problemGap).toEqual({ version: '0.9.2', newer: true });
	});

	it('says why the seat ended, and holds none afterwards', async () => {
		const { table, heard, tellPlayer } = await askedOf({ kind: TABLE_REQUEST.heal, amount: 1 });
		tellPlayer({
			kind: TABLE_EVENT.connection,
			state: CONNECTION.closed,
			reason: CLOSE_REASON.dismissed,
		});
		await Promise.resolve();
		expect(table.role).toBe(TABLE_ROLE.none);
		expect(table.problem).toBe(CLOSE_REASON.dismissed);
		expect(table.asks.requests).toEqual([]);
		expect(heard.left).toBe(1);
	});
});

describe("a GM's seat", () => {
	const lira = { id: 'p-1', name: 'Lira' };
	async function hosting() {
		const seated = tableOfOne();
		await seated.table.host('Thursday');
		seated.tellGm({ kind: TABLE_EVENT.participantJoined, participant: lira });
		return seated;
	}

	it('keeps who sat down, the sheet they show, and that they dropped', async () => {
		const { table, tellGm } = await hosting();
		expect(table.role).toBe(TABLE_ROLE.gm);
		expect(table.invite).toBe('charnik-table:first');
		expect(table.players).toEqual([{ ...lira, view: null, present: true }]);

		const view = tableViewOf(character, combat.sheet!);
		tellGm({ kind: TABLE_EVENT.view, participant: 'p-1', view });
		expect(table.players[0]?.view?.hp).toEqual(view.hp);
		// a sheet from nobody at the table is nobody's
		tellGm({ kind: TABLE_EVENT.view, participant: 'p-9', view });
		expect(table.players).toHaveLength(1);

		tellGm({ kind: TABLE_EVENT.participantLeft, participant: 'p-1' });
		expect(table.players[0]?.present).toBe(false);
		tellGm({ kind: TABLE_EVENT.participantJoined, participant: lira });
		expect(table.players).toHaveLength(1);
		expect(table.players[0]?.present).toBe(true);
		expect(table.players[0]?.view).not.toBeNull();
	});

	it('tells the GM when the characters are built in different editions', async () => {
		const { table, tellGm } = await hosting();
		const view = tableViewOf(character, combat.sheet!);
		tellGm({ kind: TABLE_EVENT.participantJoined, participant: { id: 'p-2', name: 'Bevan' } });
		tellGm({ kind: TABLE_EVENT.view, participant: 'p-1', view: { ...view, system: '5e' } });
		expect(table.editionsAtTable).toHaveLength(1);
		tellGm({ kind: TABLE_EVENT.view, participant: 'p-2', view: { ...view, system: '5.5e' } });
		expect(table.editionsAtTable.map(({ names }) => names)).toEqual([['Lira'], ['Bevan']]);
		expect(table.whoPlaysWhat).toMatch(/Lira.*Bevan/);
	});

	it('holds a roll to its DC whether or not the player was told it', async () => {
		const { table, heard, tellGm } = await hosting();
		const request = { kind: TABLE_REQUEST.roll, roll: REQUESTED_ROLL.skill, id: 'stealth' };
		await table.asking.ask(['p-1'], request, 15);
		expect(heard.requests).toEqual([{ participant: 'p-1', request }]);
		expect(table.asking.asked[0]).toMatchObject({
			name: 'Lira',
			dc: 15,
			status: ASK_STATUS.pending,
		});

		const roll = { total: 17, natural: 14, advantage: 'neither', mod: 3 } as const;
		// only the one who was asked answers
		tellGm({
			kind: TABLE_EVENT.answer,
			participant: 'p-9',
			requestId: 'r-1',
			answer: { outcome: TABLE_ANSWER.accepted, roll },
		});
		expect(table.asking.asked[0]?.status).toBe(ASK_STATUS.pending);
		tellGm({
			kind: TABLE_EVENT.answer,
			participant: 'p-1',
			requestId: 'r-1',
			answer: { outcome: TABLE_ANSWER.accepted, roll },
		});
		expect(table.asking.asked[0]).toMatchObject({ status: ASK_STATUS.accepted, roll });
		// and only once
		tellGm({
			kind: TABLE_EVENT.answer,
			participant: 'p-1',
			requestId: 'r-1',
			answer: { outcome: TABLE_ANSWER.declined },
		});
		expect(table.asking.asked[0]?.status).toBe(ASK_STATUS.accepted);
	});

	it('keeps no row for a request that reached nobody', async () => {
		const { table } = await hosting();
		await table.asking.ask(['gone'], { kind: TABLE_REQUEST.heal, amount: 1 });
		expect(table.asking.asked).toEqual([]);
	});

	/* audit-nov-17 T10: the page's own code could send a player away with no question asked */
	it('keeps the player when the GM says no in the question window', async () => {
		const { table, heard } = await hosting();
		heard.dismissAnswer = false;
		await table.dismiss('p-1');
		expect(table.players).toHaveLength(1);
	});

	it('shuts and reopens the door, dismisses a player, and closes the table', async () => {
		const { table, heard } = await hosting();
		await table.setDoor(false);
		expect(table.invite).toBeNull();
		await table.setDoor(true);
		expect(table.invite).toBe('charnik-table:second');

		await table.dismiss('p-1');
		expect(heard.dismissed).toEqual(['p-1']);
		expect(table.players).toEqual([]);

		await table.leave();
		expect(table.role).toBe(TABLE_ROLE.none);
		expect(table.problem).toBeNull();
		expect(heard.left).toBe(1);
	});
});

describe('a page that loads again', () => {
	const lira = { id: 'p-1', name: 'Lira' };

	it("picks up the GM's table: its name, its invitation, and who the app says is at it", async () => {
		const { table, tellGm, heard } = tableOfOne(TABLE_ROLE.gm);
		await table.resume();
		expect(table.role).toBe(TABLE_ROLE.gm);
		expect(table.tableName).toBe('Thursday');
		expect(table.invite).toBe('charnik-table:first');
		// the log of asks was the page's own
		expect(table.asking.asked).toEqual([]);

		const view = tableViewOf(character, combat.sheet!);
		tellGm({ kind: TABLE_EVENT.participantJoined, participant: lira });
		tellGm({ kind: TABLE_EVENT.view, participant: 'p-1', view });
		expect(table.players).toEqual([{ ...lira, view, present: true }]);

		// and it is a seat like any other: it asks, and it closes the table
		await table.asking.ask(['p-1'], { kind: TABLE_REQUEST.heal, amount: 2 });
		expect(heard.requests).toHaveLength(1);
		await table.leave();
		expect(heard.left).toBe(1);
	});

	it("picks up a player's seat, says its sheet again, and shows what still waits", async () => {
		const { table, tellPlayer, heard } = tableOfOne(TABLE_ROLE.player);
		await table.resume();
		expect(table.role).toBe(TABLE_ROLE.player);
		expect(table.code).toBe('123-456');

		tellPlayer({ kind: TABLE_EVENT.connection, state: CONNECTION.connected });
		await Promise.resolve();
		expect(heard.views.at(-1)?.name).toBe(character.build.name);
		tellPlayer({
			kind: TABLE_EVENT.request,
			requestId: 'r-1',
			request: { kind: TABLE_REQUEST.heal, amount: 2 },
		});
		expect(table.asks.requests).toHaveLength(1);
	});

	describe('with somewhere to keep a log', () => {
		beforeEach(() => {
			const kept = new Map<string, string>();
			vi.stubGlobal('sessionStorage', {
				getItem: (key: string) => kept.get(key) ?? null,
				setItem: (key: string, value: string) => void kept.set(key, value),
				removeItem: (key: string) => void kept.delete(key),
			});
		});
		afterEach(() => vi.unstubAllGlobals());

		it("finds the GM's log of asks, and an answer the last page missed lands on its row", async () => {
			const before = tableOfOne();
			await before.table.host('Thursday');
			before.tellGm({ kind: TABLE_EVENT.participantJoined, participant: lira });
			const request = { kind: TABLE_REQUEST.roll, roll: REQUESTED_ROLL.skill, id: 'stealth' };
			await before.table.asking.ask(['p-1'], request, 15);

			// the page goes and another loads over the same seat
			const { table, tellGm } = tableOfOne(TABLE_ROLE.gm);
			await table.resume();
			expect(table.asking.asked).toMatchObject([
				{ requestId: 'r-1', name: 'Lira', request, dc: 15, status: ASK_STATUS.pending },
			]);
			const roll = { total: 17, natural: 14, advantage: 'neither', mod: 3 } as const;
			tellGm({
				kind: TABLE_EVENT.answer,
				participant: 'p-1',
				requestId: 'r-1',
				answer: { outcome: TABLE_ANSWER.accepted, roll },
			});
			expect(table.asking.asked[0]).toMatchObject({ status: ASK_STATUS.accepted, roll });

			// and the answer is kept too: a third page sees the row answered
			const third = tableOfOne(TABLE_ROLE.gm);
			await third.table.resume();
			expect(third.table.asking.asked[0]).toMatchObject({ status: ASK_STATUS.accepted, roll });

			// a table that is over leaves no log for the next one
			await third.table.leave();
			const after = tableOfOne(TABLE_ROLE.gm);
			await after.table.resume();
			expect(after.table.asking.asked).toEqual([]);
		});
	});

	it('rebuilds a GM conversation from its signed records', async () => {
		const { table, tellGm } = tableOfOne(TABLE_ROLE.gm);
		await table.resume();
		const request = { kind: TABLE_REQUEST.roll, roll: REQUESTED_ROLL.skill, id: 'stealth' };
		const ask: GmEvent = {
			kind: TABLE_EVENT.record,
			mine: true,
			record: {
				table: 'gm',
				author: 'gm',
				at: 1,
				seq: 1,
				body: { kind: LOG_BODY.ask, requestId: 'r-1', participant: 'p-1', name: 'Lira', request },
			},
		};
		tellGm(ask);
		tellGm(ask);
		const answerBy = (author: string, outcome: TableAnswer['outcome']): GmEvent => ({
			kind: TABLE_EVENT.record,
			mine: false,
			record: {
				table: 'gm',
				author,
				at: 2,
				seq: 1,
				body: { kind: LOG_BODY.answer, requestId: 'r-1', answer: { outcome } },
			},
		});
		// only the player asked answers it
		tellGm(answerBy('p-2', TABLE_ANSWER.accepted));
		tellGm(answerBy('p-1', TABLE_ANSWER.declined));
		expect(table.asking.asked).toMatchObject([
			{ requestId: 'r-1', request, status: ASK_STATUS.declined },
		]);
		expect(table.asking.asked[0]?.dc).toBeUndefined();
		expect(table.log.shown).toEqual([]);
	});

	it('holds nothing where the app holds no seat, and leaves a seat already held alone', async () => {
		const { table } = tableOfOne();
		await table.resume();
		expect(table.role).toBe(TABLE_ROLE.none);
		expect(table.busy).toBe(false);

		await table.host('Thursday');
		await table.asking.ask([], { kind: TABLE_REQUEST.heal, amount: 1 });
		await table.resume();
		expect(table.role).toBe(TABLE_ROLE.gm);
	});
});

describe('a seat that was not given', () => {
	it('says why', async () => {
		const refusing: TableLink = {
			available: () => Promise.resolve(false),
			hosts: true,
			host: () =>
				Promise.resolve({ status: SEATING.unavailable, reason: UNAVAILABLE.relayUnreachable }),
			join: () => Promise.resolve({ status: SEATING.unavailable, reason: UNAVAILABLE.badInvite }),
			resume: NO_SEAT_HELD,
			...REMEMBERS_NOTHING,
		};
		const table = new TableVM(() => refusing);
		expect(await table.checkAvailable()).toBe(false);
		await table.host('Thursday');
		expect(table.problem).toBe(UNAVAILABLE.relayUnreachable);
		await table.join('nonsense');
		expect(table.problem).toBe(UNAVAILABLE.badInvite);
		expect(table.role).toBe(TABLE_ROLE.none);
	});
});

describe('a join the page asks about itself', () => {
	it('shows the question, dials nothing on a no, and says it is dialing after a yes', async () => {
		const QUESTION = { table: 'Thursday', code: '482-913', relay: 'relay.example' };
		let dialing: boolean | null = null;
		const link: TableLink = {
			available: () => Promise.resolve(true),
			hosts: false,
			host: () => Promise.resolve({ status: SEATING.unavailable, reason: UNAVAILABLE.noTable }),
			join: async ({ confirm }) => {
				if (!(await (confirm?.(QUESTION) ?? Promise.resolve(false))))
					return { status: SEATING.unavailable, reason: UNAVAILABLE.cancelled };
				dialing = table.joinQuestion.joining;
				return { status: SEATING.unavailable, reason: UNAVAILABLE.network };
			},
			resume: NO_SEAT_HELD,
			...REMEMBERS_NOTHING,
		};
		const table = new TableVM(() => link);
		const refused = table.join('an invitation');
		await vi.waitFor(() => expect(table.joinQuestion.open?.question).toEqual(QUESTION));
		table.joinQuestion.answer(false);
		await refused;
		expect(table.problem).toBe(UNAVAILABLE.cancelled);
		const tried = table.join('an invitation');
		await vi.waitFor(() => expect(table.joinQuestion.open).not.toBeNull());
		table.joinQuestion.answer(true);
		await tried;
		expect(dialing).toBe(true);
		expect(table.joinQuestion.joining).toBe(false);
		expect(table.problem).toBe(UNAVAILABLE.network);
	});
});

describe('whether the build has a table', () => {
	it('is asked once, and the first answer stands', async () => {
		let asked = 0;
		const link: TableLink = {
			available: () => Promise.resolve(++asked === 1),
			hosts: true,
			host: () => Promise.resolve({ status: SEATING.unavailable, reason: UNAVAILABLE.noTable }),
			join: () => Promise.resolve({ status: SEATING.unavailable, reason: UNAVAILABLE.noTable }),
			resume: NO_SEAT_HELD,
			...REMEMBERS_NOTHING,
		};
		const table = new TableVM(() => link);
		expect(await Promise.all([table.checkAvailable(), table.checkAvailable()])).toEqual([
			true,
			true,
		]);
		expect(await table.checkAvailable()).toBe(true);
		expect(asked).toBe(2);
	});
});

describe('a roll against a DC', () => {
	it('passes on meeting it, and a forced outcome decides over the number', () => {
		const roll = { total: 15, advantage: 'neither', mod: 2 } as const;
		expect(rollPassed(roll, 15)).toBe(true);
		expect(rollPassed(roll, 16)).toBe(false);
		expect(rollPassed({ ...roll, outcome: 'fail' }, 5)).toBe(false);
		expect(rollPassed({ ...roll, total: 0, outcome: 'succeed' }, 30)).toBe(true);
	});
});

describe("the table's log", () => {
	const roll = (
		author: string,
		seq: number,
		at: number,
		total = 12,
		more: { to?: Audience; reveals?: number } = {},
	): LogRecord => ({
		table: 'gm-key',
		author,
		seq,
		at,
		body: {
			kind: LOG_BODY.roll,
			lines: [
				{
					name: { text: 'DEX save', key: 'combat.roll.save.dex' },
					roll: { total, advantage: 'neither', mod: 2 },
				},
			],
			to: AUDIENCE.table,
			...more,
		},
	});
	const heardRecord = (record: LogRecord, name?: string, mine = false) => ({
		kind: TABLE_EVENT.record,
		record,
		...(name ? { name } : {}),
		mine,
	});

	it('shows the rolls it holds newest first, once each, under the name the GM let them in by', async () => {
		const { table, tellPlayer } = await askedOf({ kind: TABLE_REQUEST.heal, amount: 1 });
		tellPlayer(heardRecord(roll('lira', 2, 200), 'Lira'));
		tellPlayer(heardRecord(roll('lira', 1, 100), 'Lira'));
		tellPlayer(heardRecord(roll('lira', 1, 100), 'Lira'));
		tellPlayer(heardRecord(roll('gm-key', 1, 150)));
		expect(table.log.shown.map((line) => [line.record.author, line.record.seq, line.name])).toEqual(
			[
				['lira', 2, 'Lira'],
				['gm-key', 1, null],
				['lira', 1, 'Lira'],
			],
		);
	});

	it('places a roll told again where its new time puts it, once', async () => {
		const { table, tellPlayer } = await askedOf({ kind: TABLE_REQUEST.heal, amount: 1 });
		tellPlayer(heardRecord(roll('lira', 1, 300), 'Lira'));
		tellPlayer(heardRecord(roll('bevan', 1, 200), 'Bevan'));
		tellPlayer(heardRecord(roll('lira', 1, 100), 'Lira'));
		expect(table.log.shown.map((line) => line.record.author)).toEqual(['bevan', 'lira']);
	});

	it('drops a hidden roll, even one whose hide came first', async () => {
		const { table, tellPlayer } = await askedOf({ kind: TABLE_REQUEST.heal, amount: 1 });
		const hide = (author: string, seq: number): LogRecord => ({
			table: 'gm-key',
			author: 'gm-key',
			seq: 9,
			at: 999,
			body: { kind: LOG_BODY.hide, author, seq },
		});
		tellPlayer(heardRecord(hide('lira', 2)));
		tellPlayer(heardRecord(roll('lira', 1, 100), 'Lira'));
		tellPlayer(heardRecord(roll('lira', 2, 200), 'Lira'));
		expect(table.log.shown.map((line) => line.record.seq)).toEqual([1]);
	});

	it('writes one press as one action, and an action past a record in more than one', async () => {
		const { table, heard } = await askedOf({ kind: TABLE_REQUEST.heal, amount: 1 });
		const stop = table.publishing.keepPublishing();
		const line = (at: number) => ({
			label: `Ray ${at}`,
			expr: '',
			dice: [],
			d20s: [],
			advantage: ADVANTAGE_MODE.neither,
			mod: 0,
			total: 5,
			at,
		});
		combat.journal.recordRolls([line(1), line(2), line(3)]);
		combat.journal.recordRolls(Array.from({ length: LINES_PER_RECORD + 2 }, (_, at) => line(at)));
		expect(
			heard.records.map((body) => (body.kind === LOG_BODY.roll ? body.lines.length : 0)),
		).toEqual([3, LINES_PER_RECORD, 2]);
		await table.leave();
		stop();
	});

	it("writes the sheet's rolls to whom the person said, and only while seated", async () => {
		const { table, heard } = await askedOf({ kind: TABLE_REQUEST.heal, amount: 1 });
		const stop = table.publishing.keepPublishing();
		combat.roll({ text: 'WIS save', key: 'combat.roll.save.wis' }, 3, new Event('tap'), 'save.wis');
		table.publishing.rollsTo = AUDIENCE.gm;
		combat.roll({ text: 'WIS save', key: 'combat.roll.save.wis' }, 3, new Event('tap'), 'save.wis');
		table.publishing.rollsTo = AUDIENCE.table;
		expect(heard.records.map((body) => body.kind === LOG_BODY.roll && body.to)).toEqual([
			AUDIENCE.table,
			AUDIENCE.gm,
		]);
		const first = heard.records[0];
		expect(first?.kind === LOG_BODY.roll && first.lines[0]?.name).toEqual({
			text: 'WIS save',
			key: 'combat.roll.save.wis',
		});
		await table.leave();
		combat.roll({ text: 'WIS save', key: 'combat.roll.save.wis' }, 3, new Event('tap'), 'save.wis');
		expect(heard.records).toHaveLength(2);
		stop();
	});

	it("lets a player hide only their own roll, and the GM anyone's", async () => {
		const seated = await askedOf({ kind: TABLE_REQUEST.heal, amount: 1 });
		seated.tellPlayer(heardRecord(roll('me', 1, 100), undefined, true));
		seated.tellPlayer(heardRecord(roll('lira', 1, 110), 'Lira'));
		const [theirs, mine] = seated.table.log.shown;
		expect(seated.table.log.canHide(theirs!)).toBe(false);
		seated.table.log.hide(theirs!);
		seated.table.log.hide(mine!);
		expect(seated.heard.records).toEqual([{ kind: LOG_BODY.hide, author: 'me', seq: 1 }]);

		const gm = tableOfOne();
		await gm.table.host('Thursday');
		gm.tellGm(heardRecord(roll('lira', 1, 100), 'Lira'));
		const [line] = gm.table.log.shown;
		expect(gm.table.log.canHide(line!)).toBe(true);
	});

	it('shows the table a roll of its own kept to the GM, which then stands where it stood', async () => {
		const seated = await askedOf({ kind: TABLE_REQUEST.heal, amount: 1 });
		const kept = roll('me', 1, 100, 12, { to: AUDIENCE.gm });
		seated.tellPlayer(heardRecord(kept, undefined, true));
		seated.tellPlayer(heardRecord(roll('lira', 1, 110), 'Lira'));
		const [theirs, mine] = seated.table.log.shown;
		expect([seated.table.log.canReveal(theirs!), seated.table.log.canReveal(mine!)]).toEqual([
			false,
			true,
		]);
		seated.table.log.reveal(mine!);
		expect(seated.heard.records).toEqual([
			{
				kind: LOG_BODY.roll,
				lines: kept.body.kind === LOG_BODY.roll ? kept.body.lines : [],
				to: AUDIENCE.table,
				reveals: 1,
			},
		]);
		// Rust writes the reveal at the kept roll's time; the kept one gives way to it
		const shown = roll('me', 3, 100, 12, { reveals: 1 });
		seated.tellPlayer(heardRecord(shown, undefined, true));
		seated.tellPlayer(heardRecord(kept, undefined, true));
		expect(seated.table.log.shown.map((line) => [line.record.seq, line.record.body.to])).toEqual([
			[1, AUDIENCE.table],
			[3, AUDIENCE.table],
		]);
	});

	it("cuts a roll's words to what Rust keeps", () => {
		expect(plainRollName('  Fire\u202Eball\u0007 ')).toBe('Fireball');
		expect(plainRollName('x'.repeat(60))).toHaveLength(40);
	});
});

describe('a table this app sat at before', () => {
	const thursday: RememberedTable = { table: 'table-1', role: TABLE_ROLE.gm, name: 'Thursday' };
	const sunday: RememberedTable = { table: 'table-2', role: TABLE_ROLE.player, name: 'Sunday' };

	it('is listed, and returned to in the role it was taken in', async () => {
		const { table, heard } = tableOfOne();
		heard.shelf = [thursday, sunday];
		await table.loadRemembered();
		expect(table.remembered.map((kept) => kept.name)).toEqual(['Thursday', 'Sunday']);

		await table.returnTo(thursday);
		expect(table.role).toBe(TABLE_ROLE.gm);
		expect(table.tableName).toBe('Thursday');
		await table.leave();

		await table.returnTo(sunday);
		expect(table.role).toBe(TABLE_ROLE.player);
	});

	it("names the table a player's seat is at, and forgets it with the seat", async () => {
		const { table, heard } = tableOfOne();
		// the fake's player seat is always at table-1
		const friday: RememberedTable = { table: 'table-1', role: TABLE_ROLE.player, name: 'Friday' };
		heard.shelf = [friday];
		await table.loadRemembered();
		await table.returnTo(friday);
		expect(table.seatTableName).toBe('Friday');
		await table.leave();
		expect(table.seatTableName).toBe('');
	});

	it('is forgotten on asking, and one gone from under the app says so', async () => {
		const { table, heard } = tableOfOne();
		heard.shelf = [thursday, sunday];
		await table.loadRemembered();
		await table.forget(sunday);
		expect(heard.forgotten).toEqual(['table-2']);
		expect(table.remembered).toEqual([thursday]);

		heard.shelf = [];
		await table.returnTo(thursday);
		expect(table.problem).toBe(UNAVAILABLE.forgotten);
		expect(table.role).toBe(TABLE_ROLE.none);
		expect(table.remembered).toEqual([]);
	});
});
