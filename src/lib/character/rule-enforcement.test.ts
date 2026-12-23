import { describe, expect, it } from 'vitest';
import { characterSchema } from './schema';
import { isOwnRule, isStrictIn, toggledOverrides, type CharacterRules } from './rule-enforcement';

const press = (
	rules: CharacterRules,
	section: Parameters<typeof isStrictIn>[1],
): CharacterRules => ({
	...rules,
	ruleOverrides: toggledOverrides(rules, section),
});

describe('Strict and Free by section', () => {
	const strict: CharacterRules = { strict: true, ruleOverrides: {} };

	it('follows the character until a section is set apart, and only that section', () => {
		const skillsFree = press(strict, 'skills');
		expect(isStrictIn(skillsFree, 'skills')).toBe(false);
		expect(isStrictIn(skillsFree, 'spells')).toBe(true);
		expect(isOwnRule(skillsFree, 'skills')).toBe(true);
		expect(press(skillsFree, 'skills')).toEqual(strict);
	});

	it('keeps a section’s own rule when the character’s setting moves', () => {
		const spellsStrict = press({ strict: false, ruleOverrides: {} }, 'spells');
		expect(isStrictIn(spellsStrict, 'spells')).toBe(true);
		expect(isStrictIn({ ...spellsStrict, strict: true }, 'spells')).toBe(true);
		expect(isOwnRule({ ...spellsStrict, strict: true }, 'spells')).toBe(false);
	});

	it('a save without overrides, or with one it cannot read, opens with none', () => {
		const ui = characterSchema.shape.ui;
		expect(ui.parse({}).ruleOverrides).toEqual({});
		expect(ui.parse({ ruleOverrides: { skills: 'sometimes' } }).ruleOverrides).toEqual({});
		expect(ui.parse({ ruleOverrides: { skills: 'free' } }).ruleOverrides).toEqual({
			skills: 'free',
		});
	});
});
