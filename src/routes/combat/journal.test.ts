import { describe, expect, it } from 'vitest';
import {
	addJournalLine,
	journalSessionCount,
	journalSessions,
	removeJournalLine,
	replaceJournalLine,
	searchJournal,
	startJournalSession,
} from './journal';

const NOTES = [
	'An old note, before any session',
	'# Session 1',
	'Found the cellar under the chapel.',
	'',
	'Merrow sells silver arrows.',
	'# Session 2',
	'Ilva took us over the Gray Run.',
].join('\n');

describe('the journal', () => {
	it('reads a # line as a session and keeps where every line sits in the text', () => {
		expect(journalSessions(NOTES)).toEqual([
			{ heading: null, at: null, lines: [{ at: 0, text: 'An old note, before any session' }] },
			{
				heading: 'Session 1',
				at: 1,
				lines: [
					{ at: 2, text: 'Found the cellar under the chapel.' },
					{ at: 4, text: 'Merrow sells silver arrows.' },
				],
			},
			{ heading: 'Session 2', at: 5, lines: [{ at: 6, text: 'Ilva took us over the Gray Run.' }] },
		]);
		// notes written before the journal existed are one session with no heading
		expect(journalSessions('one\ntwo')).toEqual([
			{
				heading: null,
				at: null,
				lines: [
					{ at: 0, text: 'one' },
					{ at: 1, text: 'two' },
				],
			},
		]);
		expect(journalSessions('')).toEqual([]);
		expect(journalSessions('# Session 1')).toEqual([{ heading: 'Session 1', at: 0, lines: [] }]);
	});

	it('adds a note to the session written last, and a session under everything', () => {
		expect(addJournalLine(NOTES, ' A ferry fare. ').split('\n').at(-1)).toBe('A ferry fare.');
		expect(addJournalLine('', 'First')).toBe('First');
		expect(addJournalLine('kept\n\n', 'next')).toBe('kept\nnext');
		expect(addJournalLine(NOTES, '   ')).toBe(NOTES);
		const started = startJournalSession(NOTES, 'Session 3');
		expect(journalSessions(started).at(-1)).toEqual({ heading: 'Session 3', at: 7, lines: [] });
		expect(journalSessionCount(started)).toBe(3);
		expect(startJournalSession('', 'Session 1')).toBe('# Session 1');
	});

	it('edits and removes one line, and an emptied line goes', () => {
		expect(replaceJournalLine(NOTES, 2, 'The cellar is empty.').split('\n')[2]).toBe(
			'The cellar is empty.',
		);
		const removed = removeJournalLine(NOTES, 2);
		expect(journalSessions(removed)[1]?.lines.map((line) => line.text)).toEqual([
			'Merrow sells silver arrows.',
		]);
		expect(replaceJournalLine(NOTES, 2, '  ')).toBe(removed);
		expect(removeJournalLine(NOTES, 99)).toBe(NOTES);
	});

	it('finds the lines that say a word, and a heading that says it keeps its session', () => {
		const sessions = journalSessions(NOTES);
		expect(searchJournal(sessions, 'SILVER').map((s) => s.lines.map((l) => l.text))).toEqual([
			['Merrow sells silver arrows.'],
		]);
		expect(searchJournal(sessions, 'session 2')).toEqual([sessions[2]]);
		expect(searchJournal(sessions, ' ')).toBe(sessions);
		expect(searchJournal(sessions, 'dragon')).toEqual([]);
	});
});
