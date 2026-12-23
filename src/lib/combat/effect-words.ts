/*
 * The words an effect's parts are said with: a target's name and the sign of each operation.
 */
import { ABILITY_IDS } from '#lib/rules/core.ts';
import type { Contribution, Translate } from '#lib/rules/pipeline.ts';
import { abilityShortLabel, titleCase } from '#lib/util/format.ts';

/** A target key → its catalog key and the English it reads as with no translator. Both live in one
 *  entry because they are one fact said twice: the module is locale-free, so a caller that hands it
 *  no translator (a node test, an attack note) still gets a readable label rather than a key.
 *  Everything outside this map is a dotted family (`save.<ab>`, `skill.<id>`, `passive.<skill>`), an
 *  ability, or a homebrew target — all handled below. */
const TARGET: Record<string, { key: string; en: string }> = {
	saves: { key: 'combat.tag.allSaves', en: 'all saves' },
	skills: { key: 'combat.tag.allSkills', en: 'all skills' },
	ability_checks: { key: 'combat.tag.abilityChecks', en: 'ability checks' },
	d20_tests: { key: 'combat.tag.d20Tests', en: 'all d20 tests' },
	ac: { key: 'combat.tag.ac', en: 'AC' },
	initiative: { key: 'combat.tag.initiative', en: 'Initiative' },
	speed: { key: 'combat.tag.speed', en: 'Speed' },
	'speed.fly': { key: 'combat.tag.speedFly', en: 'Fly speed' },
	'speed.swim': { key: 'combat.tag.speedSwim', en: 'Swim speed' },
	'speed.climb': { key: 'combat.tag.speedClimb', en: 'Climb speed' },
	hp_max: { key: 'combat.tag.hpMax', en: 'Max HP' },
	attack: { key: 'combat.tag.attack', en: 'Attack' },
	damage: { key: 'combat.tag.damage', en: 'Damage' },
	spell_dc: { key: 'combat.tag.spellDc', en: 'Spell DC' },
	spell_attack: { key: 'combat.tag.spellAttack', en: 'Spell attack' },
	'save.death': { key: 'combat.tag.saveDeath', en: 'Death save' },
	action: { key: 'combat.tag.action', en: 'Action' },
	bonus: { key: 'combat.tag.bonus', en: 'Bonus action' },
	reaction: { key: 'combat.tag.reaction', en: 'Reaction' },
};

/** Say one catalog key, falling back to the English it reads as when no translator was handed in. */
export function say(
	translate: Translate | undefined,
	key: string,
	en: string,
	values?: Record<string, string | number>,
): string {
	return translate ? translate(key, { ...(values ? { values } : {}), default: en }) : en;
}

/** A bounded-vocab target key → a short readable label ("ac" → "AC", "save.dex" → "DEX save",
 *  "skill.stealth" → "Stealth", "saves"/"skills" → the group names). */
export function targetLabel(t: string, translate?: Translate): string {
	const known = TARGET[t];
	if (known) return say(translate, known.key, known.en);
	const ability = (id: string) => abilityShortLabel(id, translate);
	const skill = (id: string) => say(translate, `skillName.${id}`, titleCase(id));
	if (t.startsWith('save.')) {
		const ab = ability(t.slice(5));
		return say(translate, 'entryMeta.save', `${ab} save`, { ability: ab });
	}
	if (t.startsWith('skill.')) return skill(t.slice(6));
	// a sense is open vocabulary, so the id it wrote is the fallback — same rule as a damage type
	if (t.startsWith('senses.'))
		return say(translate, `senseName.${t.slice(7)}`, titleCase(t.slice(7)));
	if (t.startsWith('passive.')) {
		const s = skill(t.slice(8));
		return say(translate, 'combat.tag.passive', `Passive ${s}`, { skill: s });
	}
	if ((ABILITY_IDS as readonly string[]).includes(t)) return ability(t); // STR/DEX/…
	return titleCase(t); // a homebrew target is a content row's own word
}

/** Ops that read as a comparison get a symbol; a plain addend or multiplier reads as its own sign. */
export const OP_SYMBOL: Record<Contribution['op'], string> = {
	add: '',
	mult: '',
	set: '=',
	base: '=',
	floor: '≥',
	cap: '≤',
};
