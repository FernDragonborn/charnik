import { describe, expect, it } from 'vitest';
import { savedAgo } from './format';

/** Answers with the key and its count, so the test reads which sentence was asked for. */
const t = (key: string, o?: { values?: Record<string, unknown> }) =>
	`${key}${o?.values ? `:${String(o.values['count'])}` : ''}`;

describe('savedAgo', () => {
	const now = Date.parse('2026-12-04T12:00:00Z');
	it('picks the unit that fits', () => {
		expect(savedAgo('2026-12-04T11:59:40Z', t, now)).toBe('drafts.agoNow');
		expect(savedAgo('2026-12-04T11:55:00Z', t, now)).toBe('drafts.agoMinutes:5');
		expect(savedAgo('2026-12-04T09:00:00Z', t, now)).toBe('drafts.agoHours:3');
		expect(savedAgo('2026-12-01T12:00:00Z', t, now)).toBe('drafts.agoDays:3');
	});
});
