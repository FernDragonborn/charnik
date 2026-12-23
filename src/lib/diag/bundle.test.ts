import { describe, it, expect } from 'vitest';
import { newCharacter, classRow } from '#lib/character/schema.ts';
import { buildDiagnostics, summarizeCharacter, formatBundle, redactText } from './bundle';
import { LogLevel, type LogEntry } from './logger';

/** A character carrying obvious PII markers, to prove none of them reach the bundle. */
function characterWithPii() {
	const c = newCharacter('slug-1', 'Sir Reginald Fluffington III', '5e');
	c.build.notes = 'secret backstory: my email is me@example.com';
	c.build.classes = [
		classRow({ class: 'phb:wizard', level: 3, subclass: 'phb:evocation' }),
		classRow({ class: 'phb:fighter', level: 2 }),
	];
	c.build.species = 'phb:elf';
	c.build.background = 'phb:sage';
	c.build.feats = ['phb:alert'];
	c.build.photo = 'reginald.png';
	return c;
}

/* audit-dec-18 P2: the issue link carried the log tail and the character's id unredacted */
describe('the log tail in a report', () => {
	it('names no account and no character in a path', () => {
		expect(redactText('write failed path=C:\\Users\\fern\\Documents\\charnik\\x')).toBe(
			'write failed path=C:\\Users\\<user>\\Documents\\charnik\\x',
		);
		expect(redactText('copy C:\\Users\\Jo Van Dorn\\charnik\\x failed')).toBe(
			'copy C:\\Users\\<user>\\charnik\\x failed',
		);
		expect(redactText('/home/fern/charnik/characters/karroth-the-red/character.json')).toBe(
			'/home/<user>/charnik/characters/<character>/character.json',
		);
	});
});

describe('summarizeCharacter', () => {
	it('keeps build identity (system/classes/level/counts), and not the id, a slug of the name', () => {
		const s = summarizeCharacter(characterWithPii());
		expect(JSON.stringify(s)).not.toContain('slug-1');
		expect(s.system).toBe('5e');
		expect(s.totalLevel).toBe(5);
		expect(s.classes).toEqual([
			{ class: 'phb:wizard', level: 3, subclass: 'phb:evocation' },
			{ class: 'phb:fighter', level: 2 },
		]);
		expect(s.counts).toEqual({ feats: 1, inventory: 0, spells: 0 });
	});

	it('NEVER leaks name, notes, or photo (redaction invariant)', () => {
		const serialized = JSON.stringify(summarizeCharacter(characterWithPii()));
		expect(serialized).not.toContain('Reginald');
		expect(serialized).not.toContain('secret backstory');
		expect(serialized).not.toContain('example.com');
		expect(serialized).not.toContain('reginald.png');
	});
});

describe('buildDiagnostics', () => {
	const log: LogEntry[] = [
		{ ts: 0, level: LogLevel.Info, msg: 'content loaded', ctx: { rows: 42 } },
		{ ts: 1000, level: LogLevel.Error, msg: 'uncaught error', ctx: { stack: 'x' } },
	];

	it('assembles the full snapshot, character redacted', () => {
		const b = buildDiagnostics({
			appVersion: '0.4.0',
			platform: 'web',
			activeSystem: '5e',
			activeLocale: 'en',
			character: characterWithPii(),
			logTail: log,
			contentIssues: { issues: 2, metaIssues: 0, driftItems: 1 },
		});
		expect(b.appVersion).toBe('0.4.0');
		expect(b.character?.totalLevel).toBe(5);
		expect(b.contentIssues).toEqual({ issues: 2, metaIssues: 0, driftItems: 1 });
		expect(b.log).toHaveLength(2);
		expect(JSON.stringify(b)).not.toContain('Reginald');
	});

	it('handles no active character', () => {
		const b = buildDiagnostics({
			appVersion: '0.4.0',
			platform: 'headless',
			activeSystem: '5.5e',
			activeLocale: 'uk',
			character: null,
			logTail: [],
		});
		expect(b.character).toBeNull();
		expect(b.log).toEqual([]);
	});

	it('formatBundle wraps as a fenced json block', () => {
		const out = formatBundle(
			buildDiagnostics({
				appVersion: '0.4.0',
				platform: 'web',
				activeSystem: '5e',
				activeLocale: 'en',
				character: null,
				logTail: [],
			}),
		);
		expect(out.startsWith('```json\n')).toBe(true);
		expect(out.endsWith('\n```')).toBe(true);
	});
});
