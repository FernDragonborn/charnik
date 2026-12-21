/*
 * The play notes read as a journal by session. The text stays what it is — one note per line, the
 * player's own file — and a line starting with `#` is read as a session's heading. Every edit is a
 * new text, so taking one back is putting the old text back.
 */

const HEADING_MARK = '#';

export interface JournalLine {
	/** The line's place in the text, counted over every line, blank ones too. */
	at: number;
	text: string;
}

export interface JournalSession {
	/** The heading's words, or null for the notes written before the first heading. */
	heading: string | null;
	/** The heading line's place in the text; null with no heading. */
	at: number | null;
	lines: JournalLine[];
}

const isHeading = (line: string): boolean => line.trimStart().startsWith(HEADING_MARK);
const headingWords = (line: string): string => line.trimStart().slice(HEADING_MARK.length).trim();

/** The sessions in the order they were written; one with no heading and no lines is left out. */
export function journalSessions(text: string): JournalSession[] {
	const sessions: JournalSession[] = [{ heading: null, at: null, lines: [] }];
	text.split('\n').forEach((line, at) => {
		if (isHeading(line)) sessions.push({ heading: headingWords(line), at, lines: [] });
		else if (line.trim()) sessions.at(-1)?.lines.push({ at, text: line.trim() });
	});
	return sessions.filter((session) => session.heading !== null || session.lines.length);
}

/** The sessions holding a line with `query` in it, each with those lines alone; a heading that
 *  matches keeps its whole session. Case is ignored. */
export function searchJournal(sessions: JournalSession[], query: string): JournalSession[] {
	const wanted = query.trim().toLocaleLowerCase();
	if (!wanted) return sessions;
	const has = (words: string) => words.toLocaleLowerCase().includes(wanted);
	return sessions
		.map((session) =>
			session.heading !== null && has(session.heading)
				? session
				: { ...session, lines: session.lines.filter((line) => has(line.text)) },
		)
		.filter((session) => session.lines.length);
}

const withoutTrailingBlank = (text: string): string => text.replace(/\n+$/, '');
const joined = (text: string, line: string): string =>
	text.trim() ? `${withoutTrailingBlank(text)}\n${line}` : line;

/** A note joins the session written last. */
export const addJournalLine = (text: string, line: string): string =>
	line.trim() ? joined(text, line.trim()) : text;

/** A new session's heading under everything written so far. */
export const startJournalSession = (text: string, heading: string): string =>
	joined(text, `${HEADING_MARK} ${heading.trim()}`);

/** How many sessions have a heading — the next one's number is one more. */
export const journalSessionCount = (text: string): number =>
	text.split('\n').filter(isHeading).length;

/** The line at `at` says `line` instead; emptied, it goes. */
export function replaceJournalLine(text: string, at: number, line: string): string {
	if (!line.trim()) return removeJournalLine(text, at);
	const lines = text.split('\n');
	if (at < 0 || at >= lines.length) return text;
	lines[at] = line.trim();
	return lines.join('\n');
}

export function removeJournalLine(text: string, at: number): string {
	const lines = text.split('\n');
	if (at < 0 || at >= lines.length) return text;
	lines.splice(at, 1);
	return lines.join('\n');
}

/** Every session's heading, in the order written. */
export const journalHeadings = (text: string): string[] =>
	text.split('\n').filter(isHeading).map(headingWords);
