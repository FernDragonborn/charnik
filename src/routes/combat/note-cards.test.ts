import { describe, expect, it } from 'vitest';
import { NOTE_CARD_KIND, type NoteCard } from '#lib/character/schema.ts';
import {
	addCard,
	cardKinds,
	cardsOfSession,
	countOfKind,
	followRenamedSessions,
	groupCards,
	orphanSessions,
	removeCard,
	setCardSession,
	updateCard,
} from './note-cards';

const card = (id: string, kind: string, name: string, text = ''): NoteCard => ({
	id,
	kind,
	name,
	text,
	done: false,
});
const CARDS = [
	card('1', NOTE_CARD_KIND.person, 'Ilva', 'Ferryman on the Gray Run'),
	card('2', NOTE_CARD_KIND.place, 'The mill', 'Tracks lead north'),
	card('3', 'faction', 'The Gray Hands'),
	card('4', NOTE_CARD_KIND.todo, 'Return the ledger'),
];

describe('note cards', () => {
	it('offers every kind the app has, then the kinds a file names', () => {
		expect(cardKinds([])).toEqual(['person', 'place', 'todo']);
		expect(cardKinds(CARDS)).toEqual(['person', 'place', 'todo', 'faction']);
	});

	it('groups by kind, narrows by kind and by words, and leaves out what says nothing', () => {
		expect(groupCards(CARDS, null, '').map((g) => [g.kind, g.cards.map((c) => c.id)])).toEqual([
			['person', ['1']],
			['place', ['2']],
			['todo', ['4']],
			['faction', ['3']],
		]);
		expect(groupCards([], null, '').map((g) => g.cards.length)).toEqual([0, 0, 0]);
		expect(groupCards(CARDS, NOTE_CARD_KIND.place, '')).toEqual([
			{ kind: 'place', cards: [CARDS[1]] },
		]);
		expect(groupCards(CARDS, null, 'GRAY')).toEqual([
			{ kind: 'person', cards: [CARDS[0]] },
			{ kind: 'faction', cards: [CARDS[2]] },
		]);
		expect(countOfKind(CARDS, NOTE_CARD_KIND.person)).toBe(1);
	});

	it('adds, changes and removes one card, and keeps its id', () => {
		const added = addCard(CARDS, card('5', NOTE_CARD_KIND.person, 'Osk'));
		expect(added).toHaveLength(5);
		const done = updateCard(added, '4', { done: true, id: 'other' });
		expect(done.find((c) => c.id === '4')?.done).toBe(true);
		expect(removeCard(done, '4').map((c) => c.id)).toEqual(['1', '2', '3', '5']);
		expect(CARDS).toHaveLength(4);
	});

	it('JOURNAL-CARDS: a card is met in a session, taken out of it, and follows its heading renamed', () => {
		const met = setCardSession(CARDS, '1', 'Session 1');
		expect(cardsOfSession(met, 'Session 1').map((c) => c.id)).toEqual(['1']);
		expect('session' in (setCardSession(met, '1', null)[0] ?? {})).toBe(false);
		const renamed = followRenamedSessions(
			met,
			['Session 1', 'Session 2'],
			['The mill', 'Session 2'],
		);
		expect(cardsOfSession(renamed, 'The mill').map((c) => c.id)).toEqual(['1']);
		// a heading added or taken away moves nothing; the card's session is then shown apart
		const added = followRenamedSessions(met, ['Session 1'], ['Prologue', 'Session 2']);
		expect(added).toBe(met);
		expect(orphanSessions(added, ['Prologue', 'Session 2'])).toEqual(['Session 1']);
		expect(orphanSessions(met, ['Session 1'])).toEqual([]);
	});
});
