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
