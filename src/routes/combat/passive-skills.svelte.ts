/*
 * Which passive skills stand on the sheet, and their numbers.
 */
import { saveCharacterGuarded } from '#lib/character/store.svelte.ts';
import { type SkillId } from '#lib/character/derive.ts';
import type { CombatVM } from './combat-view-model.svelte';

/** What this needs of the view-model around it, picked off the class so the two cannot drift apart. */
export type PassiveSkillsHost = Pick<CombatVM, 'character' | 'sheet'>;

/** The passive-senses row's default skills when the character hasn't customized it (ui.passiveSkills). */
const DEFAULT_PASSIVE_SKILLS: SkillId[] = ['perception', 'investigation', 'insight'];

export class PassiveSkills {
	constructor(private host: () => PassiveSkillsHost) {}

	// which skills show in the passive-senses row — PERSISTED per character in ui.passiveSkills
	// (D19/D3), falling back to the default trio; toggling saves.
	get passiveSkills(): SkillId[] {
		return (
			(this.host().character?.ui.passiveSkills as SkillId[] | undefined) ?? DEFAULT_PASSIVE_SKILLS
		);
	}

	// configurable passive-sense skills (Pin skills)
	passives = $derived.by(() => {
		const sheet = this.host().sheet;
		if (!sheet) return [];
		// the KEY only — the word for a skill is `skillName.<id>`, and a view-model has no locale to
		// spend on it (docs/internals/ui.md ▸ Strings live in the catalogs)
		return this.passiveSkills.map((k) => ({
			key: k,
			comp: sheet.passives[k], // effect-adjusted (adv/dis ±5, passive.<skill>), not bare 10+mod
		}));
	});
	togglePassive = (k: SkillId) => {
		const c = this.host().character;
		if (!c) return;
		const cur = this.passiveSkills;
		c.ui.passiveSkills = cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k];
		void saveCharacterGuarded(c);
	};
}
