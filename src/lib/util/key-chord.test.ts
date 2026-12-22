import { describe, expect, it } from 'vitest';
import { commandChord } from './key-chord.ts';

describe('commandChord', () => {
	it('says Ctrl off a Mac', () => {
		expect(commandChord('Z', { mac: false })).toBe('Ctrl+Z');
		expect(commandChord('R', { shift: true, mac: false })).toBe('Ctrl+Shift+R');
		expect(commandChord('Enter', { mac: false })).toBe('Ctrl+Enter');
	});

	it('says ⌘ on a Mac, with its own Return key', () => {
		expect(commandChord('Z', { mac: true })).toBe('\u2066⌘Z\u2069');
		expect(commandChord('R', { shift: true, mac: true })).toBe('\u2066⇧⌘R\u2069');
		expect(commandChord('Enter', { mac: true })).toBe('\u2066⌘↩\u2069');
	});
});
