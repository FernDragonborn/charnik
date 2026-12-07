import { describe, expect, it } from 'vitest';
import { LOG_KIND, type LogKind } from '#lib/character/log-kind.ts';
import { ADVANTAGE_MODE } from '#lib/rules/dice.ts';
import type { RollLogEntry } from '#lib/combat/roll.ts';
import { rolledSince } from './initiative-offer.svelte.ts';

const entry = (at: number, kind?: LogKind): RollLogEntry => ({
	label: 'Line',
	expr: '',
	dice: [],
	d20s: [],
	advantage: ADVANTAGE_MODE.neither,
	mod: 0,
	total: at,
	at,
	...(kind ? { kind } : {}),
});

describe('the initiative offer', () => {
	it('stands until a roll of any kind lands above the line noted when combat began', () => {
		const head = entry(1);
		expect(rolledSince([head], head)).toBe(false);
		expect(rolledSince([entry(2, LOG_KIND.resource), head], head)).toBe(false);
		expect(rolledSince([entry(3), entry(2, LOG_KIND.resource), head], head)).toBe(true);
	});

	it('counts the first roll of an empty log, and a noted line rewritten in place', () => {
		expect(rolledSince([], undefined)).toBe(false);
		expect(rolledSince([entry(1)], undefined)).toBe(true);
		expect(rolledSince([entry(1)], entry(1))).toBe(true);
	});
});
