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
	it('reads Alt+arrows as Back and Forward, except on a Mac', () => {
		expect(historyStepOf(press('ArrowLeft', { altKey: true }), false)).toBe(-1);
		expect(historyStepOf(press('ArrowRight', { altKey: true }), false)).toBe(1);
		expect(historyStepOf(press('ArrowLeft', { altKey: true }), true)).toBe(0);
		expect(historyStepOf(press('ArrowRight', { altKey: true }), true)).toBe(0);
	});

	it.each([false, true])('reads Cmd+brackets as Back and Forward (on a Mac: %s)', (onMac) => {
		expect(historyStepOf(press('BracketLeft', { metaKey: true }), onMac)).toBe(-1);
		expect(historyStepOf(press('BracketRight', { metaKey: true }), onMac)).toBe(1);
	});

	it.each([false, true])('leaves other presses to the page (on a Mac: %s)', (onMac) => {
		expect(historyStepOf(press('ArrowLeft'), onMac)).toBe(0);
		expect(historyStepOf(press('ArrowLeft', { altKey: true, shiftKey: true }), onMac)).toBe(0);
		expect(historyStepOf(press('ArrowLeft', { ctrlKey: true }), onMac)).toBe(0);
		expect(historyStepOf(press('BracketLeft'), onMac)).toBe(0);
	});
});
