import { describe, expect, it } from 'vitest';
import { settingsPlace } from './sections';

describe('settingsPlace', () => {
	it('opens a section by its own name', () => {
		expect(settingsPlace('books')).toEqual({ section: 'books', panel: null });
	});
	it('opens the section that holds the panel a link names', () => {
		expect(settingsPlace('plugins')).toEqual({ section: 'books', panel: 'plugins' });
		expect(settingsPlace('data')).toEqual({ section: 'app', panel: 'data' });
	});
	it('says nothing for a name it does not know, or none', () => {
		expect(settingsPlace('nowhere')).toBeNull();
		expect(settingsPlace(null)).toBeNull();
	});
});
