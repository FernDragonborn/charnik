import { describe, expect, it } from 'vitest';
import { initialsOf } from './initials';

describe('initialsOf', () => {
	it('takes the capitalised words, at most two', () => {
		expect(initialsOf('Karroth the Red')).toBe('KR');
		expect(initialsOf('Lira Swiftfoot of the Vale')).toBe('LS');
	});
	it('falls back to any word when none is capitalised', () => {
		expect(initialsOf('мирослава')).toBe('М');
		expect(initialsOf('')).toBe('');
	});
});
