/*
 * Skill proficiencies and expertise: what the class offers, what the background grants outright, and
 * the two capped pickers over them.
 *
 * Both caps follow the same rule and for the same reason (ui.md §10): at the cap a click REPLACES the
 * oldest pick rather than being ignored, because nothing on screen tells a player that the way
 * forward is to un-pick something first. What differs is the count — the class-skill cap counts only
 * non-background picks, since a background overlap frees a slot.
 */
import { isStrictIn } from '#lib/character/rule-enforcement.ts';
import { toast } from '#lib/toast/toast.ts';
import { t } from '#lib/i18n/index.ts';
import { SKILL_ABILITY, type SkillId } from '#lib/character/skills.ts';
import { featureSkillSlots, skillsFitSlots } from '#lib/build/derive.ts';
import { ANY_OPTION, splitList } from '#lib/content/schemas.ts';
import { toggleCapped } from './draft';
import type { BuildVM } from './build-view-model.svelte';

function fitSkillPick(
	picks: string[],
	skill: string,
	slots: readonly string[][],
	canReplace: (skill: string) => boolean,
): string[] | undefined {
	const added = [...picks, skill];
	if (skillsFitSlots(added, slots)) return added;
	for (const [index, candidate] of picks.entries()) {
		if (!canReplace(candidate)) continue;
		const replaced = added.filter((_, i) => i !== index);
		if (skillsFitSlots(replaced, slots)) return replaced;
	}
}

/** What the pickers need from the build view-model around them. `import type` is erased, so picking
 *  the shape off the class costs no runtime cycle and cannot drift from it. */
export type SkillPicksHost = Pick<BuildVM, 'draft' | 'edit' | 'graph' | 'sheet' | 'origin'> & {
	/** Named structurally rather than picked off `BuildVM`: `FeatsHost` picks `skillPicks` off the same
	 *  class, and two Picks naming each other are a circular mapped type. */
	feats: { proficiencies: { featSkillPicks: string[] } };
};

export class SkillPicks {
	/* The host arrives as an ACCESSOR: a `$derived` field initialiser runs before a constructor
	   parameter property is assigned, so a direct reference reads it before it exists. */
	constructor(private host: () => SkillPicksHost) {}

	private proficiencySlots = $derived.by(() => {
		const { draft, graph } = this.host();
		const classSlots = draft.classes.flatMap(({ classId }, index) => {
			const row = classId ? graph?.get(classId) : undefined;
			if (row?.type !== 'class') return [];
			const allowed = splitList(row.data.skills_from).filter(
				(id) => id.toLowerCase() !== ANY_OPTION,
			);
			const count = index === 0 ? row.data.skills_choose : row.data.multiclass_skills_choose;
			return Array.from(
				{ length: Math.min(Object.keys(SKILL_ABILITY).length, count ?? 0) },
				() => allowed,
			);
		});
		return [...classSlots, ...this.featureSlots('skill_slots')];
	});
	/** How many skills the class and its features let you choose. */
	classSkillCount = $derived(this.proficiencySlots.length);
	/** The list they are chosen from — a class saying "any" offers every skill there is. */
	classSkillOptions = $derived.by<string[]>(() => {
		if (this.proficiencySlots.some((slot) => !slot.length)) return Object.keys(SKILL_ABILITY);
		return [...new Set(this.proficiencySlots.flat())];
	});

