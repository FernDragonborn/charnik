/*
 * The note cards read by kind. Every edit is a new list, so taking one back is putting the old list
 * back. The kinds the app offers come first, in their own order; a kind a file names beyond them
 * keeps its cards, after them, by name.
 */
import { NOTE_CARD_KIND, type NoteCard } from '#lib/character/schema.ts';

const OFFERED_KINDS: string[] = Object.values(NOTE_CARD_KIND);

export interface CardKindGroup {
	kind: string;
	cards: NoteCard[];
}

/** Every kind worth a heading: the offered ones always, so each has its Add; any other only while a
 *  card has it. */
export function cardKinds(cards: NoteCard[]): string[] {
	const others = [...new Set(cards.map((card) => card.kind))]
		.filter((kind) => !OFFERED_KINDS.includes(kind))
		.sort((a, b) => a.localeCompare(b));
	return [...OFFERED_KINDS, ...others];
}

const matches = (card: NoteCard, wanted: string): boolean =>
	!wanted ||
	card.name.toLocaleLowerCase().includes(wanted) ||
	card.text.toLocaleLowerCase().includes(wanted);

/** The cards under each kind, narrowed to `kind` (null: every kind) and to those that say `query`
 *  in their name or words. With a query, a kind with no card that says it is left out. */
export function groupCards(cards: NoteCard[], kind: string | null, query: string): CardKindGroup[] {
	const wanted = query.trim().toLocaleLowerCase();
	return cardKinds(cards)
		.filter((each) => kind === null || each === kind)
		.map((each) => ({
			kind: each,
			cards: cards.filter((card) => card.kind === each && matches(card, wanted)),
		}))
		.filter((group) => !wanted || group.cards.length);
}

export const countOfKind = (cards: NoteCard[], kind: string): number =>
	cards.filter((card) => card.kind === kind).length;

export const addCard = (cards: NoteCard[], card: NoteCard): NoteCard[] => [...cards, card];

export const updateCard = (cards: NoteCard[], id: string, change: Partial<NoteCard>): NoteCard[] =>
	cards.map((card) => (card.id === id ? { ...card, ...change, id } : card));

export const removeCard = (cards: NoteCard[], id: string): NoteCard[] =>
	cards.filter((card) => card.id !== id);

/** The cards met in the session headed `heading`. */
export const cardsOfSession = (cards: NoteCard[], heading: string): NoteCard[] =>
	cards.filter((card) => card.session === heading);

/** A card's session set to `heading`, or taken away (null). */
export function setCardSession(cards: NoteCard[], id: string, heading: string | null): NoteCard[] {
	return cards.map((card) => {
		if (card.id !== id) return card;
		if (heading !== null) return { ...card, session: heading };
		const outside = { ...card };
		delete outside.session;
		return outside;
	});
}

/** The cards that follow their sessions' headings renamed. The text names a session only by its
 *  words, so a rename is read by place: with as many headings as before, the one at each place that
 *  changed takes its cards with it. A heading added or taken away moves no card — a card whose
 *  session is gone keeps its words and is shown apart (`orphanSessions`). */
export function followRenamedSessions(
	cards: NoteCard[],
	before: readonly string[],
	after: readonly string[],
): NoteCard[] {
	if (before.length !== after.length) return cards;
	const renamed = new Map<string, string>();
	before.forEach((heading, place) => {
		const now = after[place];
		if (now !== undefined && now !== heading) renamed.set(heading, now);
	});
	if (!renamed.size) return cards;
	return cards.map((card) => {
		const now = card.session === undefined ? undefined : renamed.get(card.session);
		return now === undefined ? card : { ...card, session: now };
	});
}

/** Sessions a card names that the journal no longer heads, in the order the cards name them. */
export function orphanSessions(cards: NoteCard[], headings: readonly string[]): string[] {
	const named = cards.map((card) => card.session).filter((s): s is string => s !== undefined);
	return [...new Set(named)].filter((session) => !headings.includes(session));
}
