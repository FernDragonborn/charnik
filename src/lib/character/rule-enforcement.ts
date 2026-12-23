/*
 * Strict or Free, for a character and for each part of it. A character has one setting; a section of its
 * sheet may go its own way, so a table that hands out a free skill does not lift the cap on spells.
 */

export const ENFORCEMENT = { strict: 'strict', free: 'free' } as const;
export type Enforcement = (typeof ENFORCEMENT)[keyof typeof ENFORCEMENT];

/** The parts of a sheet whose rules can be set apart from the character's. */
export const RULE_SECTIONS = [
	'origin',
	'abilities',
	'classes',
	'languages',
	'spells',
	'skills',
	'feats',
	'equipment',
] as const;
export type RuleSection = (typeof RULE_SECTIONS)[number];

export interface CharacterRules {
	strict: boolean;
	/** Only the sections that go their own way. */
	ruleOverrides: Partial<Record<RuleSection, Enforcement>>;
}

const wholeOf = ({ strict }: CharacterRules): Enforcement =>
	strict ? ENFORCEMENT.strict : ENFORCEMENT.free;

const ruleOf = (rules: CharacterRules, section: RuleSection): Enforcement =>
	rules.ruleOverrides[section] ?? wholeOf(rules);

export const isStrictIn = (rules: CharacterRules, section: RuleSection): boolean =>
	ruleOf(rules, section) === ENFORCEMENT.strict;

/** Does the section go against the character's own setting right now? */
export const isOwnRule = (rules: CharacterRules, section: RuleSection): boolean =>
	ruleOf(rules, section) !== wholeOf(rules);

/** The overrides after a section's switch is pressed: back on the character's setting it has none. */
export function toggledOverrides(
	rules: CharacterRules,
	section: RuleSection,
): CharacterRules['ruleOverrides'] {
	const { [section]: _dropped, ...others } = rules.ruleOverrides;
	const next = isStrictIn(rules, section) ? ENFORCEMENT.free : ENFORCEMENT.strict;
	return next === wholeOf(rules) ? others : { ...others, [section]: next };
}