	private featureSlots(column: 'skill_slots' | 'expertise_slots') {
		const { graph, draft } = this.host();
		return graph ? featureSkillSlots(draft.classes, graph, draft.system, column) : [];
	}
	/** Skills granted for free by the background — always proficient, never a pick. */
	autoSkills = $derived.by(() => splitList(this.host().origin.backgroundRow?.data.skills));
	activeSkills = $derived.by(() => {
		const { draft, edit } = this.host();
		if (!isStrictIn(draft, 'skills') || !this.classSkillCount) return draft.skills;
		const picks = draft.skills.filter((skill) => !this.autoSkills.includes(skill));
		const active = picks.filter((skill) => edit?.skills.has(skill));
		for (const skill of picks)
			if (!active.includes(skill) && skillsFitSlots([...active, skill], this.proficiencySlots))
				active.push(skill);
		return active;
	});
	/** How many skills the SPECIES grants by choice (0 = it grants none). Read off the sub-option
	 *  first, the way every other species grant is: a subrace/lineage/variant that carries one speaks
	 *  for the species it belongs to. */
	speciesSkillCount = $derived.by(() =>
		Number(
			this.host().origin.speciesOptionRow?.data.skill_choice ??
				this.host().origin.speciesRow?.data.skill_choice ??
				0,
		),
	);
	/** Toggle one of the species' own picks. Capped like every other capped picker here: at the cap a
	 *  click REPLACES the oldest, because nothing on screen says to un-pick first (ui.md §10). */
	toggleSpeciesSkill = (skill: string) => {
		const draft = this.host().draft;
		draft.speciesSkills = toggleCapped(draft.speciesSkills, skill, this.speciesSkillCount);
	};
	/** The species' picks, trimmed to what it still grants — a species swapped for one that grants
	 *  fewer must not keep handing out the surplus. */
	speciesSkillPicks = $derived.by(() =>
		this.host().draft.speciesSkills.slice(0, this.speciesSkillCount),
	);
	/** How many of the species' skills are still to choose. */
	speciesSkillsOwed = $derived(Math.max(this.speciesSkillCount - this.speciesSkillPicks.length, 0));
	/** Strict-mode guard, the same one a feat's grant uses: a skill already proficient from another
	 *  source is a wasted pick — disabled in Strict, allowed in Free. */
	speciesSkillTakenElsewhere = (skill: string): boolean =>
		this.isProficientBeforeFeats(skill) ||
		this.host().feats.proficiencies.featSkillPicks.includes(skill);

	/** A FEATURE granted this one (Diamond Soul's kin, an item, a species trait): the sheet says a rung
	 *  the draft never picked and no background gave, so the row is locked on — the alternative is a
	 *  skill that looks pickable, un-picks to no effect, and reads as a bug. `partial` (Jack of All
	 *  Trades) is NOT a lock: it grants nothing to un-pick and the skill stays yours to train. */
	grantedByFeature = (skill: SkillId): boolean => {
		if (this.autoSkills.includes(skill) || this.activeSkills.includes(skill)) return false;
		const prof = this.host().sheet?.skills[skill].prof;
		return prof === 'proficient' || prof === 'expertise';
	};

