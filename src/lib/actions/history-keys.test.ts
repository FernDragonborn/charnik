import { describe, expect, it } from 'vitest';
import { historyStepOf } from './history-keys.ts';

const press = (
	code: string,
	mods: Partial<Record<'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey', boolean>> = {},
) => ({
	code,
	altKey: false,
	ctrlKey: false,
	metaKey: false,
	shiftKey: false,
	...mods,
});

describe('historyStepOf', () => {
	it('reads Alt+arrows and Cmd+brackets as Back and Forward', () => {
		expect(historyStepOf(press('ArrowLeft', { altKey: true }))).toBe(-1);
		expect(historyStepOf(press('ArrowRight', { altKey: true }))).toBe(1);
		expect(historyStepOf(press('BracketLeft', { metaKey: true }))).toBe(-1);
		expect(historyStepOf(press('BracketRight', { metaKey: true }))).toBe(1);
	});

	it('leaves bare arrows and other chords to the page', () => {
		expect(historyStepOf(press('ArrowLeft'))).toBe(0);
		expect(historyStepOf(press('ArrowLeft', { altKey: true, shiftKey: true }))).toBe(0);
		expect(historyStepOf(press('ArrowLeft', { ctrlKey: true }))).toBe(0);
		expect(historyStepOf(press('BracketLeft'))).toBe(0);
	});
});
