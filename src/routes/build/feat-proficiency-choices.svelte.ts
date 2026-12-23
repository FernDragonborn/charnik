/*
 * The proficiencies a feat grants by CHOICE (Skilled: three skills or tools), per slot that holds one.
 */
import { isStrictIn } from '#lib/character/rule-enforcement.ts';
import { PROFICIENCY_CHOICE_KIND, splitList } from '#lib/content/schemas.ts';
import { TOOL_PREFIX } from '#lib/character/granted-proficiency.ts';
import { toggleCapped, ORIGIN_SLOT_KEY } from './draft';
import { ASI, rowOfType } from './rows';
import type { FeatSlots, FeatsHost } from './feat-slots.svelte';

export class FeatProficiencyChoices {
	constructor(
		private host: () => FeatsHost,
		private feats: FeatSlots,
	) {}

	// --- §C proficiency choice-grant (Skilled: pick N skills, or tools) ----------
	// Data-driven off the feat's `skill_choice` column (author-set count, no feat-id hardcode), so a
	// homebrew Skilled/Prodigy Just Works. `skill_choice_kinds` says whether the choice reaches tools
	// too (SRD 5.2.1 Skilled: "any combination of three skills or tools").
	//
	// ONE ordered list per slot holds both kinds — a skill by its bare id, a tool as `tool.<id>`, the
	// name `grant_proficiency` gives it. One list, because the cap is one number over both and a click
	// at the cap replaces the OLDEST pick (ui.md ▸ rule 10), which two lists cannot order.
	/** How many proficiencies a feat REF grants by choice (0 = not a choice-grant feat). */
	featSkillCountOf = (ref: string | null | undefined): number => {
		if (!ref || ref === ASI) return 0;
		return Number(rowOfType(this.host().graph?.get(ref), 'feat')?.data.skill_choice ?? 0) || 0;
	};
	/** Does this feat's choice reach TOOLS as well as skills? */
	featChoiceOffersTools = (ref: string | null | undefined): boolean => {
		if (!ref || ref === ASI) return false;
		const kinds = rowOfType(this.host().graph?.get(ref), 'feat')?.data.skill_choice_kinds;
		return splitList(kinds).includes(PROFICIENCY_CHOICE_KIND.tool);
	};
	/** The chosen proficiencies for a choice-grant key (a feat slot key, or {@link ORIGIN_SLOT_KEY}). */
	slotFeatSkillsFor = (key: string): string[] => this.host().draft.slotFeatSkills[key] ?? [];
	/** Toggle a pick in a slot's §C list, capped at the feat's grant count. Strict refuses one the
	 *  character already has from elsewhere; the refusal lives here, where every caller meets it. */
	toggleSlotFeatSkill = (key: string, pick: string, cap: number) => {
		const picks = this.slotFeatSkillsFor(key);
		if (
			isStrictIn(this.host().draft, 'feats') &&
			!picks.includes(pick) &&
			this.featSkillTakenElsewhere(key, pick)
		)
			return;
		this.host().draft.slotFeatSkills = {
			...this.host().draft.slotFeatSkills,
			[key]: toggleCapped(picks, pick, cap),
		};
	};
	/** Strict-mode guard: a proficiency already held from ANOTHER source (a class/background pick, a
	 *  tool taken in the Languages pane, or a different feat's grant) is a wasted pick — blocked in
	 *  Strict, allowed in Free. */
	featSkillTakenElsewhere = (key: string, pick: string): boolean => {
		const heldAlready = pick.startsWith(TOOL_PREFIX)
			? this.host().tools.ownedTools.includes(pick.slice(TOOL_PREFIX.length))
			: this.host().skillPicks.isProficientBeforeFeats(pick);
		if (heldAlready) return true;
		return Object.entries(this.host().draft.slotFeatSkills).some(
			([k, list]) => k !== key && list.includes(pick),
		);
	};
	/** Every §C pick that still counts, across all slots + the origin feat: each slot capped to its
	 *  feat's grant, and a tool dropped where the feat does not offer tools. Stale picks (feat or count
	 *  changed) are trimmed here rather than lingering in the character. */
	private featChoicePicks = $derived.by<string[]>(() => {
		const out = new Set<string>();
		const take = (key: string, ref: string | null | undefined) => {
			const offersTools = this.featChoiceOffersTools(ref);
			const valid = this.slotFeatSkillsFor(key).filter(
				(pick) => offersTools || !pick.startsWith(TOOL_PREFIX),
			);
			for (const pick of valid.slice(0, this.featSkillCountOf(ref))) out.add(pick);
		};
		for (const key of this.feats.choiceKeys) take(key, this.host().draft.slotFeats[key]);
		take(ORIGIN_SLOT_KEY, this.feats.originFeatRef);
		return [...out];
	});
	/** The §C-granted SKILLS, folded into `build.featSkills` at assemble. */
	featSkillPicks = $derived.by<string[]>(() =>
		this.featChoicePicks.filter((pick) => !pick.startsWith(TOOL_PREFIX)),
	);
	/** The §C-granted TOOLS as bare tool ids, folded into `build.tools` at assemble. */
	featToolPicks = $derived.by<string[]>(() =>
		this.featChoicePicks
			.filter((pick) => pick.startsWith(TOOL_PREFIX))
			.map((pick) => pick.slice(TOOL_PREFIX.length)),
	);
}