	toggleSkill = (skill: SkillId) => {
		const draft = this.host().draft;
		// granted by the background or by a feature: locked on, and the row says which
		if (this.autoSkills.includes(skill) || this.grantedByFeature(skill)) return;
		if (this.activeSkills.includes(skill)) {
			if (this.host().edit && isStrictIn(draft, 'skills') && this.host().edit?.skills.has(skill)) {
				toast(t('build.notice.strictTrainedSkill'));
				return;
			}
			draft.skills = draft.skills.filter((s) => s !== skill);
			// An expertise entry NAMES a proficiency, so it goes when the last source of it does: an
			// orphan is invisible to `expertiseUsed` and fully counted by `toggleCapped`'s evictor,
			// which then drops a live pick to make room for a dead one.
			if (!this.isProficient(skill)) draft.expertise = draft.expertise.filter((s) => s !== skill);
			return;
		}
		if (!isStrictIn(draft, 'skills')) {
			draft.skills = [...draft.skills, skill]; // Free: any skill, no cap
			return;
		}
		// Strict: the cap counts only NON-background picks (a background overlap frees a slot)
		if (this.classSkillCount === 0) {
			draft.skills = [...draft.skills, skill];
			return;
		}
		// At the cap a click replaces the oldest pick. A skill carried in from a level-up is never the
		// one dropped: Strict refuses to unlearn those, and replacing one would be unlearning under
		// another name.
		const next = fitSkillPick(
			this.activeSkills,
			skill,
			this.proficiencySlots,
			(s) => !this.host().edit?.skills.has(s),
		);
		if (!next) {
			toast(t('build.notice.strictAllTrained'));
			return;
		}
		draft.skills = [...draft.skills.filter((s) => this.autoSkills.includes(s)), ...next];
		draft.expertise = draft.expertise.filter((s) => this.isProficient(s));
	};
	chosenCount = $derived.by(
		() => this.activeSkills.filter((s) => !this.autoSkills.includes(s)).length,
	);
	/** Proficient WITHOUT the §C feat grants — what a feat's OWN skill picker compares against, so its
	 *  own grant does not read back to it as "already proficient elsewhere". */
	isProficientBeforeFeats = (skill: string): boolean =>
		this.autoSkills.includes(skill) || this.activeSkills.includes(skill);
	/** Proficient = chosen, background-granted, or granted by a feat (Skilled) or the species — the
	 *  same union the derive builds from `build.skills` + `featSkills` + `speciesSkills`. Expertise
	 *  keys off this and assemble
	 *  filters by it, so a narrower answer here silently drops expertise the sheet says you have. */
	isProficient = (skill: string): boolean =>
		this.isProficientBeforeFeats(skill) ||
		this.host().feats.proficiencies.featSkillPicks.includes(skill) ||
		this.speciesSkillPicks.includes(skill) ||
		(this.host().edit?.featSkills ?? []).includes(skill);
	/** A skill is pickable when Free, or (Strict) it is on the class list / the class has no list. */
	pickable = (skill: string): boolean =>
		this.autoSkills.includes(skill) ||
		!isStrictIn(this.host().draft, 'skills') ||
		this.classSkillCount === 0 ||
		this.classSkillOptions.includes(skill);

	/** N4a: expertise slots the drafted classes' features unlock (Rogue L1+L6, Bard L3+L10). */
	private expertiseSlots = $derived.by(() => this.featureSlots('expertise_slots'));
	expertiseCap = $derived(this.expertiseSlots.length);
	expertiseUsed = $derived.by(
		() => this.host().draft.expertise.filter((s) => this.isProficient(s)).length,
	);
	/**
	 * Is the ×2 control offered on this row at all? Strict offers it wherever the class grants a slot,
	 * Free always — and a skill that ALREADY has expertise offers it whatever the cap says, because a
	 * character edited into "has expertise, grants none" would otherwise have no way to drop it.
	 */
	expertiseOffered = (skill: string): boolean =>
		this.isProficient(skill) &&
		(this.expertiseSlots.some((slot) => !slot.length || slot.includes(skill)) ||
			!isStrictIn(this.host().draft, 'skills') ||
			this.host().draft.expertise.includes(skill));
	/** Toggle expertise (×2) on a proficient skill. Strict enforces the class-granted cap the way every
	 *  other capped picker does; Free has no cap. Removing is always allowed. */
	toggleExpertise = (skill: string) => {
		const draft = this.host().draft;
		if (!this.isProficient(skill)) return;
		const has = draft.expertise.includes(skill);
		if (!isStrictIn(draft, 'skills')) {
			draft.expertise = has
				? draft.expertise.filter((s) => s !== skill)
				: [...draft.expertise, skill];
			return;
		}
		// a Strict class granting none has nothing to replace, so this is the one case that must say so
		if (!has && this.expertiseCap <= 0) {
			toast(t('build.notice.noExpertiseSlots'));
			return;
		}
		if (has) {
			draft.expertise = draft.expertise.filter((s) => s !== skill);
			return;
		}
		const next = fitSkillPick(
			draft.expertise.filter(this.isProficient),
			skill,
			this.expertiseSlots,
			() => true,
		);
		if (next) draft.expertise = next;
	};
}
